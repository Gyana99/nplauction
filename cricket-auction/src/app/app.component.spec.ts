import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AppComponent } from './app.component';

describe('AppComponent', () => {
  beforeEach(() => localStorage.removeItem('npl-branding'));
  afterEach(() => localStorage.removeItem('npl-branding'));
  beforeEach(() => TestBed.configureTestingModule({
    imports: [AppComponent],
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
  }));

  it('should create the app shell with header and footer', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-site-header')).toBeTruthy();
    expect(el.querySelector('app-site-footer')).toBeTruthy();
  });

  it('shows the built-in branding first and the saved branding as soon as it is loaded', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const brand = () => el.querySelector('.navbar-brand strong')!.textContent;
    const logo = () => el.querySelector<HTMLImageElement>('.navbar-brand img')!.getAttribute('src');
    expect(brand()).toBe('NPL 6');
    expect(logo()).toBe('assets/img/npl-logo-sm.png');

    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('public/branding'))
      .flush({ status: true, data: { name: 'Premier Cup', tagline: 'Play hard', logo: 'a.svg', favicon: null } });
    fixture.detectChanges();

    expect(brand()).toBe('Premier Cup');
    expect(logo()).toContain('storage/uploads/branding/a.svg');
    expect(el.querySelector('.footer-brand')!.textContent).toBe('Premier Cup');
    expect(el.textContent).not.toContain('NPL');
    expect(document.querySelector('link[rel="icon"]')!.getAttribute('href')).toContain('a.svg');
  });

  it('hides the registration button when registration closes', () => {
    jasmine.clock().install();
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    const button = () => (fixture.nativeElement as HTMLElement).querySelector('app-site-header a[href="/register"]');
    const answer = (data: object) => {
      TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('public/settings')).flush({ status: true, data });
      fixture.detectChanges();
    };
    answer({ registration_open: true, registration_closes_at: '2026-12-25T00:00:00+05:30', registration_closes_in: 60 });
    expect(button()).not.toBeNull();
    jasmine.clock().tick(61000); // asks the server again at the closing time
    answer({ registration_open: false, registration_closes_at: '2026-12-25T00:00:00+05:30', registration_closes_in: 0 });
    expect(button()).toBeNull();
    jasmine.clock().uninstall();
  });

  it('keeps the built-in branding when the request fails', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('public/branding')).flush('', { status: 500, statusText: 'x' });
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.navbar-brand strong')!.textContent).toBe('NPL 6');
  });
});
