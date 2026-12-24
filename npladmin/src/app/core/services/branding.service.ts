import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from 'src/environments/environment';
import { BRAND_DEFAULTS } from '../config/brand-defaults';
import { ApiResult } from '../models/models';

/** GET /public/branding. null = not customised. */
export interface Branding { name: string | null; tagline: string | null; logo: string | null; favicon: string | null }
export interface BrandingUpdate { name: string; tagline: string; logo?: string; favicon?: string; remove_logo?: boolean; remove_favicon?: boolean }

const EMPTY: Branding = { name: null, tagline: null, logo: null, favicon: null };
const CACHE = 'npl-branding';

// Same service as cricket-auction/src/app/core/services/branding.service.ts (the two apps share no code); keep them in step.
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

  /** Short brand for headers and titles. */
  readonly brand = computed(() => this.data().name || BRAND_DEFAULTS.brand);
  /** Full tournament name. */
  readonly name = computed(() => this.data().name || BRAND_DEFAULTS.name);
  /** Line under the brand: the tagline, else the built-in league name while the brand is not customised. */
  readonly subtitle = computed(() => this.data().tagline || (this.data().name ? '' : `${BRAND_DEFAULTS.name} · ${BRAND_DEFAULTS.season}`));
  readonly logo = computed(() => this.url(this.data().logo) ?? BRAND_DEFAULTS.logo);
  readonly logoSmall = computed(() => this.url(this.data().logo) ?? BRAND_DEFAULTS.logoSmall);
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

  /** Applies branding that is already known (saved here, or received with the presentation). */
  set(b: Branding | null | undefined): void {
    const next = { ...EMPTY, ...b };
    if (JSON.stringify(next) === JSON.stringify(this.data())) return;
    this.data.set(next);
    try { localStorage.setItem(CACHE, JSON.stringify(next)); } catch { /* storage unavailable */ }
  }

  save(body: BrandingUpdate): Observable<ApiResult<Branding>> {
    return this.http.post<ApiResult<Branding>>(`${environment.apiUrl}branding`, body).pipe(tap((r) => this.set(r.data)));
  }

  private load(): void {
    this.lastLoad = Date.now();
    this.http.get<ApiResult<Branding>>(`${environment.apiUrl}public/branding`).subscribe({ next: (r) => this.set(r.data), error: () => undefined });
  }

  private cached(): Branding {
    try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(CACHE) ?? '{}') }; } catch { return EMPTY; }
  }
}

/** "Teams | <brand> Admin" for the open page; follows brand changes. */
@Injectable({ providedIn: 'root' })
export class BrandTitleStrategy extends TitleStrategy {
  private readonly branding = inject(BrandingService);
  private readonly title = inject(Title);
  private readonly page = signal<string | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const page = this.page();
      const site = `${this.branding.brand()} Admin`;
      this.title.setTitle(page ? `${page} | ${site}` : site);
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void { this.page.set(this.buildTitle(snapshot)); }
}
