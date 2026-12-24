import { Component, OnDestroy, OnInit, computed, effect, inject, output, signal, untracked } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { LeagueService } from '../../../core/services/league.service';
import { AuctionLiveFeed, AuctionLiveState } from '../../../core/services/auction-live';

/**
 * Compact live strip at the top of the public /auction page: the player on the block, the current bid and the
 * highest bidder, or the last SOLD / UNSOLD result. Read-only; hidden before the auction starts and after it ends.
 * Kept in sync by the server stream (/public/auction/stream).
 */
@Component({
  selector: 'app-live-auction-header',
  standalone: true,
  imports: [DecimalPipe],
  providers: [AuctionLiveFeed],
  template: `
    @if (visible()) {
      @let st = s()!;
      <section class="lah" [class.sold]="st.phase === 'sold'" [class.unsold]="st.phase === 'unsold'" aria-label="Live auction" aria-live="polite">
        <div class="container lah-in">
          <div class="lah-top">
            <span class="live"><span class="dot" aria-hidden="true"></span> Live auction</span>
            @if (feed.status() === 'reconnecting') { <span class="conn" role="status"><i class="bi bi-wifi-off" aria-hidden="true"></i> Reconnecting…</span> }
          </div>

          @if (st.paused) {
            <p class="msg"><i class="bi bi-pause-circle" aria-hidden="true"></i> Auction temporarily paused</p>
          } @else if (st.phase === 'idle' || !st.player) {
            <p class="msg"><span class="wait-dot" aria-hidden="true"></span> Waiting for the next player</p>
          } @else {
            @let p = st.player;
            @for (k of [p.id]; track k) {
              <div class="lah-grid">
                <div class="who">
                  <span class="photo">
                    @if (photo(); as src) { <img [src]="src" [alt]="p.name" (error)="photoFailed.set(p.photo)"> }
                    @else { <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="36" r="20"/><path d="M12 100c2-26 18-38 38-38s36 12 38 38z"/></svg> }
                  </span>
                  <span class="min-w-0">
                    <strong class="name">{{ p.name }}</strong>
                    @if (p.auctionCategory; as c) { <span class="cat" [style.--c]="c.color">{{ c.name }}</span> }
                    <span class="meta">@if (p.role) { {{ p.role }} · }Base {{ p.basePrice | number }}@if (p.reauction) { · <b>Re-auction</b> }</span>
                  </span>
                </div>

                <div class="price">
                  @switch (st.phase) {
                    @case ('sold') { <span class="tag sold-tag">Sold</span><b class="amt">{{ st.bid | number }}<small>pts</small></b> }
                    @case ('unsold') { <span class="tag unsold-tag">Unsold</span><span class="sub">Base price {{ p.basePrice | number }}</span> }
                    @default {
                      <span class="lbl">{{ st.team || (st.bid ?? p.basePrice) > p.basePrice ? 'Current bid' : 'Base price' }}</span>
                      @for (b of [bumpKey()]; track b) { <b class="amt" [class.bump]="b > 0">{{ (st.bid ?? p.basePrice) | number }}<small>pts</small></b> }
                    }
                  }
                </div>

                <div class="team">
                  @if (st.phase === 'unsold') {
                    <span class="sub">No team bought this player</span>
                  } @else if (st.team) {
                    @let t = st.team;
                    @for (tk of [t.id]; track tk) {
                      <span class="crest">@if (logo(); as src) { <img [src]="src" alt="" (error)="logoFailed.set(t.logo)"> } @else { {{ t.short ? t.short.slice(0, 4).toUpperCase() : initials(t.name) }} }</span>
                      <span class="min-w-0"><small>{{ st.phase === 'sold' ? 'Sold to' : 'Highest bid' }}</small>{{ ' ' }}<strong>{{ t.name }}</strong></span>
                    }
                  } @else {
                    <span class="sub">Waiting for first bid</span>
                  }
                </div>
              </div>
            }
          }
        </div>
      </section>
    }
  `,
  styles: [`
    :host { display: block; }
    .lah { background: linear-gradient(100deg, var(--npl-navy-900), var(--npl-navy-700)); color: #fff; border-bottom: 3px solid var(--npl-orange); }
    .lah.sold { border-bottom-color: var(--npl-green); }
    .lah.unsold { border-bottom-color: #d32f2f; }
    .lah-in { padding-top: .6rem; padding-bottom: .75rem; }
    .lah-top { display: flex; align-items: center; gap: .75rem; margin-bottom: .45rem; }
    .live { display: inline-flex; align-items: center; gap: .35rem; background: #d32f2f; font-weight: 800; font-size: .68rem; letter-spacing: .1em;
      text-transform: uppercase; padding: .2rem .55rem; border-radius: 999px; }
    .dot { width: .45rem; height: .45rem; border-radius: 50%; background: #fff; animation: lah-blink 1.4s infinite; }
    .conn { font-size: .78rem; color: #ffcdc4; }
    .msg { margin: 0; font-weight: 600; font-size: 1rem; display: flex; align-items: center; gap: .5rem; color: #dce6f5; }
    .wait-dot { width: .55rem; height: .55rem; border-radius: 50%; background: var(--npl-orange); animation: lah-blink 1.6s infinite; }
    .min-w-0 { min-width: 0; }

    .lah-grid { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 1rem; animation: lah-in .35s ease-out both; }
    .who { display: flex; align-items: center; gap: .75rem; min-width: 0; }
    .photo { flex: none; width: 3.6rem; height: 3.6rem; border-radius: 50%; overflow: hidden; background: var(--npl-navy-800); box-shadow: 0 0 0 2px var(--npl-orange); display: grid; place-items: center; }
    .lah.sold .photo { box-shadow: 0 0 0 2px var(--npl-green); }
    .photo img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
    .photo svg { width: 80%; height: 80%; fill: rgba(255,255,255,.3); margin-top: 20%; }
    .name { display: block; font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: 1.45rem; line-height: 1.05; text-transform: uppercase;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .meta { display: block; font-size: .8rem; color: #b6c3d8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cat { display: inline-flex; align-items: center; gap: .35rem; max-width: 100%; font-size: .75rem; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .cat::before { content: ''; flex: none; width: .6rem; height: .6rem; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 1px rgba(255,255,255,.6); }
    .meta b { color: #c7b3ff; font-weight: 700; }

    .price { text-align: center; display: flex; flex-direction: column; align-items: center; }
    .lbl { font-size: .7rem; text-transform: uppercase; letter-spacing: .12em; color: #ffd9bd; font-weight: 700; }
    .amt { font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: 2.6rem; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .amt small { font-size: .9rem; margin-left: .2rem; color: #ffd9bd; font-weight: 700; }
    .amt.bump { animation: lah-bump .6s ease-out; }
    .tag { font-family: 'Barlow Condensed', sans-serif; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; padding: .05rem .7rem; border-radius: .3rem; font-size: 1.15rem; }
    .sold-tag { background: var(--npl-green); }
    .unsold-tag { background: #d32f2f; font-size: 1.6rem; }
    .sub { font-size: .85rem; color: #c9d4e6; }

    .team { display: flex; align-items: center; justify-content: flex-end; gap: .6rem; min-width: 0; text-align: right; }
    .team small { display: block; font-size: .7rem; text-transform: uppercase; letter-spacing: .1em; color: var(--npl-gold, #ffc83d); font-weight: 700; }
    .team strong { display: block; font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: 1.35rem; line-height: 1.05; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .crest { order: 2; flex: none; width: 2.9rem; height: 2.9rem; border-radius: 50%; overflow: hidden; display: grid; place-items: center; background: var(--npl-navy-800);
      font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: .9rem; box-shadow: 0 0 0 2px rgba(255,255,255,.7); animation: lah-in .35s ease-out both; }
    .crest img { width: 100%; height: 100%; object-fit: cover; background: #fff; }

    @media (max-width: 767.98px) {
      .lah-grid { grid-template-columns: 1fr auto; gap: .6rem .9rem; }
      .who { grid-column: 1 / -1; }
      .price { align-items: flex-start; text-align: left; }
      .amt { font-size: 2.1rem; }
      .name { font-size: 1.25rem; }
      .photo { width: 3rem; height: 3rem; }
    }
    @keyframes lah-blink { 50% { opacity: .3; } }
    @keyframes lah-in { from { opacity: 0; transform: translateY(.3rem); } to { opacity: 1; transform: none; } }
    @keyframes lah-bump { 30% { transform: scale(1.1); color: var(--npl-gold, #ffc83d); } }
    @media (prefers-reduced-motion: reduce) { .dot, .wait-dot, .amt.bump, .lah-grid, .crest { animation: none; } }
  `],
})
export class LiveAuctionHeaderComponent implements OnInit {
  protected readonly feed = inject(AuctionLiveFeed);
  private readonly league = inject(LeagueService);

  /** A sale, unsold or undo happened: the page below should reload its results (sold list, purses). */
  readonly resultsChanged = output<void>();

  protected readonly s = this.feed.state;
  /** Only while the auction is running; before it starts and after it ends the page shows its normal content. */
  protected readonly visible = computed(() => this.s()?.session === 'live');
  protected readonly bumpKey = signal(0);
  protected readonly photoFailed = signal<string | null>(null);
  protected readonly logoFailed = signal<string | null>(null);

  protected readonly photo = computed(() => {
    const f = this.s()?.player?.photo ?? null;
    return f && f !== this.photoFailed() ? this.league.playerPhoto(f) : null;
  });
  protected readonly logo = computed(() => {
    const f = this.s()?.team?.logo ?? null;
    return f && f !== this.logoFailed() ? this.league.logoUrl(f) : null;
  });

  private last: AuctionLiveState | null = null;

  constructor() {
    effect(() => {
      const st = this.s();
      untracked(() => this.onState(st));
    });
  }

  ngOnInit(): void {
    this.feed.start();
  }

  initials(name: string | null | undefined): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('').slice(0, 3);
  }

  private onState(st: AuctionLiveState | null): void {
    const prev = this.last;
    this.last = st;
    if (!st || !prev) return;
    // Highlight a new bid on the same player.
    if (st.phase === 'bidding' && prev.phase === 'bidding' && st.player?.id === prev.player?.id && st.bid !== prev.bid) this.bumpKey.update((k) => k + 1);
    // Sold / unsold totals moved (sale, unsold, undo): the results below are out of date.
    if (st.totals.sold !== prev.totals.sold || st.totals.unsold !== prev.totals.unsold || (st.phase === 'sold') !== (prev.phase === 'sold')) {
      this.resultsChanged.emit();
    }
  }
}
