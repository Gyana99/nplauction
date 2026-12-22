import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { CompletedMatch, Fixture, LiveContext, LiveMatch, LiveScoreLine } from '../../../core/models/models';
import { MatchListCardComponent } from './match-list-card.component';
import { MatchCard, battingFirstSide, cardFromCompleted, cardFromFixture, cardFromLive, tossMessage } from './match-card.model';

// Test reporter line for the report: "TC|<name>|<status>"
jasmine.getEnv().addReporter({ specDone: (r) => console.log(`TC|${r.fullName}|${r.status}`) });

const A = 'Royal Strikers';
const B = 'Thunder XI';
const line = (team: string, runs: number, wickets: number, overs: string, current = false, label = '1st innings'): LiveScoreLine =>
  ({ team, label, runs, wickets, overs, current });
const ctx = (p: Partial<LiveContext>): LiveContext => ({
  inningsLabel: '1st innings', battingSide: 0, bowlingSide: 1, runs: 0, overs: '0.0', currentRunRate: 0, target: null, runsNeeded: null,
  ballsRemaining: null, requiredRunRate: 4.5, striker: { name: 'Batter One', runs: 30, balls: 20 } as never, nonStriker: null,
  bowler: { name: 'Bowler', overs: '2.0', maidens: 0, runs: 12, wickets: 1 } as never, partnership: { runs: 22, balls: 14 },
  recentBalls: [{ label: '4', extra: null, runs: 4, boundary: true, wicket: false, legal: true }] as never, thisOver: [], pending: null, ...p,
});
const live = (scores: LiveScoreLine[], l: Partial<LiveContext> | null, toss = { winner: 0, decision: 'bat' as 'bat' | 'bowl' }, format = 'T20'): LiveMatch => ({
  id: 'taE2elM-', tournamentName: 'NPL', fixtureId: null, matchNo: 3, stage: 'League', title: 'x', venue: 'Main Ground', matchDate: '2026-12-22',
  format, status: 'live', result: null, summary: { scores }, updatedAt: '', version: 1, teams: [A, B], toss,
  teamA: { id: 1, name: A, short: 'RS', logo: 'rs.png' }, teamB: { id: 2, name: B, short: 'TX', logo: null },
  live: l === null ? null : ctx(l),
});
const done = (p: Partial<CompletedMatch>): CompletedMatch => ({
  id: 'abc12345', tournamentName: 'NPL', fixtureId: 9, matchNo: 4, stage: 'League', title: 'x', venue: 'Main Ground', matchDate: '2026-12-20',
  format: 'T20', status: 'finished', result: null, summary: { scores: [line(A, 150, 6, '20.0'), line(B, 125, 10, '18.3', false, '2nd innings')] },
  updatedAt: '', version: 1, teams: [A, B], winnerSide: null, winnerName: null, margin: null, outcome: 'won', hasScorecard: true,
  bestBatsman: { name: 'Star', runs: 80 } as never, bestBowler: { name: 'Ace', wickets: 4 } as never, ...p,
});

describe('LV /live listing card', () => {
  describe('match situations', () => {
    it('LV-01 upcoming fixture: Upcoming badge, both teams, no scores, start time message', () => {
      const f = { id: 7, match_no: 7, stage: 'League', team_a_id: 1, team_b_id: 2, team_a_name: A, team_a_short: 'RS', team_a_logo: 'rs.png',
        team_b_name: B, team_b_short: 'TX', team_b_logo: null, venue: 'Main Ground', match_date: '2026-12-24 16:00:00', status: 'scheduled',
        result_text: null, winner_team_id: null, winner_name: null, runcount_match_id: null } as Fixture;
      const c = cardFromFixture(f);
      expect(c.statusLabel).toBe('Upcoming');
      expect(c.teams.map((t) => t.name)).toEqual([A, B]);
      expect(c.teams.every((t) => !t.scores.length && !t.note)).toBeTrue();
      expect(c.message).toBe('Starts Thu, 24 Dec · 4:00 PM');
      expect(c.link).toBeNull();
      expect(cardFromFixture({ ...f, runcount_match_id: 'q1' }).link).toEqual(['/live', 'q1']);
    });

    it('LV-02 toss done, no ball yet: toss message, both teams yet to bat', () => {
      const c = cardFromLive(live([], null, { winner: 1, decision: 'bowl' }));
      expect(c.message).toBe('Thunder XI won the toss and elected to bowl.');
      expect(c.teams.map((t) => t.note)).toEqual(['Yet to bat', 'Yet to bat']);
      expect(c.teams[0].batting).toBeTrue(); // B chose to bowl, so A bats first
    });

    it('LV-03 batting-first side follows the toss decision', () => {
      expect(battingFirstSide({ winner: 0, decision: 'bat' })).toBe(0);
      expect(battingFirstSide({ winner: 0, decision: 'bowl' })).toBe(1);
      expect(battingFirstSide({ winner: 1, decision: 'bat' })).toBe(1);
      expect(battingFirstSide({ winner: 1, decision: 'bowl' })).toBe(0);
      expect(tossMessage([A, B], { winner: 0, decision: 'bat' })).toBe('Royal Strikers won the toss and elected to bat.');
    });

    it('LV-04 first innings: batting score, other side "Yet to bat", toss message', () => {
      const c = cardFromLive(live([line(B, 62, 2, '7.4', true)], { battingSide: 1, bowlingSide: 0, runs: 62, overs: '7.4' }, { winner: 0, decision: 'bowl' }));
      expect(c.teams[1].scores).toEqual([{ runs: 62, wickets: 2, overs: '7.4' }]);
      expect(c.teams[1].batting).toBeTrue();
      expect(c.teams[0].note).toBe('Yet to bat');
      expect(c.message).toBe('Royal Strikers won the toss and elected to bowl.');
    });

    it('LV-05 innings break: target message', () => {
      const c = cardFromLive(live([line(A, 156, 7, '20.0')], { runs: 156, overs: '20.0', pending: 'next-innings' }));
      expect(c.message).toBe('Innings break · Thunder XI need 157 to win');
      expect(c.teams[1].note).toBe('Yet to bat');
    });

    it('LV-06 second innings: both scores and runs / balls needed', () => {
      const c = cardFromLive(live([line(A, 156, 7, '20.0'), line(B, 129, 4, '17.2', true, '2nd innings')],
        { battingSide: 1, bowlingSide: 0, runs: 129, overs: '17.2', target: 157, runsNeeded: 28, ballsRemaining: 16 }));
      expect(c.teams[0].scores.length).toBe(1);
      expect(c.teams[1].scores.length).toBe(1);
      expect(c.message).toBe('Thunder XI need 28 runs from 16 balls');
      const one = cardFromLive(live([line(A, 10, 1, '2.0'), line(B, 10, 0, '1.5', true)], { battingSide: 1, bowlingSide: 0, target: 11, runsNeeded: 1, ballsRemaining: 1 }));
      expect(one.message).toBe('Thunder XI need 1 run from 1 ball');
    });

    it('LV-07 tie at the end of the chase: super over message', () => {
      const c = cardFromLive(live([line(A, 100, 5, '10.0'), line(B, 100, 8, '10.0')], { battingSide: 1, bowlingSide: 0, pending: 'super-over', target: 101, runsNeeded: 1 }));
      expect(c.message).toBe('Scores level · Super Over to follow');
    });

    it('LV-08 Test match: lead / trail instead of a target, break without a target', () => {
      const t = cardFromLive(live([line(A, 300, 10, '90.0'), line(B, 210, 4, '60.0', true, '1st innings')],
        { battingSide: 1, bowlingSide: 0, runs: 210 }, undefined, 'TEST'));
      expect(t.message).toBe('Thunder XI trail by 90 runs');
      expect(cardFromLive(live([line(A, 300, 10, '90.0')], { runs: 300, pending: 'next-innings' }, undefined, 'TEST')).message).toBe('Innings break');
    });

    it('LV-09 completed with a winner by runs / by wickets', () => {
      const r = cardFromCompleted(done({ result: 'Royal Strikers won by 25 runs', winnerSide: 0 }));
      expect(r.statusLabel).toBe('Completed');
      expect(r.message).toBe('Royal Strikers won by 25 runs');
      expect(r.teams[0].winner).toBeTrue();
      expect(r.tone).toBe('win');
      expect(r.teams.map((t) => t.scores[0])).toEqual([{ runs: 150, wickets: 6, overs: '20.0' }, { runs: 125, wickets: 10, overs: '18.3' }]);
      const w = cardFromCompleted(done({ result: null, winnerSide: 1, winnerName: B, margin: '6 wickets' }));
      expect(w.message).toBe('Thunder XI won by 6 wickets');
    });

    it('LV-10 tied, abandoned and no result', () => {
      expect(cardFromCompleted(done({ outcome: 'tied' })).message).toBe('Match tied');
      expect(cardFromCompleted(done({ outcome: 'tied' })).statusLabel).toBe('Tied');
      const ab = cardFromCompleted(done({ outcome: 'abandoned', status: 'abandoned', hasScorecard: false, id: null, summary: { scores: [] } }));
      expect([ab.statusLabel, ab.message, ab.link]).toEqual(['Abandoned', 'Match abandoned', null]);
      expect(cardFromCompleted(done({ outcome: 'no_result' })).message).toBe('No result');
      expect(cardFromCompleted(done({ outcome: 'tied' })).tone).toBe('neutral');
    });
  });

  describe('rendered card', () => {
    @Component({ standalone: true, imports: [MatchListCardComponent], template: `<app-match-list-card [card]="card()" />` })
    class Host { card = signal<MatchCard>(cardFromLive(live([line(A, 44, 5, '3.0')], { runs: 44, overs: '3.0' }))); }

    beforeEach(() => TestBed.configureTestingModule({ imports: [Host], providers: [provideRouter([{ path: '**', children: [] }]), provideHttpClient()] }));
    const render = (c?: MatchCard) => {
      const f = TestBed.createComponent(Host);
      if (c) f.componentInstance.card.set(c);
      f.detectChanges();
      return { f, el: f.nativeElement as HTMLElement };
    };

    it('LV-11 shows only status, teams, logos, scores and one message (no players, balls, rates, venue, buttons)', () => {
      const { el } = render(cardFromLive(live([line(A, 156, 7, '20.0'), line(B, 129, 4, '17.2', true)],
        { battingSide: 1, bowlingSide: 0, runs: 129, target: 157, runsNeeded: 28, ballsRemaining: 16, requiredRunRate: 10.5 })));
      const text = el.textContent!.replace(/\s+/g, ' ');
      expect(text).toContain('Live');
      expect(text).toContain('156/7');
      expect(text).toContain('129/4');
      expect(el.querySelectorAll('.msg').length).toBe(1);
      expect(el.querySelectorAll('app-team-crest').length).toBe(2);
      for (const hidden of ['Batter One', 'Bowler', 'CRR', 'RRR', '10.5', 'Main Ground', 'Recent', 'Partnership', 'scorecard']) expect(text).not.toContain(hidden);
      expect(el.querySelector('button, app-ball-strip')).toBeNull();
    });

    it('LV-12 the whole card is one link to /live/:id and is keyboard focusable', async () => {
      const { f, el } = render();
      const a = el.querySelectorAll('a');
      expect(a.length).toBe(1);
      expect(a[0].getAttribute('href')).toBe('/live/taE2elM-');
      expect(a[0].getAttribute('aria-label')).toContain('Royal Strikers 44/5 (3.0 overs)');
      a[0].focus();
      expect(document.activeElement).toBe(a[0]);
      a[0].click();
      await f.whenStable();
      expect(TestBed.inject(Router).url).toBe('/live/taE2elM-');
    });

    it('LV-13 completed card links with ?from=completed; no scorecard means no link', () => {
      expect(render(cardFromCompleted(done({ result: 'Royal Strikers won by 25 runs', winnerSide: 0 }))).el.querySelector('a')!.getAttribute('href'))
        .toBe('/live/abc12345?from=completed');
      const ab = render(cardFromCompleted(done({ outcome: 'abandoned', hasScorecard: false, id: null })));
      expect(ab.el.querySelector('a')).toBeNull();
      expect(ab.el.querySelector('article')).toBeTruthy();
    });

    it('LV-14 live update: same card element changes from first innings to chase to result', () => {
      const { f, el } = render(cardFromLive(live([line(A, 44, 5, '3.0', true)], { runs: 44 })));
      const node = el.querySelector('.mc');
      expect(el.textContent).toContain('Yet to bat');
      f.componentInstance.card.set(cardFromLive(live([line(A, 44, 5, '3.0'), line(B, 14, 1, '1.0', true)],
        { battingSide: 1, bowlingSide: 0, runs: 14, target: 45, runsNeeded: 31, ballsRemaining: 12 })));
      f.detectChanges();
      expect(el.querySelector('.mc')).toBe(node);
      expect(el.querySelector('.msg')!.textContent).toContain('Thunder XI need 31 runs from 12 balls');
      expect(el.textContent).not.toContain('Yet to bat');
      f.componentInstance.card.set(cardFromCompleted(done({ result: 'Thunder XI won by 9 wickets', winnerSide: 1 })));
      f.detectChanges();
      expect(el.querySelector('.status')!.textContent!.trim()).toBe('Completed');
      expect(el.querySelector('.msg')!.textContent!.trim()).toBe('Thunder XI won by 9 wickets');
      expect(el.querySelector('.team.winner .name')!.textContent).toBe('Thunder XI');
    });
  });
});
