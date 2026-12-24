import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, Subscription, finalize } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import {
  PRESENTATION_CHANNEL, PresentationAction, PresentationApiService, PresentationFlag, PresentationResult, PresentationSettings, PresentationSlide, PresentationState,
} from '../../core/services/presentation.service';
import { UiService } from '../../core/services/ui.service';
import { ImageChange, ImagePickerComponent } from '../../shared/image-picker.component';
import { ModalComponent } from '../../shared/modal.component';

const SECTION: Record<PresentationSlide['type'], string> = {
  welcome: 'Welcome', organisers: 'Organisers', teams: 'Team owners', announcement: 'Announcement', live: 'Live auction',
};
const OPEN_KEY = 'npl-presentation-panel';

/**
 * Remote control for the auction presentation, on the admin Auction page. The server holds the state; this panel shows
 * it and sends commands. It polls (3 s) instead of opening another event stream: browsers allow only six connections
 * per server and the display windows need them. Changes made in this browser arrive at once through the channel.
 */
@Component({
  selector: 'app-presentation-controller',
  standalone: true,
  imports: [FormsModule, ImagePickerComponent, ModalComponent],
  template: `
    <section class="panel mb-4" aria-labelledby="pcTitle">
      <div class="panel-head flex-wrap">
        <div class="min-w-0"><h2 id="pcTitle">Presentation controller</h2>
          <span class="small text-muted-npl" role="status">
            @if (failed()) { <i class="bi bi-exclamation-triangle text-danger" aria-hidden="true"></i> Not connected, retrying }
            @else if (state()) { On screen: <strong>{{ label(current()) }}</strong> · slide {{ index() + 1 }} of {{ state()!.slides.length }}@if (state()!.autoPlay) { · auto play {{ state()!.paused ? 'paused' : 'on' }} } }
            @else { Loading… }
          </span></div>
        <div class="d-flex flex-wrap gap-2">
          <button type="button" class="btn btn-sm btn-accent btn-icon" (click)="open()"><i class="bi bi-easel" aria-hidden="true"></i> Open presentation</button>
          <button type="button" class="btn btn-sm btn-outline-primary btn-icon" (click)="control('prev')" [disabled]="busy() || index() <= 0"><i class="bi bi-chevron-left" aria-hidden="true"></i> Previous</button>
          <button type="button" class="btn btn-sm btn-primary btn-icon" (click)="control('next')" [disabled]="busy() || !state() || current()?.type === 'live'">Next <i class="bi bi-chevron-right" aria-hidden="true"></i></button>
          <button type="button" class="btn btn-sm btn-outline-secondary" (click)="expanded.set(!expanded()); remember()" [attr.aria-expanded]="expanded()" aria-controls="pcBody">{{ expanded() ? 'Hide options' : 'Options' }}</button>
        </div>
      </div>

      @if (expanded() && state(); as st) {
        @if (settings(); as cfg) {
          <div class="panel-body" id="pcBody">
            <div class="d-flex flex-wrap gap-2 mb-3" role="group" aria-label="Go to slide">
              @for (sl of st.slides; track sl.key) {
                <button type="button" class="btn btn-sm" [class.btn-primary]="sl.key === st.slide" [class.btn-outline-primary]="sl.key !== st.slide" [disabled]="busy()"
                        [attr.aria-current]="sl.key === st.slide ? 'true' : null" (click)="control('goto', sl.key)">{{ label(sl) }}</button>
              }
            </div>
            <div class="row g-4">
              <div class="col-md-6 col-xl-3">
                <h3 class="h6">Playback</h3>
                <div class="d-grid gap-2">
                  <button type="button" class="btn btn-sm btn-outline-primary" (click)="control('first')" [disabled]="busy()">Go to first slide</button>
                  <button type="button" class="btn btn-sm btn-success" (click)="control('live')" [disabled]="busy() || current()?.type === 'live'">Go to live auction</button>
                  <button type="button" class="btn btn-sm btn-outline-primary" (click)="control(st.paused ? 'resume' : 'pause')" [disabled]="busy()">{{ st.paused ? 'Resume presentation' : 'Pause presentation' }}</button>
                  <button type="button" class="btn btn-sm btn-outline-danger" (click)="reset()" [disabled]="busy()">Reset presentation</button>
                </div>
              </div>
              @for (g of groups; track g.title) {
                <div class="col-md-6 col-xl-3">
                  <h3 class="h6">{{ g.title }}</h3>
                  @for (f of g.flags; track f.key) {
                    <div class="form-check form-switch mb-2">
                      <input class="form-check-input" type="checkbox" role="switch" [id]="'pc-' + f.key" [checked]="cfg[f.key]" [disabled]="busy()" (change)="toggle(f.key)">
                      <label class="form-check-label" [for]="'pc-' + f.key">{{ f.label }}</label>
                    </div>
                  }
                </div>
              }
              <div class="col-md-6 col-xl-3">
                <h3 class="h6">Auto play and texts</h3>
                <div class="form-check form-switch mb-2">
                  <input class="form-check-input" type="checkbox" role="switch" id="pc-auto" [checked]="cfg.auto_play" [disabled]="busy()" (change)="toggle('auto_play')">
                  <label class="form-check-label" for="pc-auto">Auto play</label>
                </div>
                <label class="form-label small mb-1" for="pc-sec">Slide duration (seconds)</label>
                <input id="pc-sec" type="number" class="form-control form-control-sm mb-1" min="3" max="300" [ngModel]="cfg.slide_seconds" (change)="duration($event)">
                <p class="form-text">Auto play repeats the introduction until you go to the live auction.</p>
                <button type="button" class="btn btn-sm btn-outline-primary btn-icon" (click)="edit()"><i class="bi bi-pencil" aria-hidden="true"></i> Edit texts and background</button>
              </div>
            </div>
          </div>
        }
      }
    </section>

    @if (draft(); as d) {
      <app-modal title="Presentation texts" width="640px" (closed)="draft.set(null)">
        <form id="pcForm" class="row g-3" (ngSubmit)="saveTexts()">
          <div class="col-md-5"><label class="form-label" for="pt-title">Auction title</label><input id="pt-title" name="t" class="form-control" maxlength="80" required [(ngModel)]="d.auction_title"></div>
          <div class="col-md-7"><label class="form-label" for="pt-wel">Welcome message</label><input id="pt-wel" name="w" class="form-control" maxlength="250" required [(ngModel)]="d.welcome_message"></div>
          <div class="col-12"><label class="form-label" for="pt-head">Announcement heading</label><input id="pt-head" name="h" class="form-control" maxlength="100" required [(ngModel)]="d.announcement_heading"></div>
          <div class="col-12"><label class="form-label" for="pt-msg">Announcement message</label><textarea id="pt-msg" name="m" class="form-control" rows="3" maxlength="500" required [(ngModel)]="d.announcement_message"></textarea></div>
          <div class="col-12"><span class="form-label d-block">Announcement background</span>
            <app-image-picker label="Announcement background" shape="wide" [current]="background()" [(change)]="image" />
            <div class="form-text">A wide photo (1920 × 1080) works best. Without one the stadium design is used.</div></div>
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="draft.set(null)">Cancel</button>
          <button type="submit" form="pcForm" class="btn btn-primary ms-2" [disabled]="busy()">Save</button>
        </div>
      </app-modal>
    }
  `,
})
export class PresentationControllerComponent implements OnInit, OnDestroy {
  private readonly api = inject(PresentationApiService);
  private readonly img = inject(AdminApiService).img;
  private readonly ui = inject(UiService);

  protected readonly state = signal<PresentationState | null>(null);
  protected readonly settings = signal<PresentationSettings | null>(null);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  protected readonly expanded = signal(localStorage.getItem(OPEN_KEY) !== '0');
  protected readonly draft = signal<Pick<PresentationSettings, 'auction_title' | 'welcome_message' | 'announcement_heading' | 'announcement_message'> | null>(null);
  protected readonly image = signal<ImageChange>(null);

  protected readonly index = computed(() => { const s = this.state(); return s ? s.slides.findIndex((x) => x.key === s.slide) : 0; });
  protected readonly current = computed(() => this.state()?.slides[this.index()] ?? null);
  protected readonly background = computed(() => { const f = this.settings()?.background_image; return f ? this.img.presentation + f : null; });

  protected readonly groups: { title: string; flags: { key: PresentationFlag; label: string }[] }[] = [
    { title: 'Slides', flags: [
      { key: 'show_welcome', label: 'Show welcome slide' }, { key: 'show_organisers', label: 'Show organisers' },
      { key: 'show_teams', label: 'Show team owners' }, { key: 'show_announcement', label: 'Show auction announcement' },
    ] },
    { title: 'On the announcement', flags: [
      { key: 'announce_organisers', label: 'Show organiser names' }, { key: 'announce_teams', label: 'Show team names and logos' },
    ] },
  ];

  private timer: ReturnType<typeof setTimeout> | null = null;
  private channel: BroadcastChannel | null = null;
  private sub: Subscription | null = null;
  private readonly onVisible = () => { if (!document.hidden) this.refresh(); };

  ngOnInit(): void {
    this.refresh();
    document.addEventListener('visibilitychange', this.onVisible);
    try {
      this.channel = new BroadcastChannel(PRESENTATION_CHANNEL);
      this.channel.onmessage = () => this.refresh();
    } catch { /* not supported: the poll is enough */ }
  }
  ngOnDestroy(): void {
    document.removeEventListener('visibilitychange', this.onVisible);
    this.sub?.unsubscribe();
    if (this.timer) clearTimeout(this.timer);
    this.channel?.close();
  }

  label(s: PresentationSlide | null): string { return s ? SECTION[s.type] + (s.pages > 1 ? ` ${s.page}/${s.pages}` : '') : ''; }
  remember(): void { localStorage.setItem(OPEN_KEY, this.expanded() ? '1' : '0'); }

  /** New tab: drag it to the projector and press "Enter full screen" there. */
  open(): void {
    const url = new URL('auction/presentation', document.baseURI).href;
    const w = window.open(url, 'npl-presentation');
    if (!w) this.ui.toast('Allow pop-ups for this site, or open ' + url, 'info');
    else w.focus();
  }

  control(action: PresentationAction, slide?: string): void { this.run(this.api.control(action, slide)); }
  toggle(flag: PresentationFlag): void { this.run(this.api.save({ [flag]: !this.settings()![flag] })); }

  duration(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const n = Math.round(Number(el.value));
    if (n >= 3 && n <= 300) { this.run(this.api.save({ slide_seconds: n })); return; }
    el.value = String(this.settings()!.slide_seconds);
    this.ui.toast('Use 3 to 300 seconds', 'info');
  }

  async reset(): Promise<void> {
    if (await this.ui.confirm('Reset the presentation?', 'It goes back to the first slide, every section is shown again and auto play is switched off. Texts and the background are kept.', 'Reset')) this.control('reset');
  }

  edit(): void {
    const { auction_title, welcome_message, announcement_heading, announcement_message } = this.settings()!;
    this.image.set(null);
    this.draft.set({ auction_title, welcome_message, announcement_heading, announcement_message });
  }

  saveTexts(): void {
    const d = this.draft()!;
    if (Object.values(d).some((v) => !v.trim())) { this.ui.toast('Fill in every text', 'info'); return; }
    const img = this.image();
    this.run(this.api.save({ ...d, ...(img === 'removed' ? { remove_background: true } : img ? { background_image: img.data } : {}) }),
      () => { this.draft.set(null); this.ui.toast('Presentation updated'); });
  }

  /** Reads the state now, and again 3 s after each answer while the page is visible. */
  private refresh(): void {
    this.sub?.unsubscribe();
    if (this.timer) clearTimeout(this.timer);
    const again = () => { this.timer = setTimeout(() => { if (!document.hidden) this.refresh(); }, 3000); };
    this.sub = this.api.get().subscribe({
      next: (r) => { if (!this.busy()) this.apply(r); again(); },
      error: () => { this.failed.set(true); again(); },
    });
  }

  private apply(r: PresentationResult): void {
    this.failed.set(false);
    if ((this.state()?.version ?? -1) > r.data.version) return; // an answer that was overtaken
    this.state.set(r.data);
    this.settings.set(r.settings);
  }

  private run(call: Observable<PresentationResult>, done?: () => void): void {
    this.busy.set(true);
    call.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (r) => { this.apply(r); done?.(); },
      error: (e) => { this.settings.update((s) => s && { ...s }); this.ui.error('Presentation not updated', this.ui.apiMessage(e)); },
    });
  }
}
