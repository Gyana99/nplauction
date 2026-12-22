/**
 * Auction audience display (DSP-*) and its sync feed (FEED-*). Test ids appear in the "TC|" log lines.
 */
import { TestBed, fakeAsync, flush, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injectable, signal } from '@angular/core';
import { AuctionDisplayComponent } from './auction-display.component';
import { AUCTION_CHANNEL, AuctionLiveFeed, AuctionLiveState, pingDisplays } from './auction-live';

/** Elements matching a selector as an array. */
function all<T extends Element = Element>(root: Element, sel: string): T[] {
  return Array.prototype.slice.call(root.querySelectorAll(sel)) as T[];
}

const player = (p: Partial<AuctionLiveState['player']> = {}) => ({
  id: 7, registrationNo: 'NPL26-0007', name: 'Arjun Das', age: 24, photo: 'arjun.jpg', role: 'All-rounder', category: 'A',
  battingStyle: 'Right-hand bat', bowlingStyle: 'Right-arm medium', previousTeam: 'Royal Strikers', previousTournament: 'NPL 2025',
  prevMatches: 9, prevRuns: 312, prevWickets: 11, basePrice: 100, reauction: false, ...p,
});
const st = (p: Partial<AuctionLiveState> = {}): AuctionLiveState => ({
  version: 1, phase: 'idle', session: 'live', paused: false, bid: null, player: null, team: null,
  tournament: { name: 'NPL 2026', season: 2026 }, totals: { registered: 120, sold: 40, unsold: 6, remaining: 74 }, updatedAt: 'x', ...p,
});

@Injectable()
class FakeFeed {
  readonly state = signal<AuctionLiveState | null>(null);
  readonly status = signal<'connecting' | 'live' | 'reconnecting'>('live');
  started = 0;
  start() { this.started++; }
}

describe('DSP auction display', () => {
  let feed: FakeFeed;
  const render = (s: AuctionLiveState | null, embedded = false) => {
    TestBed.configureTestingModule({ imports: [AuctionDisplayComponent], providers: [provideHttpClient()] });
    TestBed.overrideComponent(AuctionDisplayComponent, { set: { providers: [{ provide: AuctionLiveFeed, useClass: FakeFeed }] } });
    const f = TestBed.createComponent(AuctionDisplayComponent);
    f.componentRef.setInput('embedded', embedded);
    feed = f.debugElement.injector.get(AuctionLiveFeed) as unknown as FakeFeed;
    feed.state.set(s);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    return { f, el, text: () => el.textContent!.replace(/\s+/g, ' ') };
  };

  it('DSP-01 waiting screen: tournament, season, Live Auction, waiting message and the four totals', () => {
    const { el, text } = render(st());
    expect(feed.started).toBe(1);
    expect(text()).toContain('NPL 2026');
    expect(text()).toContain('Season 2026');
    expect(el.querySelector('.waiting h1')!.textContent).toBe('Live Auction');
    expect(text()).toContain('Waiting for the next player');
    expect(all(el, '.tot b').map((b) => b.textContent)).toEqual(['120', '40', '6', '74']);
  });

  it('DSP-02 player on the block: photo, name, reg no, age, role, previous team, runs, wickets, base and current bid', () => {
    const { el, text } = render(st({ phase: 'bidding', player: player(), bid: 100 }));
    expect(el.querySelector<HTMLImageElement>('.photo img')!.src).toContain('storage/uploads/playerimage/arjun.jpg');
    for (const v of ['Arjun Das', 'NPL26-0007', 'Age 24', 'All-rounder', 'Category A', 'Royal Strikers', 'NPL 2025', '312', '11', 'Base price 100', 'On the block'])
      expect(text()).toContain(v);
    expect(el.querySelector('.amount')!.textContent).toContain('100');
    expect(text()).toContain('Waiting for the first bid');
  });

  it('DSP-03 highest bidding team with logo, and initials when there is no logo', () => {
    const { f, el } = render(st({ phase: 'bidding', player: player(), bid: 300, team: { id: 2, name: 'Thunder XI', short: 'TX', logo: 'tx.png' } }));
    expect(el.querySelector('.leader')!.textContent).toContain('Thunder XI');
    expect(el.querySelector<HTMLImageElement>('.leader img')!.src).toContain('storage/uploads/logo/tx.png');
    feed.state.set(st({ version: 2, phase: 'bidding', player: player(), bid: 300, team: { id: 3, name: 'Royal Kings', short: null, logo: null } }));
    f.detectChanges();
    expect(el.querySelector('.leader .crest')!.textContent!.trim()).toBe('RK');
  });

  it('DSP-04 no photo (or a broken one) shows the default silhouette', () => {
    const { f, el } = render(st({ phase: 'bidding', player: player({ photo: null }), bid: 100 }));
    expect(el.querySelector('.photo svg.silhouette')).toBeTruthy();
    feed.state.set(st({ version: 2, phase: 'bidding', player: player(), bid: 100 }));
    f.detectChanges();
    el.querySelector('.photo img')!.dispatchEvent(new Event('error'));
    f.detectChanges();
    expect(el.querySelector('.photo svg.silhouette')).toBeTruthy();
  });

  it('DSP-05 bid increases count up to the new amount and highlight; the screen always ends on the real amount', fakeAsync(() => {
    const { f, el } = render(st({ phase: 'bidding', player: player(), bid: 100 }));
    for (const [v, bid] of [[2, 200], [3, 300], [4, 250]] as const) {
      feed.state.set(st({ version: v, phase: 'bidding', player: player(), bid, team: { id: 1, name: 'A', short: 'A', logo: null } }));
      f.detectChanges();
      expect(el.querySelector('.amount.bump')).toBeTruthy();
      tick(900);
      f.detectChanges();
      expect(el.querySelector('.amount')!.textContent).toContain(String(bid));
    }
    flush();
  }));

  it('DSP-06 re-auction is labelled', () => {
    const { el } = render(st({ phase: 'bidding', player: player({ reauction: true }), bid: 100 }));
    expect(el.querySelector('.tag')!.textContent).toBe('Re-auction');
  });

  it('DSP-07 SOLD: stamp, photo, name, buying team and logo, final price and celebration', () => {
    const { el, text } = render(st({ phase: 'sold', player: player(), bid: 450, team: { id: 2, name: 'Thunder XI', short: 'TX', logo: 'tx.png' } }));
    expect(el.querySelector('.result.is-sold .stamp')!.textContent).toBe('Sold');
    expect(text()).toContain('Arjun Das');
    expect(el.querySelector('.buyer small')!.textContent).toBe('Sold to');
    expect(el.querySelector('.buyer b')!.textContent).toBe('Thunder XI');
    expect(el.querySelector('.final')!.textContent).toContain('450');
    expect(el.querySelector('.buyer img')).toBeTruthy();
    expect(el.querySelectorAll('.confetti i').length).toBeGreaterThan(30);
    expect(el.querySelector('.photo img')).toBeTruthy();
  });

  it('DSP-08 UNSOLD: stamp, name, photo and base price, no confetti', () => {
    const { el, text } = render(st({ phase: 'unsold', player: player() }));
    expect(el.querySelector('.result.is-unsold .stamp')!.textContent).toBe('Unsold');
    expect(el.querySelector('.final small')!.textContent).toBe('Base price');
    expect(el.querySelector('.final b')!.textContent).toContain('100');
    expect(el.querySelector('.photo img')).toBeTruthy();
    expect(el.querySelector('.confetti')).toBeNull();
  });

  it('DSP-09 the result stays until the next player; next player replaces it', () => {
    const { f, el } = render(st({ phase: 'sold', player: player(), bid: 450, team: { id: 2, name: 'Thunder XI', short: 'TX', logo: null } }));
    expect(el.querySelector('.result')).toBeTruthy();
    feed.state.set(st({ version: 2, phase: 'bidding', player: player({ id: 8, name: 'Next Player', registrationNo: 'NPL26-0008' }), bid: 100 }));
    f.detectChanges();
    expect(el.querySelector('.result')).toBeNull();
    expect(el.querySelector('.pname')!.textContent).toBe('Next Player');
  });

  it('DSP-10 paused overlay', () => {
    const { el } = render(st({ phase: 'bidding', player: player(), bid: 100, paused: true }));
    expect(el.querySelector('.paused h2')!.textContent).toBe('Auction paused');
  });

  it('DSP-11 read-only: no bidding controls, only the full-screen button (and Back in the embedded view)', () => {
    const { el } = render(st({ phase: 'bidding', player: player(), bid: 100 }));
    expect(el.querySelectorAll('input, select, textarea').length).toBe(0);
    expect(all(el, 'button').map((b) => b.textContent!.trim()).filter((t) => t !== 'Full screen' && t !== 'Exit full screen')).toEqual([]);
    TestBed.resetTestingModule();
    const emb = render(st(), true);
    expect(emb.text()).toContain('Back to auction');
  });

  it('DSP-12 full screen: F key and the button request full screen; Back closes the embedded view', () => {
    const { f, el } = render(st(), true);
    const req = spyOn(f.nativeElement as HTMLElement, 'requestFullscreen').and.returnValue(Promise.resolve());
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }));
    expect(req).toHaveBeenCalledTimes(1);
    const closed = jasmine.createSpy('closed');
    f.componentInstance.closed.subscribe(closed);
    all<HTMLButtonElement>(el, 'button').find((b) => b.textContent!.includes('Back'))!.click();
    expect(closed).toHaveBeenCalled();
  });

  it('DSP-14 auction not started / completed: waiting screen wording', () => {
    const { f, el } = render(st({ session: 'not_started' }));
    expect(el.querySelector('.wait-msg')!.textContent).toContain('starts soon');
    feed.state.set(st({ version: 2, session: 'completed' }));
    f.detectChanges();
    expect(el.querySelector('.waiting h1')!.textContent).toBe('Auction complete');
  });

  it('DSP-13 connection lost is shown, and the last state stays on screen', () => {
    const { f, el } = render(st({ phase: 'bidding', player: player(), bid: 100 }));
    feed.status.set('reconnecting');
    f.detectChanges();
    expect(el.querySelector('.conn')!.textContent).toContain('Reconnecting');
    expect(el.querySelector('.pname')!.textContent).toBe('Arjun Das');
  });
});

describe('FEED auction display sync', () => {
  let http: HttpTestingController;
  let feed: AuctionLiveFeed;
  let realES: typeof EventSource;
  let sources: FakeES[];

  class FakeES {
    static CLOSED = 2;
    readyState = 1;
    onopen: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private listeners: Record<string, ((e: MessageEvent) => void)[]> = {};
    constructor(public url: string) { sources.push(this); }
    addEventListener(t: string, fn: (e: MessageEvent) => void) { (this.listeners[t] ??= []).push(fn); }
    emit(data: unknown) { this.listeners['state']?.forEach((fn) => fn(new MessageEvent('state', { data: JSON.stringify(data) }))); }
    close() { this.readyState = 2; }
  }

  beforeEach(() => {
    sources = [];
    realES = window.EventSource;
    (window as unknown as { EventSource: unknown }).EventSource = FakeES;
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), AuctionLiveFeed] });
    http = TestBed.inject(HttpTestingController);
    feed = TestBed.inject(AuctionLiveFeed);
  });
  afterEach(() => {
    feed.ngOnDestroy();
    (window as unknown as { EventSource: unknown }).EventSource = realES;
  });

  it('FEED-01 loads the state at once and opens the event stream', () => {
    feed.start();
    http.expectOne((r) => r.url.endsWith('public/auction/live')).flush({ status: true, data: st({ version: 5 }) });
    expect(feed.state()!.version).toBe(5);
    expect(sources.length).toBe(1);
    expect(sources[0].url).toContain('public/auction/stream');
  });

  it('FEED-02 pushed changes are applied; an older version never replaces a newer one', () => {
    feed.start();
    http.expectOne(() => true).flush({ status: true, data: st({ version: 5 }) });
    sources[0].emit(st({ version: 6, phase: 'bidding', player: player(), bid: 200 }));
    expect(feed.state()!.bid).toBe(200);
    sources[0].emit(st({ version: 4, phase: 'idle' }));
    expect(feed.state()!.version).toBe(6);
    expect(feed.status()).toBe('live');
  });

  it('FEED-03 a ping from the admin page in the same browser reads the server state immediately', async () => {
    feed.start();
    http.expectOne(() => true).flush({ status: true, data: st({ version: 1 }) });
    pingDisplays();
    await new Promise((r) => setTimeout(r, 50));
    http.expectOne((r) => r.url.endsWith('public/auction/live')).flush({ status: true, data: st({ version: 2, phase: 'unsold', player: player() }) });
    expect(feed.state()!.phase).toBe('unsold');
    expect(AUCTION_CHANNEL).toBe('npl-auction-live');
  });

  it('FEED-04 stream down for 4 s: shows reconnecting, polls every 2 s, recovers when the stream is back', fakeAsync(() => {
    feed.start();
    http.expectOne(() => true).flush({ status: true, data: st({ version: 1 }) });
    sources[0].onopen!();
    sources[0].onerror!();
    tick(3900);
    expect(feed.status()).toBe('live');
    tick(200);
    expect(feed.status()).toBe('reconnecting');
    http.match(() => true).forEach((r) => r.flush({ status: true, data: st({ version: 1 }) }));
    tick(2000);
    const polls = http.match((r) => r.url.endsWith('public/auction/live'));
    expect(polls.length).toBe(1);
    polls[0].flush({ status: true, data: st({ version: 3, phase: 'bidding', player: player(), bid: 150 }) });
    expect(feed.state()!.version).toBe(3);
    sources[0].onopen!();
    expect(feed.status()).toBe('live');
    feed.ngOnDestroy();
    http.match(() => true);
  }));
});
