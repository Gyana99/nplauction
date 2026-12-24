import { Component, input, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { BrandingService } from '../../core/services/branding.service';
import { PresentationApiService, PresentationFeed, PresentationState } from '../../core/services/presentation.service';
import { AuthService } from '../../services/auth.service';
import { AuctionPresentationComponent } from './auction-presentation.component';

@Component({ selector: 'app-auction-display', standalone: true, template: 'LIVE DISPLAY' })
class DisplayStub { readonly hosted = input(false); }

const team = (id: number, over = {}) => ({ id, name: `Team ${id}`, short: `T${id}`, logo: null, owner: `Owner ${id}`, ownerPhoto: null, ownerDesignation: null, tagline: null, color: null, ...over });
function state(over: Partial<PresentationState> = {}): PresentationState {
  return {
    version: 1, slide: 'welcome',
    slides: [
      { key: 'welcome', type: 'welcome', page: 1, pages: 1, ids: [] },
      { key: 'organisers-1', type: 'organisers', page: 1, pages: 1, ids: [7] },
      { key: 'teams-1', type: 'teams', page: 1, pages: 2, ids: [1, 2, 3, 4] },
      { key: 'teams-2', type: 'teams', page: 2, pages: 2, ids: [5] },
      { key: 'announcement', type: 'announcement', page: 1, pages: 1, ids: [] },
      { key: 'live', type: 'live', page: 1, pages: 1, ids: [] },
    ],
    paused: false, autoPlay: false, slideSeconds: 10,
    branding: { name: 'Premier Cup', tagline: 'Play hard', logo: 'l.png', favicon: null },
    season: { name: 'Summer 2026', year: 2026 }, welcome: { title: 'Player Auction', message: 'Hello all' },
    announcement: { heading: 'Starting now', message: 'Take your seats', background: null, organisers: true, teams: true },
    organisers: [{ id: 7, name: 'Asha', designation: 'President', photo: null }],
    teams: [team(1, { color: '#123456', tagline: 'Go!' }), team(2), team(3), team(4), team(5)],
    ...over,
  };
}

describe('Auction presentation screen', () => {
  let f: ComponentFixture<AuctionPresentationComponent>;
  let el: HTMLElement;
  let api: { control: jasmine.Spy };
  let role: string | null;
  const live = signal<PresentationState | null>(null);
  const show = (over: Partial<PresentationState>) => { live.set(state(over)); f.detectChanges(); };
  const key = (k: string) => { document.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); f.detectChanges(); };
  const heading = () => el.querySelector('h1')?.textContent;

  beforeEach(() => {
    role = null;
    live.set(null);
    api = { control: jasmine.createSpy('control').and.callFake(() => of({ status: true, data: state({ version: 2, slide: 'organisers-1' }) })) };
    const brand = signal('');
    TestBed.configureTestingModule({
      imports: [AuctionPresentationComponent],
      providers: [
        { provide: PresentationApiService, useValue: api },
        { provide: AuthService, useValue: { isLoggedIn: () => role !== null, can: (r: string[]) => role !== null && r.includes(role) } },
        { provide: BrandingService, useValue: { set: (b: { name: string }) => brand.set(b.name), brand, name: brand, logo: () => 'logo.png', data: () => ({ tagline: 'Play hard' }) } },
      ],
    });
    TestBed.overrideComponent(AuctionPresentationComponent, { set: {
      imports: [DisplayStub],
      providers: [{ provide: PresentationFeed, useValue: { state: live, status: signal('live'), start: () => undefined, apply: (s: PresentationState) => live.set(s) } }],
    } });
    f = TestBed.createComponent(AuctionPresentationComponent);
    f.detectChanges();
    el = f.nativeElement;
  });

  it('AP-01 shows the saved branding, season and texts on the welcome slide', () => {
    show({});
    for (const t of ['Premier Cup', 'Summer 2026', 'Play hard', 'Player Auction', 'Hello all']) expect(el.textContent).toContain(t);
  });

  it('AP-02 shows exactly the four teams of a page, in their own colour', () => {
    show({ slide: 'teams-1' });
    const cards = el.querySelectorAll<HTMLElement>('.team');
    expect(cards.length).toBe(4);
    expect(cards[0].style.getPropertyValue('--accent')).toBe('#123456');
    expect(cards[0].textContent).toContain('Go!');
    expect(el.querySelector('.pager')!.textContent).toContain('1 / 2');
    show({ slide: 'teams-2', version: 2 });
    expect(el.querySelectorAll('.team').length).toBe(1);
  });

  it('AP-03 shows organisers with a default picture', () => {
    show({ slide: 'organisers-1' });
    expect(el.querySelector('.person')!.textContent).toContain('President');
    expect(el.querySelector('.person svg')).toBeTruthy();
  });

  it('AP-04 follows the organiser and team switches of the announcement', () => {
    show({ slide: 'announcement' });
    expect(el.querySelectorAll('.mini-teams li').length).toBe(5);
    expect(el.querySelector('.credits')!.textContent).toContain('Asha');
    show({ slide: 'announcement', version: 2, announcement: { ...state().announcement, organisers: false, teams: false } });
    expect(el.querySelector('.mini-teams')).toBeNull();
    expect(el.querySelector('.credits')).toBeNull();
  });

  it('AP-05 hands over to the existing live auction display', () => {
    show({ slide: 'live' });
    expect(el.textContent).toContain('LIVE DISPLAY');
    expect(el.querySelector('.frame')).toBeNull();
  });

  it('AP-06 without a login the keys only move this screen, until the controller changes something', () => {
    show({});
    key('ArrowRight');
    expect(heading()).toContain('organisers');
    key('ArrowLeft'); key('ArrowLeft');
    expect(heading()).toBe('Premier Cup');
    key('ArrowRight');
    show({ version: 2, slide: 'announcement' });
    expect(heading()).toBe('Starting now');
    expect(api.control).not.toHaveBeenCalled();
  });

  it('AP-07 with an auction manager signed in the keys control every screen', () => {
    role = '4';
    show({});
    key('ArrowRight');
    expect(api.control).toHaveBeenCalledWith('next', undefined, true);
    expect(heading()).toContain('organisers');
    key(' ');
    expect(api.control).toHaveBeenCalledWith('pause', undefined, true);
  });

  it('AP-08 falls back to this screen when the login has expired', () => {
    role = '4';
    api.control.and.returnValue(throwError(() => ({ status: 401 })));
    show({});
    key('ArrowRight');
    expect(heading()).toContain('organisers');
  });

  it('AP-09 has no admin links or controls except the full screen button', () => {
    show({});
    expect(el.querySelectorAll('a, input, form').length).toBe(0);
    expect(el.querySelectorAll('button').length).toBeLessThanOrEqual(1);
  });
});
