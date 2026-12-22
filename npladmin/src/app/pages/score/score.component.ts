import { Component, HostListener, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  STRIKER_ONLY, allowedDismissals, chipText, ballClass, closeDay, current, editBall, eligibleBatters, eligibleBowlers, endInnings, endMatch,
  freeHitActive, isLimited, playerName, recordBall, recordPenalty, retireBatter, reviseInnings, setBowler, setNextBatter,
  setOpeners, startNextInnings, summarize, timedOutBatter,
} from '../../scoring/engine';
import { BallInput, Delivery, DismissalType, ExtraType } from '../../scoring/models';
import { MatchSessionService } from '../../scoring/match-session.service';
import { ScoreBoardComponent } from '../../scoring/board.component';
import { ScorecardComponent } from '../../scoring/scorecard.component';
import { ModalComponent } from '../../shared/modal.component';
import { AuthService } from '../../services/auth.service';
import { UiService } from '../../core/services/ui.service';

/**
 * Live ball-by-ball scoring (port of Run Count's scorer shell + scoring page).
 * Every action runs through the ICC engine and is saved straight away with a version check.
 */
@Component({
  selector: 'app-score',
  standalone: true,
  imports: [RouterLink, ScoreBoardComponent, ScorecardComponent, ModalComponent],
  template: `
    @if (loadError()) {
      <div class="alert alert-danger" role="alert">{{ loadError() }}</div>
      <a routerLink="/matches" class="btn btn-outline-primary">Back to matches</a>
    } @else if (loading() || !svc.state()) {
      <div class="empty"><span class="spinner-border" aria-hidden="true"></span><p class="mt-2">Opening the match…</p></div>
    } @else {
      @let st = s();
      @let i = inn();
      @let sm = sum();

      <div class="page-head mb-3">
        <div>
          <h1>Live scoring</h1>
          <p>
            @if (svc.record()?.matchNo) { Match {{ svc.record()?.matchNo }} · }{{ svc.record()?.tournamentName || 'Friendly match' }}
          </p>
        </div>
        <div class="d-flex flex-wrap gap-2 align-items-center">
          <span class="badge rounded-pill" [class]="saveBadge()" role="status">{{ saveText() }}</span>
          <button type="button" class="btn btn-sm btn-outline-primary btn-icon" (click)="svc.undo()" [disabled]="!svc.canUndo() || svc.saveStatus() === 'conflict'">
            <i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> Undo
          </button>
          @if (canEdit() && st.phase === 'live' && !i.closed && editable().length) {
            <button type="button" class="btn btn-sm btn-outline-primary btn-icon" (click)="openEdit()" [disabled]="svc.saveStatus() === 'conflict'">
              <i class="bi bi-pencil-square" aria-hidden="true"></i> Edit ball
            </button>
          }
          <a class="btn btn-sm btn-outline-primary btn-icon" [routerLink]="['/matches', id()]"><i class="bi bi-broadcast" aria-hidden="true"></i> Live view</a>
        </div>
      </div>

      @if (!canEdit()) {
        <div class="alert alert-warning">Only the scorer who started this match or an organiser can score it. <a [routerLink]="['/matches', id()]">Open the live view</a>.</div>
      }
      @if (svc.restored()) {
        <div class="alert alert-info d-flex flex-wrap align-items-center gap-2" role="status">
          <span class="flex-grow-1">Balls scored before the page was closed were not saved yet. They have been restored and are being saved now.</span>
          <button type="button" class="btn-close" aria-label="Dismiss" (click)="svc.restored.set(false)"></button>
        </div>
      }
      @if (svc.error()) {
        <div class="alert alert-danger d-flex flex-wrap align-items-center gap-2" role="alert">
          <span class="flex-grow-1">{{ svc.error() }}</span>
          @if (svc.saveStatus() === 'conflict') { <button type="button" class="btn btn-sm btn-danger" (click)="reload()">Reload match</button> }
        </div>
      }

      <nav class="seg mb-3" aria-label="Scoring views">
        <button type="button" [class.on]="tab() === 'score'" (click)="tab.set('score')">Score</button>
        <button type="button" [class.on]="tab() === 'card'" (click)="tab.set('card')">Scorecard</button>
      </nav>

      @if (tab() === 'card') {
        <app-scorecard [match]="st" />
      } @else {
        <div class="row g-3">
          <div class="col-lg-7">
            <app-score-board [match]="st" />

            @if (st.phase === 'finished') {
              <section class="panel mt-3"><div class="panel-body">
                <p class="result-banner">{{ st.result }}</p>
                <p class="small text-muted-npl mb-0">The match is finished. The result, points table and statistics are updated.</p>
              </div></section>
            } @else if (canEdit()) {
              @if (st.pending) {
                <section class="panel mt-3"><div class="panel-body">
                  @if (i.closed) {
                    <p class="fw-semibold">{{ i.label }} closed ({{ i.closeReason }}). {{ st.setup.teams[i.battingTeam].name }} made {{ sm.runs }}/{{ sm.wickets }} in {{ sm.overs }} overs.</p>
                  }
                  @switch (st.pending) {
                    @case ('follow-on-choice') {
                      <p>{{ st.setup.teams[st.innings[0].battingTeam].name }} lead by {{ leadAfterFirst() }} runs (follow-on margin {{ followOnMargin() }}).</p>
                      <div class="d-flex flex-wrap gap-2">
                        <button type="button" class="btn btn-accent" (click)="startNext(true)">Enforce follow-on</button>
                        <button type="button" class="btn btn-outline-primary" (click)="startNext(false)">Bat again</button>
                      </div>
                    }
                    @case ('super-over') {
                      <p><strong>Scores are level.</strong> Each side plays one over with two wickets. The team that batted second bats first.</p>
                      <div class="d-flex flex-wrap gap-2">
                        <button type="button" class="btn btn-accent" (click)="startNext()">Start Super Over</button>
                        <button type="button" class="btn btn-outline-primary" (click)="declareTie()">Call it a tie</button>
                      </div>
                    }
                    @default {
                      @if (preview(); as p) { <p>Next: {{ p.label }}, {{ p.team }} to bat{{ p.target !== null ? ', target ' + p.target : '' }}.</p> }
                      <button type="button" class="btn btn-accent" (click)="startNext()">Start next innings</button>
                    }
                  }
                </div></section>
              } @else if (needsOpeners()) {
                <section class="panel mt-3">
                  <div class="panel-head"><h2>Openers and first bowler</h2></div>
                  <div class="panel-body row g-2">
                    <div class="col-sm-4"><label class="form-label" for="o-s">Striker</label>
                      <select id="o-s" class="form-select" (change)="openStriker.set(val($event))"><option value="">Choose…</option>
                        @for (p of batPlayers(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }</select></div>
                    <div class="col-sm-4"><label class="form-label" for="o-n">Non-striker</label>
                      <select id="o-n" class="form-select" (change)="openNon.set(val($event))"><option value="">Choose…</option>
                        @for (p of batPlayers(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }</select></div>
                    <div class="col-sm-4"><label class="form-label" for="o-b">Opening bowler</label>
                      <select id="o-b" class="form-select" (change)="openBowler.set(val($event))"><option value="">Choose…</option>
                        @for (p of bowlerOptions(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }</select></div>
                    <div class="col-12"><button type="button" class="btn btn-accent" (click)="confirmOpeners()">Start innings</button></div>
                  </div>
                </section>
              } @else {
                @if (needsBatter()) {
                  <section class="panel mt-3">
                    <div class="panel-head"><h2>Wicket — who comes in?</h2></div>
                    <div class="panel-body d-flex flex-wrap gap-2 align-items-end">
                      <div class="flex-grow-1"><label class="form-label" for="n-b">Next batter</label>
                        <select id="n-b" class="form-select" (change)="nextBatter.set(val($event))"><option value="">Choose…</option>
                          @for (p of batterOptions(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }</select></div>
                      <button type="button" class="btn btn-accent" (click)="confirmBatter()">Send in</button>
                      <button type="button" class="btn btn-outline-secondary" (click)="markTimedOut()">Timed out</button>
                    </div>
                  </section>
                } @else if (needsBowler()) {
                  <section class="panel mt-3">
                    <div class="panel-head"><h2>Over {{ Math.floor(sm.legalBalls / 6) + 1 }} — who bowls?</h2></div>
                    <div class="panel-body d-flex flex-wrap gap-2 align-items-end">
                      <div class="flex-grow-1"><label class="form-label" for="n-w">Bowler</label>
                        <select id="n-w" class="form-select" (change)="nextBowler.set(val($event))"><option value="">Choose…</option>
                          @for (p of bowlerOptions(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }</select></div>
                      <button type="button" class="btn btn-accent" (click)="confirmBowler()">Start over</button>
                    </div>
                  </section>
                }
              }
            }

            @if (st.phase === 'live' && !needsOpeners()) {
              <section class="panel mt-3"><div class="panel-body">
                <div class="over-row mb-3">
                  <span class="over-no">Over {{ Math.floor(sm.legalBalls / 6) + 1 }}</span>
                  <ol class="balls" aria-label="Balls in this over">
                    @for (d of overRow().balls; track d.seq) { <li [class]="'ball ' + ballClass(d)">{{ chip(d) }}</li> }
                    @for (e of overRow().empties; track $index) { <li class="ball empty" aria-hidden="true"></li> }
                  </ol>
                </div>
                <div class="table-responsive">
                  <table class="table table-score">
                    <thead><tr><th scope="col">Batter</th><th scope="col" class="num">R</th><th scope="col" class="num">B</th><th scope="col" class="num">4s</th><th scope="col" class="num">6s</th><th scope="col" class="num">SR</th></tr></thead>
                    <tbody>
                      @for (b of crease(); track b.id) {
                        <tr [class.on-strike]="b.onStrike"><td>{{ b.name }}@if (b.onStrike) {<span class="visually-hidden"> (on strike)</span>}</td>
                          <td class="num"><strong>{{ b.runs }}</strong></td><td class="num">{{ b.balls }}</td><td class="num">{{ b.fours }}</td><td class="num">{{ b.sixes }}</td><td class="num">{{ b.strikeRate.toFixed(0) }}</td></tr>
                      }
                    </tbody>
                  </table>
                </div>
                <p class="small text-muted-npl my-2">Partnership {{ sm.partnershipRuns }} runs off {{ sm.partnershipBalls }} balls</p>
                @if (curBowler(); as b) {
                  <table class="table table-score">
                    <thead><tr><th scope="col">Bowler</th><th scope="col" class="num">O</th><th scope="col" class="num">M</th><th scope="col" class="num">R</th><th scope="col" class="num">W</th><th scope="col" class="num">Econ</th></tr></thead>
                    <tbody><tr><td>{{ b.name }}</td><td class="num">{{ b.overs }}</td><td class="num">{{ b.maidens }}</td><td class="num">{{ b.runs }}</td><td class="num"><strong>{{ b.wickets }}</strong></td><td class="num">{{ b.economy.toFixed(1) }}</td></tr></tbody>
                  </table>
                }
              </div></section>
            }
          </div>

          <div class="col-lg-5 pad-col">
            @if (st.phase === 'live' && canEdit() && canScore()) {
              <section class="score-pad" aria-label="Score this ball">
                <div class="seg" role="group" aria-label="Type of delivery">
                  @for (e of extraOptions; track e.v) {
                    <button type="button" [class.on]="extra() === e.v" [attr.aria-pressed]="extra() === e.v" (click)="setExtra(e.v)">{{ e.l }}</button>
                  }
                </div>
                @if (extra() === 'noball') {
                  <div class="seg" role="group" aria-label="Where the runs came from">
                    <button type="button" [class.on]="nbSource() === 'bat'" (click)="nbSource.set('bat')">Off the bat</button>
                    <button type="button" [class.on]="nbSource() === 'bye'" (click)="nbSource.set('bye')">Byes</button>
                    <button type="button" [class.on]="nbSource() === 'legbye'" (click)="nbSource.set('legbye')">Leg byes</button>
                  </div>
                }
                <p class="pad-hint">{{ hint() }}</p>
                @if (wicketOn()) {
                  <div class="row g-2 mb-2">
                    <div class="col-sm-6"><label class="form-label small" for="w-t">How out</label>
                      <select id="w-t" class="form-select form-select-sm" (change)="wType.set(toType(val($event)))">
                        @for (t of allowed(); track t) { <option [value]="t" [selected]="t === wType()">{{ t }}</option> }</select></div>
                    @if (!strikerOnly()) {
                      <div class="col-sm-6"><label class="form-label small" for="w-o">Batter out</label>
                        <select id="w-o" class="form-select form-select-sm" (change)="wOut.set(val($event))">
                          <option value="">{{ playerName(st, i.striker) }} (striker)</option>
                          <option [value]="i.nonStriker ?? ''">{{ playerName(st, i.nonStriker) }} (non-striker)</option></select></div>
                    }
                    @if (needsFielder()) {
                      <div class="col-sm-6"><label class="form-label small" for="w-f">{{ wType() === 'stumped' ? 'Wicket-keeper' : 'Fielder' }}</label>
                        <select id="w-f" class="form-select form-select-sm" (change)="wFielder.set(val($event))"><option value="">Choose…</option>
                          @for (p of fielders(); track p.id) { <option [value]="p.id">{{ p.name }}{{ p.sub ? ' (sub)' : '' }}</option> }</select></div>
                    }
                    <p class="pad-hint col-12 mb-0">Tap the runs completed to record the wicket. Use 0 for most dismissals.</p>
                  </div>
                }
                <div class="keys">
                  @for (r of [0, 1, 2, 3]; track r) { <button type="button" class="key" (click)="score(r)">{{ r }}</button> }
                  <button type="button" class="key" (click)="score(4)">4<small>ran four</small></button>
                  <button type="button" class="key" (click)="score(5)">5</button>
                  <button type="button" class="key four" (click)="score(4, true)">4<small>boundary</small></button>
                  <button type="button" class="key six" (click)="score(6, true)">6<small>boundary</small></button>
                  <button type="button" class="key wk" [class.on]="wicketOn()" [attr.aria-pressed]="wicketOn()" (click)="toggleWicket()">{{ wicketOn() ? 'Cancel wicket' : 'Wicket' }}</button>
                </div>
              </section>
            }

            @if (wideOpen()) {
              <app-modal title="Wide ball" width="460px" (closed)="closeWide()">
                <div class="wide-pop">
                  <p class="wp-note">1 run wide penalty is added automatically. Choose the runs the batters completed, or a boundary.</p>
                  <div class="wp-keys" role="group" aria-label="Runs completed off the wide">
                    @for (r of [0, 1, 2, 3, 4, 5]; track r) {
                      <button type="button" class="wp-key" [class.on]="!wBoundary() && !wCustom() && wRuns() === r" [attr.aria-pressed]="!wBoundary() && !wCustom() && wRuns() === r" (click)="pickWide(r)">+{{ r }}</button>
                    }
                    <button type="button" class="wp-key four" [class.on]="wBoundary()" [attr.aria-pressed]="wBoundary()" (click)="pickWideBoundary()">4<small>boundary</small></button>
                    <button type="button" class="wp-key" [class.on]="wCustom()" [attr.aria-pressed]="wCustom()" (click)="wCustom.set(true); wBoundary.set(false)">…<small>custom</small></button>
                  </div>
                  @if (wCustom()) {
                    <label class="form-label small mt-2" for="wp-c">Runs completed (0–7)</label>
                    <input id="wp-c" type="number" inputmode="numeric" min="0" max="7" class="form-control" [value]="wRuns()" (input)="wRuns.set(+val($event))">
                  }

                  <label class="wp-check mt-3"><input type="checkbox" class="form-check-input" [checked]="wWicket()" (change)="setWideWicket($any($event.target).checked)"> Wicket on this wide</label>
                  @if (wWicket()) {
                    <div class="row g-2 mt-1">
                      <div class="col-sm-6"><label class="form-label small" for="wp-t">How out</label>
                        <select id="wp-t" class="form-select" (change)="wType.set(toType(val($event)))">
                          @for (t of wideDismissals(); track t) { <option [value]="t" [selected]="t === wType()">{{ t }}</option> }</select></div>
                      @if (!strikerOnly()) {
                        <div class="col-sm-6"><label class="form-label small" for="wp-o">Batter out</label>
                          <select id="wp-o" class="form-select" (change)="wOut.set(val($event))">
                            <option value="" [selected]="!wOut()">{{ playerName(s(), inn().striker) }} (striker)</option>
                            <option [value]="inn().nonStriker ?? ''" [selected]="!!wOut() && wOut() === inn().nonStriker">{{ playerName(s(), inn().nonStriker) }} (non-striker)</option></select></div>
                      }
                      @if (needsFielder()) {
                        <div class="col-sm-6"><label class="form-label small" for="wp-f">{{ wType() === 'stumped' ? 'Wicket-keeper' : 'Fielder' }}</label>
                          <select id="wp-f" class="form-select" (change)="wFielder.set(val($event))"><option value="">Choose…</option>
                            @for (p of fielders(); track p.id) { <option [value]="p.id" [selected]="p.id === wFielder()">{{ p.name }}{{ p.sub ? ' (sub)' : '' }}</option> }</select></div>
                      }
                    </div>
                  }

                  <div class="wp-total" aria-live="polite">
                    <span class="ball extra">{{ wWicket() ? 'W+' : '' }}{{ wideTotal() }}WD</span>
                    <div>
                      <strong>{{ wideTotal() }} wide{{ wideTotal() === 1 ? '' : 's' }}</strong>
                      <span class="d-block small text-muted-npl">1 penalty + {{ wRunsSafe() }} {{ wBoundary() ? 'boundary' : 'run' + (wRunsSafe() === 1 ? '' : 's') }} · team +{{ wideTotal() }}, bowler +{{ wideTotal() }}, batter 0 · not a legal ball</span>
                      <span class="d-block small text-muted-npl">{{ wideStrike() }}</span>
                    </div>
                  </div>
                  @if (wideIssue(); as msg) { <div class="alert alert-warning py-2 small mb-0 mt-2" role="alert">{{ msg }}</div> }
                </div>
                <div footer class="d-flex gap-2 w-100">
                  <button type="button" class="btn btn-outline-secondary flex-fill" (click)="closeWide()">Cancel</button>
                  <button type="button" class="btn btn-accent flex-fill" [disabled]="!!wideIssue()" (click)="confirmWide()">Confirm {{ wideTotal() }}WD</button>
                </div>
              </app-modal>
            }

            @if (editOpen()) {
              <app-modal title="Edit a ball" width="520px" (closed)="editOpen.set(false)">
                <div class="wide-pop">
                  <p class="wp-note">Pick the ball to correct. Its batters, bowler and any wicket stay the same; every later ball is checked again. To change a legal ball into a wide or no-ball, use Undo.</p>
                  <ol class="balls mb-2" aria-label="Recent balls">
                    @for (d of editable(); track d.seq) {
                      <li><button type="button" [class]="'ball ' + ballClass(d)" [class.picked]="eSeq() === d.seq" [attr.aria-pressed]="eSeq() === d.seq"
                        [attr.aria-label]="'Over ' + (d.over + 1) + ': ' + chip(d)" (click)="pickEdit(d)">{{ chip(d) }}</button></li>
                    }
                  </ol>
                  @if (editBallSel(); as d) {
                    <p class="small mb-2"><strong>Over {{ d.over + 1 }}</strong> · {{ playerName(s(), d.bowler) }} to {{ playerName(s(), d.striker) }}
                      @if (d.wicket) { · <span class="text-danger">wicket: {{ playerName(s(), d.wicket.playerOutId) }} {{ d.wicket.type }}</span> }</p>
                    <div class="seg mb-2" role="group" aria-label="Type of delivery">
                      @for (e of editTypes(); track e.v) {
                        <button type="button" [class.on]="eExtra() === e.v" [attr.aria-pressed]="eExtra() === e.v" (click)="setEditExtra(e.v)">{{ e.l }}</button>
                      }
                    </div>
                    @if (eExtra() === 'noball') {
                      <div class="seg mb-2" role="group" aria-label="Where the runs came from">
                        <button type="button" [class.on]="eSource() === 'bat'" (click)="eSource.set('bat')">Off the bat</button>
                        <button type="button" [class.on]="eSource() === 'bye'" (click)="eSource.set('bye')">Byes</button>
                        <button type="button" [class.on]="eSource() === 'legbye'" (click)="eSource.set('legbye')">Leg byes</button>
                      </div>
                    }
                    <div class="wp-keys" role="group" aria-label="Runs">
                      @for (r of [0, 1, 2, 3, 4, 5, 6, 7]; track r) {
                        <button type="button" class="wp-key" [class.on]="!eBoundary() && eRuns() === r" (click)="eRuns.set(r); eBoundary.set(false)">{{ eExtra() === 'wide' ? '+' : '' }}{{ r }}</button>
                      }
                      <button type="button" class="wp-key four" [class.on]="eBoundary() && eRuns() === 4" (click)="eRuns.set(4); eBoundary.set(true)">4<small>boundary</small></button>
                      @if (editSixOk()) {
                        <button type="button" class="wp-key six" [class.on]="eBoundary() && eRuns() === 6" (click)="eRuns.set(6); eBoundary.set(true)">6<small>boundary</small></button>
                      }
                    </div>
                    @if (eError()) { <div class="alert alert-warning py-2 small mb-0 mt-2" role="alert">{{ eError() }}</div> }
                  } @else {
                    <p class="small text-muted-npl mb-0">Tap a ball above.</p>
                  }
                </div>
                <div footer class="d-flex gap-2 w-100">
                  <button type="button" class="btn btn-outline-secondary flex-fill" (click)="editOpen.set(false)">Cancel</button>
                  <button type="button" class="btn btn-accent flex-fill" [disabled]="eSeq() === null" (click)="confirmEdit()">Save correction</button>
                </div>
              </app-modal>
            }

            @if (st.phase === 'live' && canEdit()) {
              <section class="panel mt-3">
                <details class="panel-body">
                  <summary class="fw-semibold">More actions</summary>
                  <div class="d-flex flex-wrap gap-2 mt-3">
                    <button type="button" class="btn btn-sm btn-outline-primary" (click)="penalty()">+5 penalty runs</button>
                    @for (b of crease(); track b.id) {
                      <button type="button" class="btn btn-sm btn-outline-secondary" (click)="retire(b.id, 'hurt')">{{ b.name }} retires hurt</button>
                      <button type="button" class="btn btn-sm btn-outline-secondary" (click)="retire(b.id, 'out')">{{ b.name }} retired out</button>
                    }
                  </div>
                  @if (isLimitedMatch()) {
                    <div class="d-flex flex-wrap gap-2 align-items-end mt-3">
                      <div><label class="form-label small" for="r-o">Revised overs</label>
                        <input id="r-o" type="number" min="1" class="form-control form-control-sm" style="width:7rem" [value]="revOvers()" (input)="revOvers.set(+val($event))"></div>
                      @if (i.index === 1) {
                        <div><label class="form-label small" for="r-t">Revised target</label>
                          <input id="r-t" type="number" min="1" class="form-control form-control-sm" style="width:7rem" [value]="revTarget()" (input)="revTarget.set(+val($event))"></div>
                      }
                      <button type="button" class="btn btn-sm btn-outline-primary" (click)="revise()">Apply rain revision (DLS)</button>
                    </div>
                    <div class="d-flex flex-wrap gap-2 mt-3">
                      <button type="button" class="btn btn-sm btn-outline-danger" (click)="closeInn('Innings closed')">End innings now</button>
                    </div>
                  } @else {
                    <div class="d-flex flex-wrap gap-2 mt-3">
                      <button type="button" class="btn btn-sm btn-outline-primary" (click)="closeInn('Declared')">Declare innings</button>
                      <button type="button" class="btn btn-sm btn-outline-primary" (click)="nextDay()">Close the day's play</button>
                      <button type="button" class="btn btn-sm btn-outline-danger" (click)="closeInn('Close of play')">Close of play (draw)</button>
                    </div>
                  }
                  <div class="d-flex flex-wrap gap-2 mt-3">
                    <button type="button" class="btn btn-sm btn-outline-danger" (click)="finishMatch('no-result')">Abandon — no result</button>
                    @if (!isLimitedMatch()) { <button type="button" class="btn btn-sm btn-outline-danger" (click)="finishMatch('draw')">End as a draw</button> }
                  </div>
                </details>
              </section>
            }
          </div>
        </div>
      }
    }
  `,
})
export class ScoreComponent implements OnInit, OnDestroy {
  readonly id = input.required<string>();

  protected readonly svc = inject(MatchSessionService);
  private readonly auth = inject(AuthService);
  private readonly ui = inject(UiService);
  protected readonly Math = Math;
  protected readonly playerName = playerName;
  protected readonly chip = chipText;
  protected readonly ballClass = ballClass;

  protected readonly extraOptions: { v: ExtraType; l: string }[] = [
    { v: 'none', l: 'Normal' }, { v: 'wide', l: 'Wide' }, { v: 'noball', l: 'No ball' }, { v: 'bye', l: 'Bye' }, { v: 'legbye', l: 'Leg bye' },
  ];

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly tab = signal<'score' | 'card'>('score');

  readonly s = computed(() => this.svc.state()!);
  readonly inn = computed(() => current(this.s())!);
  readonly sum = computed(() => summarize(this.s(), this.inn()));

  readonly extra = signal<ExtraType>('none');
  readonly nbSource = signal<'bat' | 'bye' | 'legbye'>('bat');
  readonly wicketOn = signal(false);
  readonly wType = signal<DismissalType>('bowled');
  readonly wOut = signal('');
  readonly wFielder = signal('');
  readonly openStriker = signal('');
  readonly openNon = signal('');
  readonly openBowler = signal('');
  readonly nextBatter = signal('');
  readonly nextBowler = signal('');
  readonly revOvers = signal(10);
  readonly revTarget = signal(1);

  // Edit-ball popup (score correction of one of the last balls of the innings in progress).
  readonly editOpen = signal(false);
  readonly eSeq = signal<number | null>(null);
  readonly eExtra = signal<ExtraType>('none');
  readonly eRuns = signal(0);
  readonly eBoundary = signal(false);
  readonly eSource = signal<'bat' | 'bye' | 'legbye'>('bat');
  readonly eError = signal('');
  readonly editable = computed(() => this.inn().deliveries.filter((d) => d.kind === 'ball').slice(-12));
  readonly editBallSel = computed(() => { const q = this.eSeq(); return q === null ? null : this.inn().deliveries[q] ?? null; });
  readonly editTypes = computed(() => {
    const d = this.editBallSel();
    if (!d) return [];
    return d.legal
      ? [{ v: 'none' as ExtraType, l: 'Normal' }, { v: 'bye' as ExtraType, l: 'Bye' }, { v: 'legbye' as ExtraType, l: 'Leg bye' }]
      : [{ v: 'wide' as ExtraType, l: 'Wide' }, { v: 'noball' as ExtraType, l: 'No ball' }];
  });
  readonly editSixOk = computed(() => this.eExtra() === 'none' || (this.eExtra() === 'noball' && this.eSource() === 'bat'));
  /** Guards against an accidental double tap recording the same ball twice. */
  private lastTap = 0;

  // Wide popup: 1 penalty run + runs completed (MCC Law 22). All of it is wides.
  readonly wideOpen = signal(false);
  readonly wRuns = signal(0);
  readonly wBoundary = signal(false);
  readonly wCustom = signal(false);
  readonly wWicket = signal(false);
  readonly wError = signal('');
  readonly wRunsSafe = computed(() => { const r = this.wRuns(); return Number.isFinite(r) ? r : 0; });
  readonly wideTotal = computed(() => 1 + this.wRunsSafe());
  readonly wideDismissals = computed(() => allowedDismissals('wide', this.freeHit()));
  readonly wideStrike = computed(() => {
    if (this.wBoundary()) return 'Boundary: the batters stay at their ends.';
    return this.wRunsSafe() % 2 === 1 ? 'Odd runs completed: the batters change ends.' : 'The striker keeps the strike.';
  });
  readonly wideIssue = computed(() => {
    const r = this.wRuns();
    if (!Number.isInteger(r) || r < 0 || r > 7) return 'Enter whole runs from 0 to 7.';
    if (this.wWicket()) {
      const t = this.wType();
      if (this.wBoundary()) return 'A wide that reaches the boundary cannot also be a wicket.';
      if (STRIKER_ONLY.includes(t) && r > 0) return `No runs can be completed when the batter is ${t}. Choose +0.`;
      if (t === 'stumped' && !this.wFielder()) return 'Pick the wicket-keeper.';
    }
    return this.wError();
  });

  readonly canEdit = computed(() => {
    const rec = this.svc.record();
    const me = this.auth.user();
    return !!rec && !!me && (rec.ownerId === Number(me.id) || this.auth.role() === '1');
  });
  readonly freeHit = computed(() => freeHitActive(this.s(), this.inn()));
  readonly allowed = computed(() => allowedDismissals(this.extra(), this.freeHit()));
  readonly needsOpeners = computed(() => !this.inn().closed && this.inn().battingOrder.length === 0);
  readonly needsBatter = computed(() => { const i = this.inn(); return !i.closed && i.battingOrder.length > 0 && (!i.striker || !i.nonStriker); });
  readonly needsBowler = computed(() => { const i = this.inn(); return !i.closed && !!i.striker && !!i.nonStriker && !i.bowler; });
  readonly canScore = computed(() => { const i = this.inn(); return !this.s().pending && !i.closed && !!i.striker && !!i.nonStriker && !!i.bowler; });

  readonly batPlayers = computed(() => this.s().setup.teams[this.inn().battingTeam].players.filter((p) => !p.sub));
  readonly fielders = computed(() => this.s().setup.teams[this.inn().bowlingTeam].players);
  readonly batterOptions = computed(() => eligibleBatters(this.s(), this.inn()).map((id) => ({ id, name: playerName(this.s(), id) })));
  readonly bowlerOptions = computed(() => {
    const s = this.s();
    const i = this.inn();
    const ids = i.battingOrder.length === 0 ? s.setup.teams[i.bowlingTeam].players.filter((p) => !p.sub).map((p) => p.id) : eligibleBowlers(s, i);
    return ids.map((id) => ({ id, name: playerName(s, id) }));
  });
  readonly overRow = computed(() => {
    const balls = this.sum().thisOver;
    const legal = balls.filter((d) => d.legal).length;
    return { balls, empties: Array.from({ length: Math.max(0, 6 - legal) }) };
  });
  readonly crease = computed(() => this.sum().batters.filter((b) => b.atCrease));
  readonly curBowler = computed(() => { const id = this.inn().bowler; return id ? this.sum().bowlers.find((b) => b.id === id) : undefined; });
  readonly strikerOnly = computed(() => STRIKER_ONLY.includes(this.wType()));
  readonly needsFielder = computed(() => ['caught', 'stumped', 'run out'].includes(this.wType()));
  readonly preview = computed(() => {
    const s = this.s();
    if (!s.pending || s.pending === 'follow-on-choice') return null;
    const c = structuredClone(s);
    if (startNextInnings(c)) return null;
    const i = current(c)!;
    return { label: i.label, team: c.setup.teams[i.battingTeam].name, target: i.target };
  });

  ngOnInit(): void {
    void this.open();
  }

  ngOnDestroy(): void {
    if (this.svc.hasUnsaved()) this.ui.toast('Unsaved scoring changes will keep retrying while the app is open.', 'warning');
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnUnsaved(e: BeforeUnloadEvent): void {
    if (this.svc.hasUnsaved()) e.preventDefault();
  }

  private async open(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      await this.svc.load(this.id());
    } catch (e) {
      this.loadError.set(e instanceof HttpErrorResponse && e.status === 404 ? 'Match not found.' : this.ui.apiMessage(e, 'Could not open the match.'));
    } finally {
      this.loading.set(false);
    }
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    try { await this.svc.reload(); } catch (e) { this.loadError.set(this.ui.apiMessage(e, 'Could not reload the match.')); } finally { this.loading.set(false); }
  }

  saveText(): string {
    return ({ saving: 'Saving…', saved: 'Saved', error: 'Not saved — retrying', conflict: 'Changed elsewhere', idle: '' } as const)[this.svc.saveStatus()];
  }
  saveBadge(): string {
    return ({ saving: 'text-bg-info', saved: 'text-bg-success', error: 'text-bg-warning', conflict: 'text-bg-danger', idle: 'text-bg-secondary' } as const)[this.svc.saveStatus()];
  }

  isLimitedMatch = () => isLimited(this.s().setup);
  leadAfterFirst(): number { const s = this.s(); return summarize(s, s.innings[0]).runs - summarize(s, s.innings[1]).runs; }
  followOnMargin(): number { const d = this.s().setup.days; return d >= 5 ? 200 : d >= 3 ? 150 : d === 2 ? 100 : 75; }

  hint(): string {
    switch (this.extra()) {
      case 'wide': return 'Wide: 1 run is added automatically. Tap any extra runs run (4 boundary = ball reached the rope).';
      case 'noball': return 'No ball: 1 run is added and the next ball is a free hit. Tap the runs scored.';
      case 'bye': return 'Bye: runs go to extras, not to the batter or bowler.';
      case 'legbye': return 'Leg bye: runs go to extras, not to the batter or bowler.';
      default: return 'Tap the runs scored off the bat. Green 4 / gold 6 are boundaries.';
    }
  }

  val(e: Event): string { return (e.target as HTMLInputElement | HTMLSelectElement).value; }
  toType(v: string): DismissalType { return v as DismissalType; }

  setExtra(x: ExtraType): void {
    if (x === 'wide') {
      this.openWide();
      return;
    }
    this.extra.set(x);
    const ok = allowedDismissals(x, this.freeHit());
    if (!ok.includes(this.wType())) this.wType.set(ok[0]);
  }

  toggleWicket(): void {
    const on = !this.wicketOn();
    this.wicketOn.set(on);
    if (on && !this.allowed().includes(this.wType())) this.wType.set(this.allowed()[0]);
  }

  /** True (and ignored) when a scoring button is hit again within 400 ms: a double tap, not a second ball. */
  private doubleTap(): boolean {
    const now = Date.now();
    const dup = now - this.lastTap < 400;
    if (!dup) this.lastTap = now;
    return dup;
  }

  openEdit(): void {
    const list = this.editable();
    this.eError.set('');
    this.eSeq.set(null);
    if (list.length) this.pickEdit(list[list.length - 1]);
    this.editOpen.set(true);
  }

  pickEdit(d: Delivery): void {
    this.eSeq.set(d.seq);
    this.eExtra.set(d.extra);
    this.eRuns.set(d.runs);
    this.eBoundary.set(d.boundary);
    this.eSource.set(d.runsSource === 'bye' || d.runsSource === 'legbye' ? d.runsSource : 'bat');
    this.eError.set('');
  }

  setEditExtra(x: ExtraType): void {
    this.eExtra.set(x);
    if (this.eBoundary() && this.eRuns() === 6 && !this.editSixOk()) this.eBoundary.set(false);
    this.eError.set('');
  }

  confirmEdit(): void {
    const seq = this.eSeq();
    if (seq === null) return;
    const input: BallInput = { extra: this.eExtra(), runs: this.eRuns(), boundary: this.eBoundary() };
    if (this.eExtra() === 'noball') input.runsSource = this.eSource();
    if (this.svc.act((d) => editBall(d, seq, input))) {
      this.editOpen.set(false);
      this.ui.toast('Ball corrected. All totals have been recalculated.', 'success');
    } else {
      this.eError.set(this.svc.error() ?? 'This correction is not possible.');
      this.svc.error.set(null);
    }
  }

  score(runs: number, boundary = false): void {
    if (this.doubleTap()) return;
    const i = this.inn();
    const ball: BallInput = { extra: this.extra(), runs, boundary };
    if (this.extra() === 'noball') ball.runsSource = this.nbSource();
    if (this.wicketOn()) {
      const type = this.wType();
      const out = STRIKER_ONLY.includes(type) ? i.striker! : this.wOut() || i.striker!;
      ball.wicket = { type, playerOutId: out, fielderId: this.wFielder() || null };
    }
    if (this.svc.act((d) => recordBall(d, ball))) {
      this.extra.set('none');
      this.nbSource.set('bat');
      this.wicketOn.set(false);
      this.wOut.set('');
      this.wFielder.set('');
    }
  }

  openWide(): void {
    this.wRuns.set(0);
    this.wBoundary.set(false);
    this.wCustom.set(false);
    this.wError.set('');
    this.setWideWicket(this.wicketOn());
    this.wideOpen.set(true);
  }

  closeWide(): void {
    this.wideOpen.set(false);
    this.wError.set('');
  }

  pickWide(r: number): void {
    this.wRuns.set(r);
    this.wBoundary.set(false);
    this.wCustom.set(false);
    this.wError.set('');
  }

  pickWideBoundary(): void {
    this.wRuns.set(4);
    this.wBoundary.set(true);
    this.wCustom.set(false);
    this.wError.set('');
  }

  setWideWicket(on: boolean): void {
    this.wWicket.set(on);
    const ok = this.wideDismissals();
    if (on && !ok.includes(this.wType())) this.wType.set(ok[0]);
  }

  confirmWide(): void {
    if (this.wideIssue() || this.doubleTap()) return;
    const i = this.inn();
    const ball: BallInput = { extra: 'wide', runs: this.wRunsSafe(), boundary: this.wBoundary() };
    if (this.wWicket()) {
      const type = this.wType();
      const out = STRIKER_ONLY.includes(type) ? i.striker! : this.wOut() || i.striker!;
      ball.wicket = { type, playerOutId: out, fielderId: this.wFielder() || null };
    }
    if (this.svc.act((d) => recordBall(d, ball))) {
      this.wideOpen.set(false);
      this.extra.set('none');
      this.wicketOn.set(false);
      this.wOut.set('');
      this.wFielder.set('');
    } else {
      this.wError.set(this.svc.error() ?? 'This wide could not be recorded.');
    }
  }

  confirmOpeners(): void { this.svc.act((d) => setOpeners(d, this.openStriker(), this.openNon(), this.openBowler())); }
  confirmBatter(): void { if (this.svc.act((d) => setNextBatter(d, this.nextBatter()))) this.nextBatter.set(''); }
  markTimedOut(): void { if (this.svc.act((d) => timedOutBatter(d, this.nextBatter()))) this.nextBatter.set(''); }
  confirmBowler(): void { if (this.svc.act((d) => setBowler(d, this.nextBowler()))) this.nextBowler.set(''); }
  startNext(followOn?: boolean): void { this.svc.act((d) => startNextInnings(d, followOn)); }
  penalty(): void { this.svc.act((d) => recordPenalty(d)); }
  retire(id: string, kind: 'hurt' | 'out'): void { this.svc.act((d) => retireBatter(d, id, kind)); }
  nextDay(): void { this.svc.act((d) => closeDay(d)); }
  revise(): void { this.svc.act((d) => reviseInnings(d, this.revOvers(), this.inn().index === 1 ? this.revTarget() : undefined)); }

  async declareTie(): Promise<void> {
    if (await this.ui.confirm('Call it a tie?', 'The match ends as a tie without a Super Over.')) this.svc.act((d) => endMatch(d, 'tie'));
  }
  async closeInn(reason: 'Declared' | 'Innings closed' | 'Close of play'): Promise<void> {
    if (await this.ui.confirm(`${reason}?`, 'The current innings will be closed. You can undo straight after if this was a mistake.')) {
      this.svc.act((d) => endInnings(d, reason));
    }
  }
  async finishMatch(kind: 'draw' | 'no-result'): Promise<void> {
    const label = kind === 'draw' ? 'End the match as a draw?' : 'Abandon the match with no result?';
    if (await this.ui.confirm(label, 'The match will be finished and the fixture result updated.', 'Yes, finish', true)) this.svc.act((d) => endMatch(d, kind));
  }
}
