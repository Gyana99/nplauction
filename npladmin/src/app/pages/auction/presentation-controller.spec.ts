import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { PresentationApiService } from '../../core/services/presentation.service';
import { UiService } from '../../core/services/ui.service';
import { PresentationControllerComponent } from './presentation-controller.component';

const slides = ['welcome', 'teams-1', 'live'].map((key) => ({ key, type: key.split('-')[0], page: 1, pages: 1, ids: [] }));
const reply = (version: number, slide = 'welcome', settings = {}, st = {}) => ({
  status: true, data: { version, slide, slides, paused: false, autoPlay: false, slideSeconds: 10, ...st },
  settings: {
    show_welcome: true, show_organisers: true, show_teams: true, show_announcement: true, announce_organisers: true, announce_teams: true, auto_play: false,
    slide_seconds: 10, auction_title: 'A', welcome_message: 'B', announcement_heading: 'C', announcement_message: 'D', background_image: null, ...settings,
  },
});

// whenStable() never resolves here: the component polls with an interval.
const settle = () => new Promise((r) => setTimeout(r, 20));

describe('Presentation controller', () => {
  let f: ComponentFixture<PresentationControllerComponent>;
  let el: HTMLElement;
  let api: { get: jasmine.Spy; control: jasmine.Spy; save: jasmine.Spy };
  let ui: jasmine.SpyObj<UiService>;
  const button = (text: string) => Array.from(el.querySelectorAll('button')).find((b) => b.textContent!.trim().includes(text))!;
  const click = (text: string) => { button(text).click(); f.detectChanges(); };

  beforeEach(() => {
    localStorage.removeItem('npl-presentation-panel');
    api = {
      get: jasmine.createSpy('get').and.returnValue(of(reply(1))),
      control: jasmine.createSpy('control').and.returnValue(of(reply(2, 'teams-1'))),
      save: jasmine.createSpy('save').and.returnValue(of(reply(2))),
    };
    ui = jasmine.createSpyObj('UiService', ['toast', 'error', 'confirm', 'apiMessage']);
    TestBed.configureTestingModule({
      imports: [PresentationControllerComponent],
      providers: [{ provide: PresentationApiService, useValue: api }, { provide: UiService, useValue: ui }, { provide: AdminApiService, useValue: { img: { presentation: '/p/' } } }],
    });
    f = TestBed.createComponent(PresentationControllerComponent);
    f.detectChanges();
    el = f.nativeElement;
  });

  it('PC-01 shows the current slide and moves with Next', () => {
    expect(el.querySelector('[role=status]')!.textContent).toContain('Welcome');
    expect(button('Previous').disabled).toBeTrue();
    click('Next');
    expect(api.control).toHaveBeenCalledWith('next', undefined);
    expect(el.querySelector('[role=status]')!.textContent).toContain('Team owners');
  });

  it('PC-02 sends first, live, pause and a chosen slide', () => {
    click('Go to first slide'); click('Go to live auction'); click('Pause presentation');
    el.querySelectorAll<HTMLButtonElement>('[aria-label="Go to slide"] button')[1].click();
    expect(api.control.calls.allArgs().map((a) => a[0])).toEqual(['first', 'live', 'pause', 'goto']);
    expect(api.control.calls.mostRecent().args[1]).toBe('teams-1');
  });

  it('PC-03 every switch sends only its own change', () => {
    for (const k of ['show_welcome', 'show_organisers', 'show_teams', 'show_announcement', 'announce_organisers', 'announce_teams']) {
      el.querySelector<HTMLInputElement>('#pc-' + k)!.click();
      expect(api.save).toHaveBeenCalledWith({ [k]: false });
    }
    el.querySelector<HTMLInputElement>('#pc-auto')!.click();
    expect(api.save).toHaveBeenCalledWith({ auto_play: true });
  });

  it('PC-04 checks the slide duration before sending it', () => {
    const input = el.querySelector<HTMLInputElement>('#pc-sec')!;
    const set = (v: string) => { input.value = v; input.dispatchEvent(new Event('change')); };
    set('1');
    expect(api.save).not.toHaveBeenCalled();
    set('20');
    expect(api.save).toHaveBeenCalledWith({ slide_seconds: 20 });
  });

  it('PC-05 resets only after confirmation', async () => {
    ui.confirm.and.resolveTo(false);
    click('Reset presentation'); await settle();
    expect(api.control).not.toHaveBeenCalled();
    ui.confirm.and.resolveTo(true);
    click('Reset presentation'); await settle();
    expect(api.control).toHaveBeenCalledWith('reset', undefined);
  });

  it('PC-06 saves the announcement texts', async () => {
    click('Edit texts'); await settle(); f.detectChanges();
    const h = document.querySelector<HTMLInputElement>('#pt-head')!;
    h.value = 'Big day'; h.dispatchEvent(new Event('input')); f.detectChanges();
    document.querySelector<HTMLButtonElement>('button[form=pcForm]')!.click();
    expect(api.save).toHaveBeenCalledWith(jasmine.objectContaining({ announcement_heading: 'Big day', auction_title: 'A' }));
  });

  it('PC-07 opens the presentation in a new tab', () => {
    const open = spyOn(window, 'open').and.returnValue({ focus: () => undefined } as Window);
    click('Open presentation');
    expect(open.calls.mostRecent().args[0]).toMatch(/\/auction\/presentation$/);
  });

  it('PC-08 follows changes made elsewhere and recovers from a lost connection', fakeAsync(() => {
    const g = TestBed.createComponent(PresentationControllerComponent);
    g.detectChanges();
    const status = () => { g.detectChanges(); return g.nativeElement.querySelector('[role=status]').textContent; };
    api.get.and.returnValue(throwError(() => ({ status: 0 })));
    tick(3000);
    expect(status()).toContain('Not connected');
    api.get.and.returnValue(of(reply(5, 'live')));
    tick(3000);
    expect(status()).toContain('Live auction');
    g.destroy();
    discardPeriodicTasks();
  }));
});
