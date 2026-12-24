import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Meta, Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { environment } from '../../../environments/environment';
import { SITE } from '../config/site-content';

/** GET /public/branding. null = not customised. */
export interface Branding { name: string | null; tagline: string | null; logo: string | null; favicon: string | null }

const EMPTY: Branding = { name: null, tagline: null, logo: null, favicon: null };
const CACHE = 'npl-branding';

// Same service as npladmin/src/app/core/services/branding.service.ts (the two apps share no code); keep them in step.
/**
 * Brand name, logo and favicon from the database, with the built-in branding as fallback.
 * The last known branding is remembered, so a page never flashes the old name while it loads.
 */
@Injectable({ providedIn: 'root' })
export class BrandingService {
  private readonly http = inject(HttpClient);
  private readonly files = `${environment.apiUrl}storage/uploads/branding/`;
  private lastLoad = 0;

  readonly data = signal<Branding>(this.cached());

  /** The site content with the saved name and tagline in place of the built-in ones. */
  readonly site = computed(() => {
    const { name, tagline } = this.data();
    return {
      ...SITE,
      ...(name ? { brand: name, name, shortName: name, intro: SITE.intro.replace(SITE.shortName, name) } : {}),
      ...(tagline ? { tagline } : {}),
    };
  });
  /** Line under the brand in the header: the tagline, else the built-in league name while the brand is not customised. */
  readonly subtitle = computed(() => this.data().tagline || (this.data().name ? '' : SITE.name));
  readonly logo = computed(() => this.url(this.data().logo) ?? 'assets/img/npl-logo.png');
  readonly logoSmall = computed(() => this.url(this.data().logo) ?? 'assets/img/npl-logo-sm.png');
  readonly favicon = computed(() => this.url(this.data().favicon) ?? this.logoSmall());

  constructor() {
    effect(() => {
      const href = this.favicon();
      const old = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (old?.getAttribute('href') === href) return;
      const link = document.createElement('link'); // browsers ignore a changed href on the existing element
      link.rel = 'icon';
      link.href = href;
      old?.remove();
      document.head.appendChild(link);
    });
  }

  url(file: string | null): string | null { return file ? this.files + file : null; }

  /** Loads now and again whenever the visitor comes back to the tab, so changes appear without a reload. */
  start(): void {
    this.load();
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - this.lastLoad > 15000) this.load(); });
  }

  /** Applies branding that is already known (just loaded). */
  set(b: Branding | null | undefined): void {
    const next = { ...EMPTY, ...b };
    if (JSON.stringify(next) === JSON.stringify(this.data())) return;
    this.data.set(next);
    try { localStorage.setItem(CACHE, JSON.stringify(next)); } catch { /* storage unavailable */ }
  }

  private load(): void {
    this.lastLoad = Date.now();
    this.http.get<{ data: Branding }>(`${environment.apiUrl}public/branding`).subscribe({ next: (r) => this.set(r.data), error: () => undefined });
  }

  private cached(): Branding {
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(CACHE) ?? '{}') }; } catch { return EMPTY; }
  }
}

/** "Teams | <brand>" for the open page (the home page has no title of its own); follows brand changes. */
@Injectable({ providedIn: 'root' })
export class BrandTitleStrategy extends TitleStrategy {
  private readonly branding = inject(BrandingService);
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly page = signal<string | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const page = this.page();
      const { brand, name, tagline } = this.branding.site();
      this.title.setTitle(page ? `${page} | ${brand}` : `${brand} – ${brand === name ? tagline : name}`);
      this.meta.updateTag({ name: 'description', content: `${name} – player registration, teams, auction, fixtures and results.` });
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void { this.page.set(this.buildTitle(snapshot)); }
}
