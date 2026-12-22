import { Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TeamCrestComponent } from './team-crest.component';
import { MatchCard } from './match-card.model';

/**
 * Compact match card for the /live listing (live, upcoming and completed): status, both teams with logo and
 * score, and one situation / result line. The whole card is a link to /live/:id when the match has a scorecard.
 */
@Component({
  selector: 'app-match-list-card',
  standalone: true,
  imports: [RouterLink, NgTemplateOutlet, TeamCrestComponent],
  template: `
    @let c = card();
    @if (c.link) {
      <a class="mc npl-card" [class]="'is-' + c.status" [routerLink]="c.link" [queryParams]="c.query" [attr.aria-label]="label()">
        <ng-container [ngTemplateOutlet]="body" />
      </a>
    } @else {
      <article class="mc npl-card" [class]="'is-' + c.status" [attr.aria-label]="label()">
        <ng-container [ngTemplateOutlet]="body" />
      </article>
    }

    <ng-template #body>
      <span class="status" [class]="'st-' + c.status + ' lbl-' + c.statusLabel.toLowerCase().replace(' ', '-')">
        @if (c.status === 'live') { <span class="dot" aria-hidden="true"></span> }{{ c.statusLabel }}
      </span>
      <div class="teams">
        @for (t of c.teams; track $index) {
          <div class="team" [class.batting]="t.batting" [class.winner]="t.winner" [class.dim]="dimmed() && !t.batting && !t.winner">
            <app-team-crest [logo]="t.logo" [name]="t.name" [short]="t.short" size="2.25rem" />
            <span class="name">{{ t.name }}</span>
            <span class="score">
              @for (s of t.scores; track $index; let last = $last) {
                <b>{{ s.runs }}/{{ s.wickets }}</b><small>({{ s.overs }})</small>@if (!last) { <i class="amp">&amp;</i> }
              } @empty {
                @if (t.note) { <small class="note">{{ t.note }}</small> }
              }
            </span>
          </div>
        }
      </div>
      <p class="msg" [class]="'tone-' + c.tone">{{ c.message }}</p>
    </ng-template>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .mc { display: flex; flex-direction: column; height: 100%; padding: .85rem 1rem .9rem; color: var(--bs-body-color); text-decoration: none;
      transition: border-color .15s, box-shadow .15s; }
    a.mc { cursor: pointer; }
    a.mc:hover { border-color: rgba(244,122,32,.55); box-shadow: var(--npl-shadow); }
    a.mc:focus-visible { outline: 3px solid var(--npl-orange); outline-offset: 2px; }
    .mc.is-live { border-color: rgba(244,122,32,.45); }

    .status { align-self: flex-start; display: inline-flex; align-items: center; gap: .35rem; font-size: .68rem; font-weight: 800; letter-spacing: .08em;
      text-transform: uppercase; padding: .2rem .55rem; border-radius: 999px; background: var(--bs-secondary-bg); color: var(--npl-muted); }
    .st-live { background: #d32f2f; color: #fff; }
    .st-upcoming { background: rgba(244,122,32,.12); color: var(--npl-orange-dark); }
    .st-completed.lbl-completed { background: rgba(25,135,84,.12); color: var(--npl-green-dark); }
    .lbl-tied { background: rgba(255,193,7,.2); color: #8a6100; }
    .dot { width: .45rem; height: .45rem; border-radius: 50%; background: #fff; }

    .teams { display: grid; gap: .35rem; margin: .7rem 0 .6rem; }
    .team { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: .6rem; min-height: 2.5rem; }
    .name { font-weight: 700; font-size: .95rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .score { white-space: nowrap; text-align: right; font-family: 'Barlow Condensed', sans-serif; line-height: 1; }
    .score b { font-weight: 800; font-size: 1.45rem; }
    .score small { font-family: Inter, system-ui, sans-serif; font-size: .74rem; font-weight: 500; color: var(--npl-muted); margin-left: .2rem; }
    .score .note { font-size: .8rem; margin: 0; }
    .amp { font-style: normal; margin: 0 .25rem; color: var(--npl-muted); font-size: .9rem; }
    .team.batting .score b { color: var(--npl-orange-dark); }
    .team.winner .name { color: var(--npl-green-dark); }
    .team.dim .name, .team.dim .score b { color: var(--npl-muted); }

    .msg { margin: auto 0 0; padding-top: .55rem; border-top: 1px dashed var(--bs-border-color); font-size: .84rem; font-weight: 600; line-height: 1.35; }
    .tone-live { color: var(--npl-orange-dark); }
    .tone-win { color: var(--npl-green-dark); }
    .tone-neutral { color: var(--npl-muted); font-weight: 500; }
    @media (max-width: 359.98px) { .mc { padding: .75rem .8rem; } .score b { font-size: 1.3rem; } }
  `],
})
export class MatchListCardComponent {
  readonly card = input.required<MatchCard>();

  /** Fade the side that is not batting (live) or that lost (completed with a winner). */
  protected readonly dimmed = computed(() => {
    const c = this.card();
    return (c.status === 'live' && c.teams.some((t) => t.batting)) || (c.status === 'completed' && c.teams.some((t) => t.winner));
  });

  /** One sentence for screen readers: "Live. QA Alpha 44/5 (3.0), QA Bravo 14/1 (1.0). QA Bravo need 31 runs from 12 balls. Open match details." */
  protected readonly label = computed(() => {
    const c = this.card();
    const team = (t: MatchCard['teams'][number]) =>
      `${t.name}${t.scores.length ? ' ' + t.scores.map((s) => `${s.runs}/${s.wickets} (${s.overs} overs)`).join(' and ') : t.note ? ', ' + t.note.toLowerCase() : ''}`;
    const msg = c.message.replace(/\.$/, '');
    return `${c.statusLabel}. ${team(c.teams[0])}, ${team(c.teams[1])}. ${msg}.${c.link ? ' Open match details.' : ''}`;
  });
}
