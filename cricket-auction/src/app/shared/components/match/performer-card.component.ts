import { Component, computed, inject, input, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { BestBatsman, BestBowler } from '../../../core/models/models';
import { LeagueService } from '../../../core/services/league.service';

/** Best batsman or best bowler of a match: photo, name, team and the key figures. */
@Component({
  selector: 'app-performer-card',
  standalone: true,
  imports: [DecimalPipe],
  template: `
    <div class="perf" [class.bowl]="kind() === 'bowl'" [class.compact]="compact()">
      <span class="tag"><i class="bi" [class.bi-fire]="kind() === 'bat'" [class.bi-bullseye]="kind() === 'bowl'" aria-hidden="true"></i>
        {{ kind() === 'bat' ? 'Best batsman' : 'Best bowler' }}</span>
      @if (bat() || bowl()) {
        <div class="d-flex align-items-center gap-2 mt-1">
          <span class="ph">
            @if (photo() && !failed()) { <img [src]="photo()" [alt]="'Photo of ' + name()" loading="lazy" decoding="async" (error)="failed.set(true)"> }
            @else { <span aria-hidden="true">{{ initials() }}</span> }
          </span>
          <div class="min-w-0">
            <div class="nm text-truncate" [title]="name()">{{ name() }}</div>
            @if (team()) { <div class="tm text-truncate">{{ team() }}</div> }
          </div>
        </div>
        @if (bat(); as b) {
          <div class="fig"><strong>{{ b.runs }}@if (b.notOut) {*}</strong><small> ({{ b.balls }})</small></div>
          <div class="meta">
            <span title="Fours">4s {{ b.fours }}</span><span title="Sixes">6s {{ b.sixes }}</span><span title="Strike rate">SR {{ b.strikeRate | number: '1.0-1' }}</span>
          </div>
        }
        @if (bowl(); as b) {
          <div class="fig"><strong>{{ b.wickets }}/{{ b.runs }}</strong><small> ({{ b.overs }} ov)</small></div>
          <div class="meta"><span title="Economy rate">Econ {{ b.economy | number: '1.2-2' }}</span>@if (b.maidens) { <span>{{ b.maidens }}M</span> }</div>
        }
      } @else {
        <p class="small text-muted-npl mb-0 mt-1">Not available</p>
      }
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .perf { height: 100%; border-radius: var(--npl-radius); padding: .65rem .75rem; background: rgba(244,122,32,.07); border: 1px solid rgba(244,122,32,.18); }
    .perf.bowl { background: rgba(30,158,90,.07); border-color: rgba(30,158,90,.2); }
    .tag { font-family: 'Barlow Condensed', sans-serif; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; font-size: .72rem; color: var(--npl-orange-dark); }
    .perf.bowl .tag { color: var(--npl-green-dark); }
    .ph { width: 2.5rem; height: 2.5rem; flex: none; border-radius: 50%; overflow: hidden; background: var(--npl-navy-800); color: #fff; display: grid; place-items: center;
      font-family: 'Barlow Condensed', sans-serif; font-weight: 800; font-size: .95rem; }
    .ph img { width: 100%; height: 100%; object-fit: cover; }
    .min-w-0 { min-width: 0; }
    .nm { font-weight: 700; font-size: .9rem; line-height: 1.2; }
    .tm { font-size: .75rem; color: var(--npl-muted); }
    .fig { margin-top: .4rem; font-family: 'Barlow Condensed', sans-serif; font-size: 1.35rem; line-height: 1; }
    .fig small { font-family: Inter, system-ui, sans-serif; font-size: .75rem; color: var(--npl-muted); }
    .meta { display: flex; flex-wrap: wrap; gap: .15rem .6rem; font-size: .72rem; color: var(--npl-muted); margin-top: .25rem; }
    .compact { padding: .5rem .6rem; }
    .compact .ph { width: 2rem; height: 2rem; font-size: .8rem; }
    .compact .fig { font-size: 1.15rem; }
    @media (min-width: 768px) { .perf:not(.compact) .ph { width: 3.25rem; height: 3.25rem; } .perf:not(.compact) .fig { font-size: 1.6rem; } }
  `],
})
export class PerformerCardComponent {
  private readonly league = inject(LeagueService);
  readonly kind = input.required<'bat' | 'bowl'>();
  readonly bat = input<BestBatsman | null | undefined>(null);
  readonly bowl = input<BestBowler | null | undefined>(null);
  readonly compact = input(false);
  protected readonly failed = signal(false);
  private readonly p = computed(() => this.bat() ?? this.bowl() ?? null);
  protected readonly name = computed(() => this.p()?.name ?? '');
  protected readonly team = computed(() => this.p()?.team ?? null);
  protected readonly photo = computed(() => this.league.playerPhoto(this.p()?.photo));
  protected readonly initials = computed(() => this.name().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?');
}
