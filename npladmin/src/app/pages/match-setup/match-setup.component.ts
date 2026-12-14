import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { FixtureSetup, SquadPlayer } from '../../core/models/models';
import { matchSummary, newMatch } from '../../scoring/engine';
import { MatchFormat, MatchSetup, Player, TeamIdx, enginePlayerId } from '../../scoring/models';
import { AvatarComponent } from '../../shared/avatar.component';

interface SideForm {
  /** Fixture match: NPL team id and the chosen squad players (XI first, then substitutes). */
  teamId: number | null;
  name: string;
  squad: SquadPlayer[];
  xi: number[];
  subs: number[];
  /** Friendly match: free-text player names. */
  names: string[];
}

/**
 * Start a match (port of Run Count's setup page).
 * From a fixture: teams and squads come from the auction, the XI is pre-filled from the owner's
 * saved Playing XI, and the server checks every player belongs to the squad.
 * Friendly: free-text teams and players, not counted in statistics.
 */
@Component({
  selector: 'app-match-setup',
  standalone: true,
  imports: [FormsModule, RouterLink, AvatarComponent],
  template: `
    <div class="page-head">
      <div>
        <h1>{{ fixtureId() ? 'Start match' : 'New friendly match' }}</h1>
        <p>
          @if (setup(); as su) {
            Match {{ su.fixture.match_no }} · {{ su.fixture.stage }} · {{ su.fixture.tournament_name || 'No tournament' }}
          } @else { Teams and players are typed here and the match does not count in statistics. }
        </p>
      </div>
      <a routerLink="/matches" class="btn btn-outline-primary btn-icon"><i class="bi bi-arrow-left" aria-hidden="true"></i> Matches</a>
    </div>

    @if (loading()) {
      <div class="empty"><span class="spinner-border" aria-hidden="true"></span></div>
    } @else if (blocked()) {
      <div class="alert alert-warning">{{ blocked() }}</div>
      @if (setup()?.fixture?.runcount_match_id) {
        <a class="btn btn-accent" [routerLink]="['/matches', setup()!.fixture.runcount_match_id]">Open the match</a>
      }
    } @else {
      <section class="panel mb-3">
        <div class="panel-head"><h2>Match details</h2></div>
        <div class="panel-body row g-3">
          <div class="col-md-6"><label class="form-label" for="m-title">Title</label>
            <input id="m-title" class="form-control" [(ngModel)]="title" [placeholder]="sides[0].name + ' vs ' + sides[1].name"></div>
          <div class="col-md-3"><label class="form-label" for="m-venue">Venue</label><input id="m-venue" class="form-control" [(ngModel)]="venue"></div>
          <div class="col-md-3"><label class="form-label" for="m-date">Date</label><input id="m-date" type="date" class="form-control" [(ngModel)]="date"></div>
          <div class="col-md-6">
            <span class="form-label d-block">Format</span>
            <div class="seg" role="group" aria-label="Format">
              @for (t of formats; track t) { <button type="button" [class.on]="format === t" (click)="onFormat(t)">{{ t === 'TEST' ? 'Test' : t === 'CUSTOM' ? 'Custom' : t }}</button> }
            </div>
          </div>
          @if (format !== 'TEST') {
            <div class="col-6 col-md-3"><label class="form-label" for="m-overs">Overs per innings</label>
              <input id="m-overs" type="number" min="1" max="50" class="form-control" [(ngModel)]="overs" [disabled]="format === 'T20' || format === 'ODI'"></div>
          } @else {
            <div class="col-6 col-md-3"><label class="form-label" for="m-days">Days (1-5)</label><input id="m-days" type="number" min="1" max="5" class="form-control" [(ngModel)]="days"></div>
            <div class="col-6 col-md-3"><label class="form-label" for="m-opd">Overs per day</label><input id="m-opd" type="number" min="1" max="120" class="form-control" [(ngModel)]="oversPerDay"></div>
          }
          <div class="col-6 col-md-3"><label class="form-label" for="m-pps">Players per side</label>
            <input id="m-pps" type="number" min="2" max="11" class="form-control" [ngModel]="playersPerSide()" (ngModelChange)="setPlayersPerSide($event)"></div>
        </div>
      </section>

      <div class="row g-3 mb-3">
        @for (side of sides; track $index; let ti = $index) {
          <div class="col-lg-6">
            <section class="panel h-100">
              <div class="panel-head">
                @if (fixtureId()) { <h2>{{ side.name }}</h2> } @else {
                  <input class="form-control fw-bold" [(ngModel)]="side.name" [attr.aria-label]="'Team ' + (ti + 1) + ' name'">
                }
                @if (fixtureId()) {
                  <span class="badge" [class.text-bg-success]="side.xi.length === playersPerSide()" [class.text-bg-warning]="side.xi.length !== playersPerSide()">XI {{ side.xi.length }}/{{ playersPerSide() }}</span>
                }
              </div>
              @if (fixtureId()) {
                <p class="small text-muted-npl px-3 pt-2 mb-1">Tap to add to the XI (in batting order). Tap again to move a player to substitutes (field only, max 2) or out.</p>
                <ul class="list-unstyled p-2 mb-0">
                  @for (p of side.squad; track p.id) {
                    <li>
                      <button type="button" class="pick w-100" (click)="cycle(ti, p.id)" [attr.aria-label]="p.name + ': ' + statusOf(ti, p.id)">
                        <app-avatar [src]="p.photo ? api.img.player + p.photo : null" [name]="p.name" />
                        <span class="flex-grow-1 text-start"><strong class="d-block">{{ p.name }}</strong>
                          <span class="small text-muted-npl">{{ p.type_of_player }}@if (p.player_roll && p.player_roll !== 'P') { · {{ p.player_roll }} }</span></span>
                        @switch (statusOf(ti, p.id)) {
                          @case ('xi') { <span class="badge text-bg-success">#{{ side.xi.indexOf(p.id) + 1 }}</span> }
                          @case ('sub') { <span class="badge text-bg-secondary">Sub</span> }
                          @default { <span class="badge text-bg-light border">Out</span> }
                        }
                      </button>
                    </li>
                  } @empty { <li class="empty small">No players have been bought by this team yet.</li> }
                </ul>
              } @else {
                <div class="panel-body">
                  @for (n of side.names; track $index; let pi = $index) {
                    <div class="input-group input-group-sm mb-1">
                      <span class="input-group-text" style="width:3rem">{{ pi < playersPerSide() ? pi + 1 : 'S' + (pi - playersPerSide() + 1) }}</span>
                      <input class="form-control" [(ngModel)]="side.names[pi]" [placeholder]="pi < playersPerSide() ? 'Player ' + (pi + 1) : 'Substitute (field only)'" [attr.aria-label]="side.name + ' player ' + (pi + 1)">
                    </div>
                  }
                </div>
              }
            </section>
          </div>
        }
      </div>

      <section class="panel mb-3">
        <div class="panel-head"><h2>Toss</h2></div>
        <div class="panel-body row g-3">
          <div class="col-md-6"><span class="form-label d-block">Toss won by</span>
            <div class="seg" role="group" aria-label="Toss winner">
              <button type="button" [class.on]="tossWinner === 0" (click)="tossWinner = 0">{{ sides[0].name || 'Team 1' }}</button>
              <button type="button" [class.on]="tossWinner === 1" (click)="tossWinner = 1">{{ sides[1].name || 'Team 2' }}</button>
            </div></div>
          <div class="col-md-6"><span class="form-label d-block">Elected to</span>
            <div class="seg" role="group" aria-label="Toss decision">
              <button type="button" [class.on]="tossDecision === 'bat'" (click)="tossDecision = 'bat'">Bat</button>
              <button type="button" [class.on]="tossDecision === 'bowl'" (click)="tossDecision = 'bowl'">Bowl</button>
            </div></div>
          <p class="col-12 mb-0 fw-semibold">{{ firstBat() }} bat first.</p>
        </div>
      </section>

      @if (error()) { <div class="alert alert-danger" role="alert">{{ error() }}</div> }
      <button type="button" class="btn btn-accent btn-lg btn-icon" [disabled]="busy()" (click)="start()">
        @if (busy()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> } @else { <i class="bi bi-play-fill" aria-hidden="true"></i> } Start match
      </button>
    }
  `,
  styles: [`
    .pick { display: flex; align-items: center; gap: .75rem; padding: .5rem .6rem; border: 0; border-radius: .6rem; background: transparent; color: inherit; }
    .pick:hover { background: rgba(27,55,102,.06); }
  `],
})
export class MatchSetupComponent implements OnInit {
  /** ?fixture=<id> (bound from the query string). */
  readonly fixture = input<string | undefined>();
  readonly fixtureId = computed(() => Number(this.fixture()) || 0);

  protected readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);

  protected readonly formats: MatchFormat[] = ['T20', 'ODI', 'TEST', 'CUSTOM'];
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly blocked = signal('');
  readonly setup = signal<FixtureSetup | null>(null);
  readonly playersPerSide = signal(11);

  title = '';
  venue = '';
  date = new Date().toISOString().slice(0, 10);
  format: MatchFormat = 'T20';
  overs = 20;
  days = 5;
  oversPerDay = 90;
  tossWinner: TeamIdx = 0;
  tossDecision: 'bat' | 'bowl' = 'bat';
  sides: [SideForm, SideForm] = [this.blankSide('Team A'), this.blankSide('Team B')];

  private blankSide(name: string): SideForm {
    return { teamId: null, name, squad: [], xi: [], subs: [], names: Array(13).fill('') };
  }

  async ngOnInit(): Promise<void> {
    if (!this.fixtureId()) {
      this.loading.set(false);
      return;
    }
    try {
      const su = await firstValueFrom(this.api.fixtureSetup(this.fixtureId()));
      this.setup.set(su);
      if (!su.can_start) this.blocked.set(su.start_error || 'This match cannot be started.');
      this.format = su.defaults.format;
      this.overs = su.defaults.format === 'T20' ? 20 : su.defaults.format === 'ODI' ? 50 : su.defaults.overs || 20;
      this.playersPerSide.set(su.defaults.players_per_side || 11);
      this.venue = su.fixture.venue ?? '';
      this.date = (su.fixture.match_date ?? '').slice(0, 10) || this.date;
      su.teams.forEach((t, i) => {
        const side = this.sides[i];
        side.teamId = t.team.id;
        side.name = t.team.team_name;
        side.squad = t.squad;
        const inSquad = new Set(t.squad.map((p) => p.id));
        const saved = t.saved_xi.filter((id) => inSquad.has(id));
        const order = [...saved, ...t.squad.map((p) => p.id).filter((id) => !saved.includes(id))];
        side.xi = order.slice(0, this.playersPerSide());
        side.subs = order.slice(this.playersPerSide(), this.playersPerSide() + 2);
      });
      this.title = `Match ${su.fixture.match_no}: ${this.sides[0].name} vs ${this.sides[1].name}`;
    } catch (e) {
      this.blocked.set(this.ui.apiMessage(e, 'Could not load the fixture.'));
    } finally {
      this.loading.set(false);
    }
  }

  onFormat(f: MatchFormat): void {
    this.format = f;
    if (f === 'T20') this.overs = 20;
    else if (f === 'ODI') this.overs = 50;
  }

  setPlayersPerSide(n: number): void {
    const v = Math.max(2, Math.min(11, Math.floor(Number(n)) || 11));
    this.playersPerSide.set(v);
    for (const side of this.sides) {
      while (side.xi.length > v) side.subs.unshift(side.xi.pop()!);
      side.subs = side.subs.slice(0, 2);
    }
  }

  statusOf(ti: number, id: number): 'xi' | 'sub' | 'out' {
    const s = this.sides[ti];
    return s.xi.includes(id) ? 'xi' : s.subs.includes(id) ? 'sub' : 'out';
  }

  /** out -> XI (if room, else sub) -> sub -> out */
  cycle(ti: number, id: number): void {
    const s = this.sides[ti];
    const st = this.statusOf(ti, id);
    if (st === 'out') {
      if (s.xi.length < this.playersPerSide()) s.xi = [...s.xi, id];
      else if (s.subs.length < 2) s.subs = [...s.subs, id];
      else this.ui.toast('XI and substitutes are full. Remove someone first.', 'info');
    } else if (st === 'xi') {
      s.xi = s.xi.filter((x) => x !== id);
      if (s.subs.length < 2) s.subs = [...s.subs, id];
    } else {
      s.subs = s.subs.filter((x) => x !== id);
    }
  }

  firstBat(): string {
    const i = this.tossDecision === 'bat' ? this.tossWinner : this.tossWinner === 0 ? 1 : 0;
    return this.sides[i].name || `Team ${i + 1}`;
  }

  async start(): Promise<void> {
    this.error.set('');
    const pps = this.playersPerSide();
    if (this.format !== 'TEST' && (!Number.isInteger(+this.overs) || +this.overs < 1)) return this.error.set('Enter a valid number of overs.');
    if (this.format === 'TEST' && (+this.days < 1 || +this.days > 5)) return this.error.set('Test matches are 1 to 5 days.');

    let teams: { name: string; players: Player[] }[];
    if (this.fixtureId()) {
      for (const s of this.sides) if (s.xi.length !== pps) return this.error.set(`${s.name}: pick exactly ${pps} players for the XI.`);
      teams = this.sides.map((s) => {
        const byId = new Map(s.squad.map((p) => [p.id, p.name]));
        return {
          name: s.name,
          players: [
            ...s.xi.map((id) => ({ id: enginePlayerId(id), name: byId.get(id)! })),
            ...s.subs.map((id) => ({ id: enginePlayerId(id), name: byId.get(id)!, sub: true })),
          ],
        };
      });
    } else {
      const names = this.sides.map((s) => s.name.trim());
      if (!names[0] || !names[1]) return this.error.set('Enter both team names.');
      if (names[0].toLowerCase() === names[1].toLowerCase()) return this.error.set('Team names must be different.');
      teams = this.sides.map((s, ti) => ({
        name: names[ti],
        players: s.names.slice(0, pps + 2).map((n, i) => {
          const sub = i >= pps;
          return { id: `${ti}-${i}`, name: n.trim() || (sub ? `${names[ti]} Sub ${i - pps + 1}` : `${names[ti]} P${i + 1}`), ...(sub ? { sub: true } : {}) };
        }),
      }));
      for (const t of teams) {
        if (new Set(t.players.map((p) => p.name.toLowerCase())).size !== t.players.length) return this.error.set(`${t.name}: player names must be different.`);
      }
    }

    const setup: MatchSetup = {
      title: this.title.trim() || `${teams[0].name} vs ${teams[1].name}`,
      venue: this.venue.trim(),
      date: this.date,
      format: this.format,
      oversPerInnings: this.format === 'TEST' ? 0 : +this.overs,
      days: this.format === 'TEST' ? +this.days : 1,
      oversPerDay: +this.oversPerDay,
      playersPerSide: pps,
      teams: [teams[0], teams[1]],
      tossWinner: this.tossWinner,
      tossDecision: this.tossDecision,
    };
    const state = newMatch(setup);
    this.busy.set(true);
    try {
      const link = this.fixtureId() ? { fixture_id: this.fixtureId(), team_ids: [this.sides[0].teamId!, this.sides[1].teamId!] as [number, number] } : undefined;
      const r = await firstValueFrom(this.api.createMatch(state, matchSummary(state), link));
      this.ui.toast('Match started');
      await this.router.navigate(['/matches', r.data!.id, 'score']);
    } catch (e) {
      this.error.set(this.ui.apiMessage(e, 'Could not start the match.'));
    } finally {
      this.busy.set(false);
    }
  }
}
