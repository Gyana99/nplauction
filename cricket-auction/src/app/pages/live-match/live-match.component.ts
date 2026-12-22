import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LeagueService } from '../../core/services/league.service';
import { LiveMatchDetail, ScoreInnings, XiPlayer } from '../../core/models/models';
import { EmptyStateComponent } from '../../shared/components/empty-state.component';
import { TeamCrestComponent } from '../../shared/components/match/team-crest.component';
import { BallStripComponent } from '../../shared/components/match/ball-strip.component';
import { PerformerCardComponent } from '../../shared/components/match/performer-card.component';
import { economy, parseDate, strikeRate, superOverScores, teamScores, tossText, tournamentLabel } from '../../shared/components/match/match-utils';

type Section = 'live' | 'scorecard' | 'commentary' | 'xi' | 'info';

const DESKTOP = '(min-width: 992px)';

/**
 * /live/:id — one scored match. Compact match header, sticky section tabs, and a main column (live view,
 * scorecard, commentary, Playing XI, match info) with a supporting side column on desktop.
 * Polls every 3 s (15 s in a background tab) while the match is live; a finished match is loaded once.
 */
@Component({
  selector: 'app-live-match',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe, NgTemplateOutlet, EmptyStateComponent, TeamCrestComponent, BallStripComponent, PerformerCardComponent],
  templateUrl: './live-match.component.html',
  styleUrls: ['./live-match.component.scss', './live-match.sections.scss'],
})
export class LiveMatchComponent implements OnInit, OnDestroy {
  readonly id = input.required<string>();
  /** ?from=completed when opened from the match history. */
  readonly from = input<string | undefined>();
  private readonly league = inject(LeagueService);

  readonly m = signal<LiveMatchDetail | null>(null);
  readonly notFound = signal(false);
  readonly failed = signal(false);
  /** Selected innings (index into scorecard). */
  readonly tab = signal(0);
  /** Set once the user picks an innings: live updates then never move the selection. */
  private userPickedInnings = false;
  private readonly picked = signal<Section | null>(null);
  /** Secondary sections (fall of wickets, partnerships) start open on desktop, collapsed on phones. */
  protected readonly desktop = signal(typeof matchMedia === 'function' ? matchMedia(DESKTOP).matches : true);
  private mq: MediaQueryList | null = null;
  private readonly onMq = (e: MediaQueryListEvent) => this.desktop.set(e.matches);

  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  protected readonly isLive = computed(() => this.m()?.status === 'live');
  protected readonly toCompleted = computed(() => this.from() === 'completed' || this.m()?.status === 'finished');
  protected readonly tournament = computed(() => (this.m()?.tournamentName ? tournamentLabel(this.m()!.tournamentName, this.m()!.season) : 'Friendly match'));
  protected readonly date = computed(() => parseDate(this.m()?.fixtureDate ?? this.m()?.matchDate));
  protected readonly toss = computed(() => tossText(this.m()?.teams, this.m()?.toss));
  protected readonly superOvers = computed(() => superOverScores(this.m()?.summary.scores));
  protected readonly hasWinner = computed(() => this.m()?.winnerSide === 0 || this.m()?.winnerSide === 1);

  /** Tabs shown only when the data behind them exists. */
  protected readonly sections = computed(() => {
    const x = this.m();
    const list: { key: Section; label: string }[] = [];
    if (!x) return list;
    if (x.status === 'live') list.push({ key: 'live', label: 'Live' });
    list.push({ key: 'scorecard', label: 'Scorecard' });
    if (x.scorecard.some((i) => i.commentary?.length)) list.push({ key: 'commentary', label: 'Commentary' });
    list.push({ key: 'info', label: 'Match Info' });
    if (x.playingXi?.some((t) => t.length)) list.push({ key: 'xi', label: 'Playing XI' });
    return list;
  });
  /** The user's tab if it still exists (e.g. "Live" disappears when the match ends), else Live / Scorecard. */
  protected readonly section = computed<Section>(() => {
    const keys = this.sections().map((s) => s.key);
    const p = this.picked();
    if (p && keys.includes(p)) return p;
    return keys.includes('live') ? 'live' : 'scorecard';
  });

  protected readonly sides = computed(() => {
    const x = this.m();
    if (!x) return [];
    const refs = [x.teamA, x.teamB];
    const batting = x.status === 'live' ? x.live?.battingSide ?? null : null;
    return [0, 1].map((idx) => ({
      idx,
      name: x.teams[idx],
      short: this.shortName(refs[idx]?.short, x.teams[idx]),
      logo: refs[idx]?.logo ?? null,
      scores: teamScores(x.summary.scores, x.teams[idx]),
      winner: x.winnerSide === idx,
      batting: batting === idx,
      dim: (this.hasWinner() && x.winnerSide !== idx) || (batting !== null && batting !== idx),
    }));
  });

  /** Team-wise innings switcher: logo, short name, score, innings label. */
  protected readonly inningsTabs = computed(() => {
    const x = this.m();
    if (!x) return [];
    const sides = this.sides();
    let superNo = 0;
    return x.scorecard.map((inn, i) => {
      const side = sides[inn.battingSide];
      const isSuper = inn.kind === 'super';
      if (isSuper) superNo++;
      const nth = x.scorecard.slice(0, i + 1).filter((s) => s.battingSide === inn.battingSide && s.kind !== 'super').length;
      return {
        i, short: side?.short ?? '', logo: side?.logo ?? null, name: side?.name ?? '',
        score: `${inn.runs}/${inn.wickets}`, overs: inn.overs,
        label: isSuper ? (superNo > 1 ? `Super over ${superNo}` : 'Super over') : x.format === 'TEST' || nth > 1 ? `${this.ordinal(nth)} inns` : 'Innings',
        live: x.status === 'live' && !inn.closed,
      };
    });
  });

  protected readonly badge = computed(() => ({
    won: { label: 'Completed', cls: 'done' }, tied: { label: 'Tied', cls: 'tied' },
    no_result: { label: 'No result', cls: 'nr' }, abandoned: { label: 'Abandoned', cls: 'nr' },
    live: { label: 'Live', cls: 'live' },
  })[this.m()?.outcome ?? 'won']);

  ngOnInit(): void {
    if (typeof matchMedia === 'function') {
      this.mq = matchMedia(DESKTOP);
      this.mq.addEventListener('change', this.onMq);
    }
    this.poll();
  }

  ngOnDestroy(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.mq?.removeEventListener('change', this.onMq);
  }

  protected retry(): void { this.failed.set(false); this.poll(); }
  protected pickSection(s: Section): void { this.picked.set(s); }
  protected pickInnings(i: number): void { this.userPickedInnings = true; this.tab.set(i); }

  protected readonly econ = economy;
  protected readonly sr = strikeRate;
  protected extras(i: ScoreInnings): number { return i.extras.wides + i.extras.noballs + i.extras.byes + i.extras.legbyes + i.extras.penalty; }
  protected share(a: number, b: number): number { return a + b ? (a * 100) / (a + b) : 50; }
  protected ordinal(n: number): string { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  protected photo(p: XiPlayer): string | null { return this.league.playerPhoto(p.photo); }
  protected initials(name: string): string { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?'; }
  protected logoOf(i: number): string | null { const x = this.m(); return (i === 0 ? x?.teamA?.logo : x?.teamB?.logo) ?? null; }

  private shortName(short: string | null | undefined, name: string | null | undefined): string {
    if (short?.trim()) return short.trim().toUpperCase();
    const words = (name ?? '').split(/\s+/).filter(Boolean);
    if (words.length > 1) return words.map((w) => w[0]).join('').slice(0, 4).toUpperCase();
    return (words[0] ?? '?').slice(0, 3).toUpperCase();
  }

  /** Playing XI members of the batting side who did not bat (closed innings only). */
  protected didNotBat(inn: ScoreInnings): string[] {
    const xi = this.m()?.playingXi?.[inn.battingSide as 0 | 1];
    if (!xi || !inn.closed || inn.kind === 'super') return [];
    const batted = new Set(inn.batting.map((b) => b.name));
    return xi.filter((p) => !p.sub && !batted.has(p.name)).map((p) => p.name);
  }

  private poll(): void {
    this.league.liveMatch(this.id()).subscribe({
      next: (r) => {
        const first = !this.m();
        this.failed.set(false);
        // Only re-render when the scorer saved something new (no flicker between polls).
        if (first || this.m()!.version !== r.version) this.m.set(r);
        const latest = Math.max(0, r.scorecard.length - 1);
        if (first) this.tab.set(latest);
        else if (!this.userPickedInnings && r.status === 'live' && latest > this.tab()) this.tab.set(latest); // a new innings started
        this.schedule(r.status === 'live');
      },
      error: (e) => {
        if (e?.status === 404) { this.notFound.set(true); return; }
        this.failed.set(true);
        if (this.m()) this.schedule(this.m()!.status === 'live'); // a live view keeps retrying
      },
    });
  }

  /** Polls only while the match is live. */
  private schedule(live: boolean): void {
    if (this.stopped || !live) return;
    this.timer = setTimeout(() => this.poll(), document.hidden ? 15000 : 3000);
  }
}
