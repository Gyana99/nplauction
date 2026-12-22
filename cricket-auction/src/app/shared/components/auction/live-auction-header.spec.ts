import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LiveAuctionHeaderComponent } from './live-auction-header.component';
import { AuctionLiveFeed, AuctionLiveState } from '../../../core/services/auction-live';

/** Public /auction live header: every auction state the admin can produce, rendered from the live state. */
const st = (o: Partial<AuctionLiveState> = {}): AuctionLiveState => ({
  version: 1, phase: 'idle', session: 'live', paused: false, bid: null, player: null, team: null,
  tournament: { name: 'NPL 2026', season: '2026' }, totals: { registered: 25, sold: 3, unsold: 1, remaining: 21 }, updatedAt: null,
  ...o,
} as AuctionLiveState);
const player = {
  id: 7, registrationNo: 'NPL26-0007', name: 'Arjun Das', age: 24, photo: null, role: 'Batsman', category: null, battingStyle: null, bowlingStyle: null,
  previousTeam: null, previousTournament: null, prevMatches: null, prevRuns: null, prevWickets: null, basePrice: 100, reauction: false,
} as unknown as NonNullable<AuctionLiveState['player']>;
const team = { id: 3, name: 'Thunder XI', short: 'THX', logo: null };

describe('LAH public live auction header', () => {
  let feed: { state: ReturnType<typeof signal<AuctionLiveState | null>>; status: ReturnType<typeof signal<string>>; start: jasmine.Spy };

  const render = (s: AuctionLiveState | null) => {
    feed = { state: signal(s), status: signal('live'), start: jasmine.createSpy('start') };
    TestBed.configureTestingModule({ imports: [LiveAuctionHeaderComponent], providers: [provideHttpClient(), provideHttpClientTesting()] });
    TestBed.overrideComponent(LiveAuctionHeaderComponent, { set: { providers: [{ provide: AuctionLiveFeed, useValue: feed }] } });
    const f = TestBed.createComponent(LiveAuctionHeaderComponent);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const set = (n: AuctionLiveState) => { feed.state.set(n); f.detectChanges(); };
    const text = () => el.textContent!.replace(/\s+/g, ' ').trim();
    return { f, el, set, text, cmp: f.componentInstance };
  };

  it('LAH-01 starts the live feed once', () => {
    render(st());
    expect(feed.start).toHaveBeenCalledTimes(1);
  });

  it('LAH-02 auction not started, or no state yet: header hidden', () => {
    const { el, set } = render(null);
    expect(el.querySelector('.lah')).toBeNull();
    set(st({ session: 'not_started' }));
    expect(el.querySelector('.lah')).toBeNull();
  });

  it('LAH-03 live, waiting for a player', () => {
    const { el, text } = render(st());
    expect(el.querySelector('.live')!.textContent).toContain('Live auction');
    expect(text()).toContain('Waiting for the next player');
    expect(el.querySelector('.lah-grid')).toBeNull();
  });

  it('LAH-04 player selected, no bids: photo fallback, name, role, base price, waiting for first bid', () => {
    const { el, text } = render(st({ phase: 'bidding', player, bid: 100 }));
    expect(el.querySelector('.photo svg')).toBeTruthy();
    expect(el.querySelector('.name')!.textContent).toBe('Arjun Das');
    expect(text()).toContain('Batsman · Base 100');
    expect(el.querySelector('.lbl')!.textContent).toBe('Base price');
    expect(el.querySelector('.amt')!.textContent).toContain('100');
    expect(text()).toContain('Waiting for first bid');
  });

  it('LAH-05 bidding: current bid, highest bidder with logo / initials, bump animation on a new bid', () => {
    const { el, set, text } = render(st({ phase: 'bidding', player, bid: 200, team }));
    expect(el.querySelector('.lbl')!.textContent).toBe('Current bid');
    expect(text()).toContain('Highest bid Thunder XI');
    expect(el.querySelector('.crest')!.textContent!.trim()).toBe('THX');
    expect(el.querySelector('.amt.bump')).toBeNull();
    set(st({ version: 2, phase: 'bidding', player, bid: 300, team: { ...team, logo: 'thx.png' } }));
    expect(el.querySelector('.amt')!.textContent).toContain('300');
    expect(el.querySelector('.amt.bump')).toBeTruthy();
    expect(el.querySelector('.crest img')!.getAttribute('src')).toContain('thx.png');
  });

  it('LAH-06 team changed and bid corrected down: shows the new leader and lower amount', () => {
    const { el, set, text } = render(st({ phase: 'bidding', player, bid: 300, team }));
    set(st({ version: 2, phase: 'bidding', player, bid: 200, team: { id: 4, name: 'Royal Kings', short: 'RK', logo: null } }));
    expect(el.querySelector('.amt')!.textContent).toContain('200');
    expect(text()).toContain('Royal Kings');
    expect(text()).not.toContain('Thunder XI');
    set(st({ version: 3, phase: 'bidding', player, bid: 100, team: null })); // undo back to no bids
    expect(text()).toContain('Waiting for first bid');
    expect(el.querySelector('.lbl')!.textContent).toBe('Base price');
    set(st({ version: 4, phase: 'bidding', player, bid: 350, team: null })); // price raised before a team is chosen
    expect(el.querySelector('.lbl')!.textContent).toBe('Current bid');
  });

  it('LAH-07 SOLD: green status, final price, buying team; asks the page to reload results', () => {
    const { el, set, text, cmp } = render(st({ phase: 'bidding', player, bid: 450, team }));
    const reload = jasmine.createSpy('reload');
    cmp.resultsChanged.subscribe(reload);
    set(st({ version: 2, phase: 'sold', player, bid: 450, team, totals: { registered: 25, sold: 4, unsold: 1, remaining: 20 } }));
    expect(el.querySelector('.lah.sold')).toBeTruthy();
    expect(el.querySelector('.sold-tag')!.textContent).toBe('Sold');
    expect(el.querySelector('.amt')!.textContent).toContain('450');
    expect(text()).toContain('Sold to Thunder XI');
    expect(reload).toHaveBeenCalled();
  });

  it('LAH-08 UNSOLD: prominent status and base price, no team', () => {
    const { el, text } = render(st({ phase: 'unsold', player, bid: null }));
    expect(el.querySelector('.lah.unsold')).toBeTruthy();
    expect(el.querySelector('.unsold-tag')!.textContent).toBe('Unsold');
    expect(text()).toContain('Base price 100');
    expect(text()).toContain('No team bought this player');
    expect(el.querySelector('.crest')).toBeNull();
  });

  it('LAH-09 next player replaces the previous player and bidding team completely', () => {
    const { el, set, text } = render(st({ phase: 'sold', player, bid: 450, team }));
    set(st({ version: 2, phase: 'bidding', player: { ...player, id: 8, name: 'Bikash Rao', role: 'Bowler', basePrice: 150 }, bid: 150, team: null }));
    expect(el.querySelector('.name')!.textContent).toBe('Bikash Rao');
    expect(text()).not.toContain('Thunder XI');
    expect(text()).not.toContain('Sold');
    expect(el.querySelector('.amt.bump')).toBeNull(); // a new player is not a "bid change"
    expect(text()).toContain('Waiting for first bid');
  });

  it('LAH-10 paused and resumed', () => {
    const { set, text } = render(st({ phase: 'bidding', player, bid: 200, team }));
    set(st({ version: 2, phase: 'bidding', player, bid: 200, team, paused: true }));
    expect(text()).toContain('Auction temporarily paused');
    expect(text()).not.toContain('Arjun Das');
    set(st({ version: 3, phase: 'bidding', player, bid: 200, team }));
    expect(text()).toContain('Arjun Das');
  });

  it('LAH-11 auction completed: header hidden so the page shows the results', () => {
    const { el, set } = render(st({ phase: 'bidding', player, bid: 200, team }));
    set(st({ version: 2, session: 'completed' }));
    expect(el.querySelector('.lah')).toBeNull();
  });

  it('LAH-12 connection lost: reconnecting indicator', () => {
    const { set, text } = render(st());
    feed.status.set('reconnecting');
    set(st({ version: 2 }));
    expect(text()).toContain('Reconnecting');
  });

  it('LAH-13 re-auction label and photo url from the public uploads folder', () => {
    const { el } = render(st({ phase: 'bidding', player: { ...player, photo: 'p7.jpg', reauction: true }, bid: 100 }));
    expect(el.querySelector('.meta')!.textContent).toContain('Re-auction');
    expect(el.querySelector('.photo img')!.getAttribute('src')).toContain('p7.jpg');
  });

  it('LAH-14 no admin controls or private data in the header', () => {
    const { el } = render(st({ phase: 'bidding', player, bid: 200, team }));
    expect(el.querySelector('button, input, select, a')).toBeNull();
    expect(el.textContent).not.toMatch(/@|mobile|email/i);
  });

  afterEach(() => TestBed.inject(HttpTestingController, null)?.verify());
});
