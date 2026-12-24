/** Auction page with player categories (POOLUI-*) and the three pre-auction pages (PRE-*). The API is mocked. */
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { NEVER, delay, of, throwError } from 'rxjs';
import Swal from 'sweetalert2';
import { AuctionComponent } from './auction.component';
import { AuctionDisplayComponent } from '../auction-display/auction-display.component';
import { AuctionLiveFeed } from '../auction-display/auction-live';
import { PlayerCategoriesComponent } from '../pre-auction/categories.component';
import { PlayerCategorisationComponent } from '../pre-auction/categorisation.component';
import { PlayerPoolComponent } from '../pre-auction/player-pool.component';
import { AdminApiService } from '../../core/services/admin-api.service';
import { AuctionPoolService } from '../../core/services/auction-pool.service';
import { PresentationApiService } from '../../core/services/presentation.service';
import { UiService } from '../../core/services/ui.service';

const cat = (id: number, name: string, c: object = {}) => ({ id, season_year: 2026, name, description: null, color: '#ff8800', default_base_price: id * 100, display_order: id, is_active: true,
  counts: { assigned: 2, total: 2, available: 2, live: 0, sold: 0, unsold: 0, remaining: 2, excluded: 0, ...c } });
const pp = (id: number, x: object = {}) => ({ id, registration_no: 'NPL26-' + id, name: 'Player ' + id, age: 20, photo: null, type_of_player: 'Batsman', previous_team: 'Old', prev_runs: 5, prev_wickets: 1,
  base_price: 100, occupied_price: 0, auction_status: null, team_name: null, category_id: 1, category_name: 'Icon', category_color: '#ff8800', category_active: true, is_eligible: true, is_enabled: true,
  attempts: 0, state: 'available', blocked: null, ...x });
const idle = { version: 1, phase: 'idle', session: 'live', paused: false, player_id: null, bid: null, team_id: null };
const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const buttons = (el: Element) => Array.from(el.querySelectorAll('button')) as HTMLButtonElement[];
const btn = (el: Element, label: string) => buttons(el).find((b) => b.textContent!.replace(/\s+/g, ' ').trim().includes(label))!;

describe('Auction pool', () => {
  let ui: Record<string, jasmine.Spy>;
  let pool: Record<string, jasmine.Spy>;
  let api: Record<string, any>;
  let data: Record<string, any>;

  const base = () => {
    sessionStorage.removeItem('npl-pool-category');
    ui = { confirm: jasmine.createSpy().and.resolveTo(true), toast: jasmine.createSpy(), error: jasmine.createSpy(), apiMessage: jasmine.createSpy().and.callFake((e) => e?.error?.message ?? 'x') };
    data = { season: 2026, in_use: true, categories: [cat(1, 'Icon'), cat(2, 'Bowlers')], live: idle, available: { 1: [pp(1), pp(2)], 2: [pp(3, { category_id: 2 })] }, unsold: [pp(4, { state: 'unsold', auction_status: 'unsold' })] };
    const list = () => of({ status: true, season: 2026, data: [pp(1), pp(2, { category_id: null, category_name: null, blocked: 'No category' }), pp(5, { state: 'sold', auction_status: 'sold', blocked: 'Already sold' }), pp(6, { is_eligible: false, blocked: 'Not eligible this season' })] });
    const cats = () => of({ status: true, season: 2026, data: data['categories'] });
    const spy = (f: (...a: any[]) => unknown) => jasmine.createSpy().and.callFake(f);
    pool = {
      selector: spy((l: string, c: number | null) => of({ ...data, players: l === 'unsold' ? data['unsold'] : (c ? data['available'][c] ?? [] : []) }).pipe(delay(0))), // answers later, like the server
      start: spy((id: number, price?: number) => of({ status: true, data: pp(id, { state: 'live', base_price: price ?? 100 }) })),
      history: spy(() => of({ attempts: [{ id: 1, action: 'unsold', amount: 0, base_price: 100, team_name: null, category_name: 'Icon', created_at: '2026-12-24' }], changes: [] }).pipe(delay(0))),
      categories: spy(cats), saveCategory: spy(cats), setCategoryActive: spy(cats), reorderCategories: spy(cats), deleteCategory: spy(cats),
      players: spy(list), assign: spy(list), unassign: spy(list), setBasePrice: spy(list), setEligible: spy(list), setIncluded: spy(list),
    };
    api = {
      img: { player: 'p/', logo: 'l/' }, players: spy(() => of([1, 2, 3, 4].map((i) => ({ id: i, name: 'Player ' + i, status: 1, auction_status: i === 4 ? 'unsold' : null, base_price: 100, team: 0, batting_style: 'Left' })))),
      teams: spy(() => of([{ id: 7, team_name: 'Lions', short_name: 'lio', amount: 900, logo: null }])), bidHistory: spy(() => of([])), settings: spy(() => of({ bid_increment: '100', squad_max: '15' })),
      auctionLive: spy(() => of({ ...idle, player: null, team: null })), setAuctionLive: spy(() => of({ status: true, version: 2 })), markUnsold: spy(() => of({ status: true })),
    };
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideRouter([]), { provide: AdminApiService, useValue: api }, { provide: UiService, useValue: ui },
      { provide: AuctionPoolService, useValue: pool }, { provide: PresentationApiService, useValue: { get: () => NEVER } }] });
    TestBed.overrideComponent(AuctionDisplayComponent, { set: { providers: [{ provide: AuctionLiveFeed, useValue: { state: signal(null), status: signal('live'), start: () => undefined } }] } });
  };
  const page = async () => {
    base();
    const f = TestBed.createComponent(AuctionComponent);
    f.detectChanges(); await wait(20); f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const settle = async (ms = 15) => { await wait(ms); f.detectChanges(); };
    return { f, el, c: f.componentInstance as any, settle };
  };
  
  beforeEach(() => TestBed.resetTestingModule());
  afterEach(() => Swal.close());

  it('POOLUI-01 with categories the page has no player list, only a link to the Auction Player Pool', async () => {
    const { el } = await page();
    expect(el.querySelector('.pool-panel, .pool-item')).toBeNull();
    expect(el.querySelector('.stage-empty a')!.getAttribute('href')).toBe('/pre-auction/pool');
  });

  it('POOLUI-02 a player started on the pool page (or by another admin) comes on the stage; bids and the end follow', async () => {
    const { el, c, settle } = await page();
    data['live'] = { ...idle, phase: 'bidding', player_id: 2, bid: 100 };
    api['auctionLive'].and.returnValue(of({ ...data['live'], player: { id: 2, auctionCategory: { name: 'Icon', color: '#ff8800' } }, team: null }));
    c.feed.reload(); await settle();
    expect(c.current()?.id).toBe(2);
    expect(el.querySelector('.stage')!.textContent).toContain('Icon');
    data['live'] = { ...data['live'], bid: 300, team_id: 7 };
    c.feed.reload(); await settle();
    expect([c.bid(), c.teamId()]).toEqual([300, 7]);
    // An answer from before a change made here is ignored
    c.raise(1);
    c.onSynced({ ...data['live'], bid: 5 }, c.stamp() - 1);
    expect(c.bid()).toBe(400);
    await settle(200);
    data['live'] = { ...idle, phase: 'sold', player_id: 2 };
    c.feed.reload(); await settle();
    expect(c.current()).toBeNull();
  });

  it('POOLUI-03 cancelling asks first; a refused bid shows the real state and is not repeated', async () => {
    const { c, settle } = await page();
    c.start(pp(1)); await settle();
    ui['confirm'].and.resolveTo(false);
    await c.skip(); expect(c.current()).not.toBeNull();
    ui['confirm'].and.resolveTo(true);
    await c.skip(); await settle(20);
    expect(c.current()).toBeNull();
    expect(api['setAuctionLive'].calls.mostRecent().args[0]).toEqual({ phase: 'idle', paused: false });
    c.start(pp(2)); await settle();
    api['setAuctionLive'].and.returnValue(throwError(() => ({ status: 409, error: { message: 'Not on the block' } })));
    const n = api['setAuctionLive'].calls.count();
    c.selectTeam(7); await settle(20);
    expect(c.current()).toBeNull();
    expect(ui['error']).toHaveBeenCalledWith('Not accepted', 'Not on the block');
    expect(api['setAuctionLive'].calls.count()).toBe(n + 1);
  });

  it('POOLUI-04 add by hand: any eligible unsold player, also without a category, after a confirm', async () => {
    const { el, c, settle } = await page();
    btn(el, 'Add player by hand').click(); await settle(); await settle();
    const rows = () => Array.from(el.querySelectorAll('app-manual-player .row-btn')) as HTMLElement[];
    expect(rows().map((r) => r.querySelector('strong')!.textContent)).toEqual(['Player 1', 'Player 2']); // not the sold or ineligible one
    expect(rows()[1].textContent).toContain('No category');
    rows()[1].click(); await settle();
    expect(ui['confirm'].calls.mostRecent().args[0]).toBe('Start auction for Player 2?');
    expect(pool['start']).toHaveBeenCalledOnceWith(2, undefined, true);
    expect(c.current().id).toBe(2);
    expect(el.querySelector('app-manual-player')).toBeNull();
  });

  it('POOLUI-08 full-screen bar: category, player, confirm inside the bar', async () => {
    const { c, el, settle } = await page();
    spyOn(HTMLElement.prototype, 'requestFullscreen').and.resolveTo();
    btn(el, 'Full screen view').click(); await settle();
    const bar = () => el.querySelector('.fs-bar')!;
    const selects = bar().querySelectorAll('select');
    expect(selects.length).toBe(2);
    selects[0].value = '2'; selects[0].dispatchEvent(new Event('change')); await settle(); await settle();
    btn(bar(), 'Next in list').click(); await settle();
    expect(bar().textContent).toContain('Start auction for Player 3?');
    btn(bar(), 'Start auction').click(); await settle();
    expect(c.current().id).toBe(3);
    expect(ui['confirm']).not.toHaveBeenCalled();
    btn(bar(), 'Cancel player').click(); await settle();
    btn(bar(), 'Cancel auction').click(); await settle(20);
    expect(c.current()).toBeNull();
  });

  it('POOLUI-09 without categories (or tables) the full player list is used as before', async () => {
    base();
    pool['selector'].and.returnValue(throwError(() => ({ status: 503 })));
    const f = TestBed.createComponent(AuctionComponent);
    f.detectChanges(); await wait(); f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    btn(el.querySelector('section.pool-panel')!, 'Player 1').click(); await wait(10);
    expect(api['setAuctionLive'].calls.mostRecent().args[0]).toEqual({ phase: 'bidding', player_id: 1, bid: 100, team_id: null, paused: false });
    f.destroy();
  });

  const pre = async <T>(type: new (...a: any[]) => T) => {
    base();
    const f = TestBed.createComponent(type as any);
    f.detectChanges(); await wait(); f.detectChanges();
    return { el: f.nativeElement as HTMLElement, c: f.componentInstance as any, settle: async () => { await wait(); f.detectChanges(); } };
  };
  const type = (i: HTMLInputElement | HTMLSelectElement, v: string) => { i.value = v; i.dispatchEvent(new Event(i.tagName === 'SELECT' ? 'change' : 'input')); };

  it('PRE-01 categories: add with validation, reorder, switch off, delete with a warning', async () => {
    const { el, settle } = await pre(PlayerCategoriesComponent);
    btn(el, 'Add category').click(); await settle();
    btn(el, 'Save category').click(); await settle();
    expect(pool['saveCategory']).not.toHaveBeenCalled();
    type(el.querySelector('#c-name')!, 'All-Rounders'); type(el.querySelector('#c-price')!, '250');
    btn(el, 'Save category').click(); await settle();
    expect(pool['saveCategory'].calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ name: 'All-Rounders', default_base_price: 250, is_active: true, display_order: null }));
    (el.querySelector('[aria-label="Move Icon down"]') as HTMLElement).click();
    expect(pool['reorderCategories']).toHaveBeenCalledWith([2, 1]);
    (el.querySelector('[role="switch"]') as HTMLElement).click();
    expect(pool['setCategoryActive']).toHaveBeenCalledWith(1, false);
    (el.querySelector('[aria-label="Delete Icon"]') as HTMLElement).click(); await settle();
    expect(ui['confirm'].calls.mostRecent().args[1]).toContain('2 players will have no category');
    expect(pool['deleteCategory']).toHaveBeenCalledWith(1);
  });

  it('PRE-02 categorisation: filters, bulk assignment suggests the category price and allows another', async () => {
    const { el, c, settle } = await pre(PlayerCategorisationComponent);
    expect(el.querySelectorAll('tbody tr').length).toBe(4);
    c.grouped.set('no'); await settle();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    c.grouped.set('all'); c.eligible.set('no'); await settle();
    expect(el.querySelector('tbody')!.textContent).toContain('Player 6');
    c.eligible.set('all'); c.search.set('npl26-2'); await settle();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    c.search.set(''); await settle();
    (el.querySelector('[aria-label="Select all shown players"]') as HTMLElement).click(); await settle();
    expect(el.querySelector('.bulk-bar')!.textContent).toContain('3 selected'); // the sold player is left out
    btn(el, 'Assign category').click(); await settle(); await settle();
    type(el.querySelector('#a-cat')!, '2'); await settle();
    expect(c.price()).toBe(200);
    type(el.querySelector('#a-price')!, '260'); await settle();
    btn(el.querySelector('app-modal')!, 'Save').click(); await settle();
    expect(pool['assign']).toHaveBeenCalledWith([1, 2, 6], 2, 260);
    expect(c.picked().length).toBe(0);
  });

  it('PRE-04 pool: start a player from the list, the page stays open and shows who is live; refused or cancelled starts nobody', async () => {
    const { el, settle } = await pre(PlayerPoolComponent);
    const go = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    const starts = () => Array.from(el.querySelectorAll('tbody button')).filter((b) => b.textContent!.includes('Start auction')) as HTMLButtonElement[];
    expect(starts().length).toBe(1); // not for the sold or the ineligible player
    ui['confirm'].and.resolveTo(false);
    starts()[0].click(); await settle();
    expect(pool['start']).not.toHaveBeenCalled();
    ui['confirm'].and.resolveTo(true);
    pool['start'].and.returnValue(throwError(() => ({ status: 409, error: { message: 'Busy' } })));
    starts()[0].click(); await settle();
    expect(ui['error']).toHaveBeenCalledWith('Auction not started', 'Busy');
    expect(el.querySelector('.alert-info')).toBeNull();
    pool['start'].and.returnValue(of({ status: true, data: pp(1) }));
    pool['players'].and.returnValue(of({ status: true, season: 2026, data: [pp(1, { state: 'live' }), pp(5)] }));
    starts()[0].click(); await settle();
    expect(pool['start'].calls.mostRecent().args).toEqual([1, undefined]);
    expect(go).not.toHaveBeenCalled();
    expect(el.querySelector('.alert-info')!.textContent).toContain('Player 1');
    expect(starts().map((b) => b.disabled)).toEqual([true]); // one player at a time
  });

  it('PRE-05 pool: an unsold player is re-auctioned with a new base price; a finished category offers the next', async () => {
    const { el, c, settle } = await pre(PlayerPoolComponent);
    const go = spyOn(TestBed.inject(Router), 'navigateByUrl').and.resolveTo(true);
    c.players.set([pp(4, { state: 'unsold', auction_status: 'unsold' })]); await settle();
    btn(el, 'Re-auction').click(); await settle(); await settle(); await settle();
    expect(pool['start']).not.toHaveBeenCalled();
    expect(el.querySelector('app-player-history')!.textContent).toContain('Unsold');
    type(el.querySelector('#re-price')!, '60'); await settle();
    btn(el.querySelector('app-modal')!, 'Start auction').click(); await settle();
    expect(pool['start']).toHaveBeenCalledOnceWith(4, 60);
    expect(go).not.toHaveBeenCalled();
    c.categories.set([cat(1, 'Icon', { available: 0, remaining: 0, sold: 2 }), cat(2, 'Bowlers')]); c.choose(1); await settle();
    expect(el.textContent).toContain('all players in this category have been auctioned');
    btn(el, 'Next category: Bowlers').click(); await settle();
    expect(c.category()).toBe(2);
  });

  it('PRE-03 pool: uncategorised players are not listed but counted in a warning; include / exclude', async () => {
    const { el, c, settle } = await pre(PlayerPoolComponent);
    expect(el.querySelector('tbody')!.textContent).not.toContain('Player 2');
    expect(el.querySelector('.alert-warning')!.textContent).toContain('1 approved player has no category');
    expect(el.querySelectorAll('.pool-card').length).toBe(2);
    (el.querySelector('[aria-label="Player 1 is in the auction"]') as HTMLElement).click(); await settle();
    expect(pool['setIncluded']).toHaveBeenCalledWith([1], false);
    c.status.set('sold'); await settle();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect((el.querySelector('[role="switch"]') as HTMLInputElement).disabled).toBeTrue();
  });
});
