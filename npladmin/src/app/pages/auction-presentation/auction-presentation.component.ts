import { Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { environment } from 'src/environments/environment';
import { BrandingService } from '../../core/services/branding.service';
import { PresentationAction, PresentationApiService, PresentationFeed, PresentationTeam } from '../../core/services/presentation.service';
import { AuthService, CAN } from '../../services/auth.service';
import { AuctionDisplayComponent } from '../auction-display/auction-display.component';

/** Accents for teams without their own colour (brand palette). */
const ACCENTS = ['#f47a20', '#1e9e5a', '#d9a93a', '#2a7de1', '#d93a3a', '#7c4dff'];

/**
 * Full-screen auction presentation for projector / LED / TV: welcome, organisers, team owners, announcement, live auction.
 * It follows the server state (see PresentationFeed) and has no admin controls. The keyboard works in two ways: when an
 * organiser / auction manager is signed in to this browser it moves the presentation for every screen; on any other
 * computer it only moves this screen, until the next change from the controller.
 */
@Component({
  selector: 'app-auction-presentation',
  standalone: true,
  imports: [AuctionDisplayComponent],
  providers: [PresentationFeed],
  templateUrl: './auction-presentation.component.html',
  // Styles: src/styles/_auction-presentation.scss (global; larger than the per-component budget).
  host: {
    '[class.idle-cursor]': '!controlsShown()',
    '(document:mousemove)': 'wake()',
    '(document:touchstart)': 'wake()',
    '(document:keydown)': 'onKey($event)',
    '(document:fullscreenchange)': 'onFsChange()',
  },
})
export class AuctionPresentationComponent implements OnInit, OnDestroy {
  protected readonly feed = inject(PresentationFeed);
  protected readonly branding = inject(BrandingService);
  private readonly api = inject(PresentationApiService);
  private readonly auth = inject(AuthService);
  private readonly files = `${environment.apiUrl}storage/uploads/`;

  protected readonly s = this.feed.state;
  /** Slide chosen with the keyboard on a screen without a login. */
  private readonly localKey = signal<string | null>(null);

  protected readonly slide = computed(() => {
    const st = this.s();
    if (!st) return null;
    return st.slides.find((x) => x.key === this.localKey()) ?? st.slides.find((x) => x.key === st.slide) ?? st.slides[0];
  });
  protected readonly organisers = computed(() => (this.s()?.organisers ?? []).filter((o) => this.slide()?.ids.includes(o.id)));
  protected readonly teams = computed(() => (this.s()?.teams ?? []).map((t, i) => ({ ...t, accent: t.color ?? ACCENTS[i % ACCENTS.length] })));
  protected readonly slideTeams = computed(() => this.teams().filter((t) => this.slide()?.ids.includes(t.id)));
  protected readonly intro = computed(() => (this.s()?.slides ?? []).filter((x) => x.type !== 'live'));
  /** Columns of the organiser grid: one row up to 4 people, then two rows. */
  protected readonly cols = computed(() => { const n = this.organisers().length; return n <= 4 ? n : Math.ceil(n / 2); });
  /** "NPL 2026", or "Season 2026" when the tournament has no name of its own. */
  protected readonly season = computed(() => {
    const x = this.s()?.season;
    return x?.name && x.name !== this.branding.brand() ? x.name : x?.year ? `Season ${x.year}` : '';
  });

  protected readonly fullscreen = signal(false);
  protected readonly fsSupported = typeof document !== 'undefined' && !!document.fullscreenEnabled;
  protected readonly controlsShown = signal(true);
  private hideTimer: ReturnType<typeof setTimeout> | null = null;
  /** Broken image links fall back to the default picture / initials. */
  protected readonly failed = signal<Record<string, boolean>>({});

  constructor() {
    effect(() => {
      const st = this.s();
      if (!st) return;
      untracked(() => { this.localKey.set(null); this.failed.set({}); this.branding.set(st.branding); });
    });
  }

  ngOnInit(): void { this.feed.start(); this.onFsChange(); this.wake(6000); }
  ngOnDestroy(): void { if (this.hideTimer) clearTimeout(this.hideTimer); }

  file(folder: 'organiser' | 'owner' | 'logo' | 'presentation', name: string | null): string | null {
    return name && !this.failed()[name] ? `${this.files}${folder}/${name}` : null;
  }
  markFailed(name: string | null): void { if (name) this.failed.update((f) => ({ ...f, [name]: true })); }
  short(t: PresentationTeam): string { return (t.short || t.name.slice(0, 3)).toUpperCase(); }

  /** Font size in em that keeps a text of this length within its lines. */
  fit(text: string, max: number, chars: number, min: number): number {
    return Math.max(min, Math.min(max, (max * chars) / Math.max(1, text.length)));
  }

  toggleFullscreen(): void {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
  }
  onFsChange(): void { this.fullscreen.set(!!document.fullscreenElement); }

  /** Buttons and cursor show on mouse / touch and then hide, so the screen stays clean. */
  wake(ms = 3000): void {
    this.controlsShown.set(true);
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.controlsShown.set(false), ms);
  }

  /** Arrows (and Page Up / Down from a clicker), Space, F. The browser itself leaves full screen on Escape. */
  onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    switch (e.key) {
      case 'ArrowRight': case 'PageDown': this.go('next'); break;
      case 'ArrowLeft': case 'PageUp': this.go('prev'); break;
      case ' ': this.go(this.s()?.paused ? 'resume' : 'pause'); break;
      case 'f': case 'F': this.toggleFullscreen(); break;
      default: return;
    }
    e.preventDefault();
  }

  private go(action: PresentationAction): void {
    const st = this.s();
    if (!st) return;
    if (this.auth.isLoggedIn() && this.auth.can(CAN.auction)) {
      this.api.control(action, undefined, true).subscribe({ next: (r) => this.feed.apply(r.data), error: () => this.goLocal(action) });
    } else this.goLocal(action);
  }

  private goLocal(action: PresentationAction): void {
    const slides = this.s()!.slides;
    const at = slides.findIndex((x) => x.key === this.slide()!.key);
    const to = action === 'next' ? at + 1 : action === 'prev' ? at - 1 : at;
    if (slides[to]) this.localKey.set(slides[to].key);
  }
}
