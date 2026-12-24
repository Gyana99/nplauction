import { Component, ElementRef, OnDestroy, OnInit, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { environment } from 'src/environments/environment';
import { BrandingService } from '../../core/services/branding.service';
import { AuctionLiveFeed, AuctionLivePlayer } from './auction-live';

interface Confetti { x: number; delay: number; dur: number; rot: number; color: string; w: number }

/**
 * Audience screen for the auction (projector / TV / LED wall). Read-only: it only shows the public state
 * from /public/auction/* and has no bidding controls. Used on /auction/display (own window) and inside the
 * admin Auction page as the "Full screen view" (embedded).
 */
@Component({
  selector: 'app-auction-display',
  standalone: true,
  imports: [DecimalPipe],
  providers: [AuctionLiveFeed],
  templateUrl: './auction-display.component.html',
  // Styles: src/styles/_auction-display.scss (global; larger than the per-component budget).
  host: {
    '[class.embedded]': 'embedded()',
    '[class.idle-cursor]': '!controlsShown()',
    '(document:mousemove)': 'wake()',
    '(document:touchstart)': 'wake()',
    '(document:keydown)': 'onKey($event)',
    '(document:fullscreenchange)': 'onFsChange()',
  },
})
export class AuctionDisplayComponent implements OnInit, OnDestroy {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly feed = inject(AuctionLiveFeed);
  protected readonly branding = inject(BrandingService);
  private readonly img = {
    player: `${environment.apiUrl}storage/uploads/playerimage/`,
    logo: `${environment.apiUrl}storage/uploads/logo/`,
  };

  /** Inside the admin page: full screen on this element, and leaving full screen closes the view. */
  readonly embedded = input(false);
  readonly closed = output<void>();
  /** Shown as the last slide of the auction presentation, which has its own buttons and keys. */
  readonly hosted = input(false);

  protected readonly s = this.feed.state;
  protected readonly phase = computed(() => this.s()?.phase ?? 'idle');
  protected readonly player = computed(() => this.s()?.player ?? null);
  protected readonly team = computed(() => this.s()?.team ?? null);
  protected readonly title = computed(() => this.s()?.tournament.name || this.branding.name());
  protected readonly season = computed(() => this.s()?.tournament.season ?? null);

  protected readonly fullscreen = signal(false);
  protected readonly fsSupported = typeof document !== 'undefined' && !!document.fullscreenEnabled;
  protected readonly controlsShown = signal(true);
  private hideTimer: ReturnType<typeof setTimeout> | null = null;

  /** While a bid change animates: the counting value (otherwise the screen shows the real bid). */
  protected readonly tweenBid = signal<number | null>(null);
  /** Restarts the highlight animation on every bid change. */
  protected readonly bumpKey = signal(0);
  private tween = 0;
  private lastTarget = 0;
  private settle: ReturnType<typeof setTimeout> | null = null;
  private lastBidPlayer: number | null = null;

  /** Broken image links fall back to the silhouette / initials. */
  protected readonly failed = signal<Record<string, boolean>>({});

  protected readonly confetti: Confetti[] = Array.from({ length: 70 }, (_, i) => ({
    x: (i * 37) % 100,
    delay: (i % 10) * 0.12 + Math.floor(i / 35) * 0.9,
    dur: 2.6 + ((i * 13) % 10) / 6,
    rot: (i * 47) % 360,
    color: ['#f47a20', '#ffc83d', '#1e9e5a', '#ffffff', '#3d8bff'][i % 5],
    w: 0.5 + (i % 3) * 0.25,
  }));

  constructor() {
    effect(() => {
      const st = this.s();
      const target = st?.bid ?? 0;
      const pid = st?.player?.id ?? null;
      untracked(() => this.animateBid(target, pid === this.lastBidPlayer && st?.phase === 'bidding'));
      this.lastBidPlayer = pid;
    });
  }

  ngOnInit(): void {
    this.feed.start();
    this.wake();
    this.onFsChange();
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.tween);
    if (this.settle) clearTimeout(this.settle);
    if (this.hideTimer) clearTimeout(this.hideTimer);
  }

  photoUrl(p: AuctionLivePlayer | null): string | null {
    return p?.photo && !this.failed()['p' + p.photo] ? this.img.player + p.photo : null;
  }

  logoUrl(logo: string | null | undefined): string | null {
    return logo && !this.failed()['l' + logo] ? this.img.logo + logo : null;
  }

  markFailed(key: string): void { this.failed.update((f) => ({ ...f, [key]: true })); }

  initials(name: string | null | undefined): string {
    return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
  }

  /** "Batsman · Age 24 · Category A" style chips; only values that exist. */
  protected readonly chips = computed(() => {
    const p = this.player();
    if (!p) return [];
    return [p.role, p.age !== null ? `Age ${p.age}` : null, p.category && !p.auctionCategory ? `Category ${p.category}` : null, p.battingStyle, p.bowlingStyle]
      .filter((c): c is string => !!c);
  });

  // ---------- Full screen ----------

  toggleFullscreen(): void {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
      return;
    }
    const el = this.embedded() ? this.host.nativeElement : document.documentElement;
    el.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => undefined);
  }

  /** Called by the admin page in the same click that opened the view (browsers need a user action). */
  enterFullscreen(): Promise<void> {
    return this.host.nativeElement.requestFullscreen?.({ navigationUI: 'hide' }) ?? Promise.resolve();
  }

  onFsChange(): void {
    const was = this.fullscreen();
    this.fullscreen.set(!!document.fullscreenElement);
    // Esc in the embedded view leaves full screen and returns to the admin page.
    if (this.embedded() && was && !document.fullscreenElement) this.closed.emit();
  }

  close(): void {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else this.closed.emit();
  }

  onKey(e: KeyboardEvent): void {
    if (this.hosted()) return;
    const t = e.target as HTMLElement | null;
    if (t && /input|textarea|select/i.test(t.tagName)) return;
    if (e.key === 'f' || e.key === 'F') { e.preventDefault(); this.toggleFullscreen(); }
    if (e.key === 'Escape' && this.embedded() && !document.fullscreenElement) this.closed.emit();
    this.wake();
  }

  /** Controls and cursor show on mouse / touch and hide after 3 s so the screen stays clean. */
  wake(): void {
    this.controlsShown.set(true);
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.controlsShown.set(false), 3000);
  }

  // ---------- Bid animation ----------

  private animateBid(target: number, animate: boolean): void {
    cancelAnimationFrame(this.tween);
    if (this.settle) clearTimeout(this.settle);
    const from = this.tweenBid() ?? this.lastTarget;
    this.lastTarget = target;
    // Hidden / minimised windows get no animation frames: show the amount straight away.
    if (!animate || from === target || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.tweenBid.set(null);
      if (animate && from !== target) this.bumpKey.update((k) => k + 1);
      return;
    }
    this.bumpKey.update((k) => k + 1);
    const start = performance.now();
    const ms = 650;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      this.tweenBid.set(k < 1 ? Math.round(from + (target - from) * eased) : null);
      if (k < 1) this.tween = requestAnimationFrame(step);
    };
    this.tween = requestAnimationFrame(step);
    // Whatever the browser does with animation frames, the screen ends on the real amount.
    this.settle = setTimeout(() => { cancelAnimationFrame(this.tween); this.tweenBid.set(null); }, ms + 150);
  }
}
