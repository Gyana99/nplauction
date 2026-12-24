/**
 * Admin Auction page → audience display (ADM-*). The API is mocked: nothing is sold or saved.
 * Checks what the page sends to POST /auction/live, in which order, and that the auction itself
 * (sell / unsold / undo / budgets) works exactly as before even when the display cannot be updated.
 */
import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { AuctionComponent } from './auction.component';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { Player, Team } from '../../core/models/models';
import { AuctionDisplayComponent } from '../auction-display/auction-display.component';
import { AuctionLiveFeed } from '../auction-display/auction-live';
import { signal } from '@angular/core';
import { NEVER } from 'rxjs';
import { PresentationApiService } from '../../core/services/presentation.service';
import { AuctionPoolService } from '../../core/services/auction-pool.service';
import { provideRouter } from '@angular/router';

/** Elements matching a selector as an array. */
function all<T extends Element = Element>(root: Element, sel: string): T[] {
  return Array.prototype.slice.call(root.querySelectorAll(sel)) as T[];
}

const P = (id: number, extra: Partial<Player> = {}) => ({ id, name: 'Player ' + id, registration_no: 'NPL26-' + id, status: 1, auction_status: null, base_price: 100, team: 0, type_of_player: 'Batsman', age: 20, photo: null, ...extra } as unknown as Player);
const T = (id: number, amount = 1000) => ({ id, team_name: 'Team ' + id, short_name: 'T' + id, amount, logo: null } as unknown as Team);

describe('ADM auction page → display', () => {
  let calls: { url: string; body: unknown }[];
  let liveResult: () => Observable<unknown>;
  let live: unknown;
  let api: Record<string, jasmine.Spy> & { img: { player: string; logo: string } };

  const setup = (restore: unknown = null) => {
    calls = [];
    live = restore;
    liveResult = () => of({ status: true, version: calls.length });
    api = {
      img: { player: 'p/', logo: 'l/' },
      players: jasmine.createSpy().and.callFake(() => of([P(1), P(2), P(3, { auction_status: 'unsold' })])),
      teams: jasmine.createSpy().and.callFake(() => of([T(1), T(2, 150)])),
      bidHistory: jasmine.createSpy().and.callFake(() => of([])),
      settings: jasmine.createSpy().and.callFake(() => of({ bid_increment: '100', squad_max: '15' })),
      auctionLive: jasmine.createSpy().and.callFake(() => of(live)),
      setAuctionLive: jasmine.createSpy().and.callFake((body: unknown) => { calls.push({ url: 'auction/live', body }); return liveResult(); }),
      sell: jasmine.createSpy().and.callFake((p: number, t: number, b: number) => { calls.push({ url: 'updateBiding', body: { p, t, b } });
        return of({ status: true, data: { player_name: 'Player ' + p, team_name: 'Team ' + t, bid_amount: b, team_amount_left: 0 } }); }),
      markUnsold: jasmine.createSpy().and.callFake((p: number) => { calls.push({ url: 'markUnsold', body: { p } }); return of({ status: true }); }),
      undoSale: jasmine.createSpy().and.callFake(() => of({ status: true })),
    } as never;
    const ui = { confirm: () => Promise.resolve(true), toast: jasmine.createSpy('toast'), error: jasmine.createSpy('error'), apiMessage: () => 'x' };
    TestBed.configureTestingModule({
      imports: [AuctionComponent],
      providers: [provideHttpClient(), provideRouter([]), { provide: AdminApiService, useValue: api }, { provide: UiService, useValue: ui },
        // No player categories in these tests: the page works from the full player list.
        { provide: AuctionPoolService, useValue: { selector: () => NEVER } },
        { provide: PresentationApiService, useValue: { get: () => NEVER } }],
    });
    // The embedded display gets a stand-in feed: no network in these tests.
    TestBed.overrideComponent(AuctionDisplayComponent, { set: { providers: [{ provide: AuctionLiveFeed, useValue: { state: signal(null), status: signal('live'), start: () => undefined } }] } });
    const f = TestBed.createComponent(AuctionComponent);
    f.detectChanges();
    return { f, c: f.componentInstance as unknown as Record<string, any>, ui };
  };
  const bodies = () => calls.filter((x) => x.url === 'auction/live').map((x) => x.body);

  afterEach(() => Swal.close());

  it('ADM-01 picking a player puts them on the display at the base price, no team yet', fakeAsync(() => {
    const { c } = setup();
    c['pick'](P(1));
    tick(10);
    expect(bodies()).toEqual([{ phase: 'bidding', player_id: 1, bid: 100, team_id: null, paused: false }]);
    flush();
  }));

  it('ADM-02 quick consecutive raises send only the latest bid (one request at a time)', fakeAsync(() => {
    const { c } = setup();
    c['pick'](P(1)); tick(10);
    c['selectTeam'](1); tick(10);
    c['raise'](1); c['raise'](1); c['raise'](1);
    tick(200);
    expect(bodies().slice(-1)).toEqual([{ phase: 'bidding', player_id: 1, bid: 400, team_id: 1, paused: false }]);
    expect(bodies().length).toBe(3); // pick, team, one for the three raises
    flush();
  }));

  it('ADM-03 changing the leading team and correcting the bid are sent', fakeAsync(() => {
    const { c } = setup();
    c['pick'](P(1)); tick(10);
    c['selectTeam'](1); c['raise'](2); tick(200);
    c['selectTeam'](2); tick(10);
    c['setBid']('150'); tick(450);
    expect(bodies().slice(-1)).toEqual([{ phase: 'bidding', player_id: 1, bid: 150, team_id: 2, paused: false }]);
    flush();
  }));

  it('ADM-04 SOLD: the pending bid goes first, then the sale; nothing is sent afterwards (server shows SOLD)', fakeAsync(() => {
    const { c } = setup();
    c['pick'](P(1)); tick(10);
    c['selectTeam'](1);
    c['raise'](3); // debounced, not sent yet
    c['sell']();
    tick(50); flush();
    const order = calls.map((x) => x.url);
    expect(order.slice(-2)).toEqual(['auction/live', 'updateBiding']);
    expect(calls.at(-1)!.body).toEqual({ p: 1, t: 1, b: 400 });
    expect((calls.at(-2)!.body as { bid: number }).bid).toBe(400);
    tick(5000); flush();
    expect(calls.at(-1)!.url).toBe('updateBiding'); // no idle overwrite of the SOLD screen
    expect(c['current']()).toBeNull();
  }));

  it('ADM-05 UNSOLD: same order, and the next pick shows the new player', fakeAsync(() => {
    const { c } = setup();
    c['pick'](P(2)); tick(10);
    c['unsold'](); tick(50); flush();
    expect(calls.at(-1)!.url).toBe('markUnsold');
    c['pick'](P(3)); tick(10);
    expect(bodies().at(-1)).toEqual({ phase: 'bidding', player_id: 3, bid: 100, team_id: null, paused: false });
    flush();
  }));

  it('ADM-06 Skip sends the waiting screen; Pause / Resume only toggles the pause', fakeAsync(() => {
    const { c } = setup();
    c['pick'](P(1)); tick(10);
    c['skip'](); tick(10);
    expect(bodies().at(-1)).toEqual({ phase: 'idle', paused: false });
    c['togglePause'](); tick(10);
    expect(bodies().at(-1)).toEqual({ pause_only: true, paused: true });
    c['togglePause'](); tick(10);
    expect(bodies().at(-1)).toEqual({ pause_only: true, paused: false });
    flush();
  }));

  it('ADM-07 display offline: the auction carries on, the sale is still recorded, and the update is retried', fakeAsync(() => {
    const { c } = setup();
    liveResult = () => throwError(() => new Error('offline'));
    c['pick'](P(1)); tick(10);
    expect(c['sync']()).toBe('error');
    c['selectTeam'](1); tick(10);
    liveResult = () => of({ status: true, version: 9 });
    tick(3100);
    expect(c['sync']()).toBe('ok');
    expect(bodies().at(-1)).toEqual({ phase: 'bidding', player_id: 1, bid: 100, team_id: 1, paused: false });
    liveResult = () => throwError(() => new Error('offline'));
    c['raise'](1);
    c['sell'](); tick(3100); flush();
    expect(api['sell']).toHaveBeenCalledWith(1, 1, 200);
  }));

  it('ADM-08 after a page refresh the player on the display is put back on the block (bid, team, pause)', fakeAsync(() => {
    const { c } = setup({ phase: 'bidding', paused: true, bid: 300, player: { id: 2 }, team: { id: 1 } });
    tick(10);
    expect(c['current']()?.id).toBe(2);
    expect([c['bid'](), c['teamId'](), c['paused']()]).toEqual([300, 1, true]);
    expect(bodies().length).toBe(0); // restoring does not re-send anything
    flush();
  }));

  it('ADM-09 a SOLD result on the display is not restored as a player on the block', fakeAsync(() => {
    const { c } = setup({ phase: 'sold', paused: false, bid: 300, player: { id: 2 }, team: { id: 1 } });
    tick(10);
    expect(c['current']()).toBeNull();
    flush();
  }));

  it('ADM-10 budget and squad rules unchanged: a team that cannot afford the bid cannot be chosen', fakeAsync(() => {
    const { f, c } = setup();
    c['pick'](P(1)); tick(10);
    c['selectTeam'](1); c['raise'](1); tick(200); // bid 200 > Team 2 purse 150
    f.detectChanges();
    const chips = all<HTMLButtonElement>(f.nativeElement, '.team-chip');
    expect(chips.map((b) => b.disabled)).toEqual([false, true]);
    expect(c['canSell']()).toBeTrue();
    flush();
  }));

  it('ADM-11 "Full screen view" shows the display over the page and asks for full screen; Back returns', fakeAsync(() => {
    const { f } = setup();
    const req = spyOn(HTMLElement.prototype, 'requestFullscreen').and.returnValue(Promise.resolve());
    const el = f.nativeElement as HTMLElement;
    all<HTMLButtonElement>(el, 'button').find((b) => b.textContent!.includes('Full screen view'))!.click();
    f.detectChanges();
    expect(el.querySelector('app-auction-display')).toBeTruthy();
    expect(req).toHaveBeenCalled();
    all<HTMLButtonElement>(el, 'app-auction-display button').find((b) => b.textContent!.includes('Back'))!.dispatchEvent(new Event('click'));
    f.detectChanges();
    expect(el.querySelector('app-auction-display')).toBeNull();
    flush();
  }));

  it('ADM-12 "Open display in new window" opens /auction/display in a named window', fakeAsync(() => {
    const { f } = setup();
    const open = spyOn(window, 'open').and.returnValue({ focus: () => undefined } as Window);
    all<HTMLButtonElement>(f.nativeElement, 'button').find((b) => b.textContent!.includes('new window'))!.click();
    expect(open).toHaveBeenCalledWith(jasmine.stringMatching(/\/auction\/display$/), 'npl-auction-display', jasmine.any(String));
    flush();
  }));

  const openFs = (f: ReturnType<typeof setup>['f']) => {
    spyOn(HTMLElement.prototype, 'requestFullscreen').and.returnValue(Promise.resolve());
    const el = f.nativeElement as HTMLElement;
    all<HTMLButtonElement>(el, 'button').find((b) => b.textContent!.includes('Full screen view'))!.click();
    f.detectChanges();
    const bar = () => el.querySelector('app-auction-display .fs-bar') as HTMLElement;
    const btn = (label: string) => all<HTMLButtonElement>(bar(), 'button').find((b) => b.textContent!.replace(/\s+/g, ' ').trim().startsWith(label))!;
    return { el, bar, btn };
  };

  it('ADM-13 full-screen: choose a player, teams bid by tapping, SOLD goes to the last bidder at that price', fakeAsync(() => {
    const { f, c, ui } = setup();
    const confirm = spyOn(ui, 'confirm').and.callThrough();
    const swal = spyOn(Swal, 'fire').and.callThrough();
    const { bar, btn } = openFs(f);
    expect(bar().textContent).toContain('Next player');
    const sel = bar().querySelector('select') as HTMLSelectElement;
    sel.value = sel.options[1].value; sel.dispatchEvent(new Event('change'));
    tick(10); f.detectChanges();
    expect(c['current']()?.id).toBe(1);
    const team = (i: number) => all<HTMLButtonElement>(bar(), '.fs-team')[i];
    team(0).click(); tick(200); f.detectChanges();       // Team 1 opens at the base price
    expect([c['bid'](), c['teamId']()]).toEqual([100, 1]);
    expect(team(0).disabled).toBeTrue();                  // cannot outbid itself
    team(1).click(); tick(200); f.detectChanges();       // Team 2 has only 150 points: it cannot bid 200, nothing changes
    expect(c['teamId']()).toBe(1);
    c['teams'].set([T(1), T(2, 5000)]); f.detectChanges();
    team(1).click(); tick(200); f.detectChanges();       // Team 2: 200
    team(0).click(); tick(200); f.detectChanges();       // Team 1: 300
    expect([c['bid'](), c['teamId']()]).toEqual([300, 1]);
    expect(bodies().at(-1)).toEqual({ phase: 'bidding', player_id: 1, bid: 300, team_id: 1, paused: false });
    expect(btn('SOLD').textContent).toContain('SOLD to T1 · 300');
    btn('SOLD').click(); f.detectChanges();
    expect(bar().textContent).toContain('Sell Player 1 to Team 1 for 300 pts?');
    btn('Confirm SOLD').click();
    tick(50); flush(); f.detectChanges();
    expect(api['sell']).toHaveBeenCalledWith(1, 1, 300);
    expect(confirm).not.toHaveBeenCalled();
    expect(swal).not.toHaveBeenCalled();
    expect(c['showDisplay']()).toBeTrue();
    expect(btn('Next in list')).toBeTruthy();             // result stays; you choose the next player
  }));

  it('ADM-16 full-screen bids: undo the last bid, budget limit, and "Next in list"', fakeAsync(() => {
    const { f, c } = setup();
    const { bar, btn } = openFs(f);
    c['teams'].set([T(1), T(2, 250)]); f.detectChanges();
    btn('Next in list').click(); tick(10); f.detectChanges();
    expect(c['current']()?.id).toBe(1);
    const team = (i: number) => all<HTMLButtonElement>(bar(), '.fs-team')[i];
    team(1).click(); tick(200); f.detectChanges();       // T2 100
    team(0).click(); tick(200); f.detectChanges();       // T1 200
    team(1).click(); tick(200); f.detectChanges();       // T2 can't: next 300 > 250
    expect([c['bid'](), c['teamId']()]).toEqual([200, 1]);
    expect(team(1).disabled).toBeTrue();
    btn('Undo bid').click(); tick(200); f.detectChanges();
    expect([c['bid'](), c['teamId']()]).toEqual([100, 2]);
    expect(bodies().at(-1)).toEqual({ phase: 'bidding', player_id: 1, bid: 100, team_id: 2, paused: false });
    btn('Undo bid').click(); tick(200); f.detectChanges();
    expect([c['bid'](), c['teamId']()]).toEqual([100, null]);
    expect(btn('Undo bid').disabled).toBeTrue();
    expect(btn('SOLD').disabled).toBeTrue();              // nobody has bid
    flush();
  }));

  it('ADM-14 full-screen controls: UNSOLD with confirm, cancel, random next player, errors shown in the bar', fakeAsync(() => {
    const { f, c } = setup();
    const { bar, btn } = openFs(f);
    c['pick'](P(2)); tick(10); f.detectChanges();
    btn('UNSOLD').click(); f.detectChanges();
    btn('Cancel').click(); f.detectChanges();
    expect(api['markUnsold']).not.toHaveBeenCalled();
    btn('UNSOLD').click(); f.detectChanges();
    btn('Confirm UNSOLD').click(); tick(50); flush(); f.detectChanges();
    expect(api['markUnsold']).toHaveBeenCalledWith(2);
    btn('Random').click(); tick(10); f.detectChanges();
    expect(c['current']()).not.toBeNull();
    api['markUnsold'].and.returnValue(throwError(() => ({ error: { message: 'x' } })));
    btn('UNSOLD').click(); f.detectChanges();
    btn('Confirm UNSOLD').click(); tick(50); flush(); f.detectChanges();
    expect(bar().querySelector('.fs-msg.err')!.textContent).toContain('Could not mark unsold');
  }));

  it('ADM-15 the public display window has no controls (the bar exists only in the admin full-screen view)', () => {
    TestBed.configureTestingModule({ imports: [AuctionDisplayComponent], providers: [provideHttpClient()] });
    TestBed.overrideComponent(AuctionDisplayComponent, { set: { providers: [{ provide: AuctionLiveFeed, useValue: { state: signal(null), status: signal('live'), start: () => undefined } }] } });
    const f = TestBed.createComponent(AuctionDisplayComponent);
    f.detectChanges();
    expect((f.nativeElement as HTMLElement).querySelector('.fs-bar, input, select')).toBeNull();
  });

  it('ADM-17 Start / End / Reopen auction: sends the session, ending clears the block; restores the session on load', fakeAsync(() => {
    const { f, c } = setup({ version: 5, phase: 'idle', session: 'not_started', paused: false, bid: null, player: null, team: null });
    tick(10); f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const btn = (label: string) => all<HTMLButtonElement>(el, 'button').find((b) => b.textContent!.includes(label));
    expect(c['session']()).toBe('not_started');
    btn('Start auction')!.click(); tick(10); f.detectChanges();
    expect(bodies().at(-1)).toEqual({ session: 'live' });
    c['pick'](P(1)); tick(10); f.detectChanges();
    btn('End auction')!.click(); tick(10); flush(); f.detectChanges();
    expect(bodies().at(-1)).toEqual({ session: 'completed' });
    expect(c['current']()).toBeNull();
    expect(el.textContent).toContain('The auction is marked as ended');
    expect(btn('Reopen auction')).toBeTruthy();
  }));
});
