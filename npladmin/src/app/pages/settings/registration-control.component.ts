import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { Settings } from '../../core/models/models';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';

/** Organiser: stop or start player registration with one click. Applies immediately, unlike the settings form below it. */
@Component({
  selector: 'app-registration-control',
  standalone: true,
  template: `
    <section class="panel" aria-labelledby="regControlTitle">
      <div class="panel-head"><h2 id="regControlTitle">Player registration</h2>
        @if (settings()) { <span class="badge" [class]="open() ? 'text-bg-success' : 'text-bg-danger'" role="status">{{ open() ? 'OPEN' : 'STOPPED' }}</span> }</div>
      <div class="panel-body d-flex flex-wrap align-items-center justify-content-between gap-3">
        <p class="mb-0">
          @if (!settings()) { Loading… }
          @else if (open()) { Players can register on the website.@if (closesText()) { Closes automatically on {{ closesText() }} (Indian time). } }
          @else if (expired()) { Registration closed automatically on {{ closesText() }} (Indian time). }
          @else { New registrations are not accepted. Registered players can still log in. }
        </p>
        @if (settings()) {
          <button type="button" class="btn btn-icon" [class]="open() ? 'btn-danger' : 'btn-success'" (click)="toggle()" [disabled]="busy()">
            @if (busy()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> }
            @else { <i class="bi" [class]="open() ? 'bi-stop-circle' : 'bi-play-circle'" aria-hidden="true"></i> }
            {{ open() ? 'Stop registration' : 'Start registration' }}
          </button>
        }
      </div>
    </section>
  `,
})
export class RegistrationControlComponent {
  private readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);

  /** The saved settings (not unsaved form edits); null until loaded. */
  readonly settings = input.required<Settings | null>();
  readonly changed = output<Settings>();
  protected readonly busy = signal(false);
  private readonly now = signal(Date.now());

  /** The closing time is stored as Indian time, 'Y-m-dTH:i'. */
  private readonly closesAt = computed(() => {
    const at = this.settings()?.['registration_closes_at'];
    return at ? Date.parse(`${at}:00+05:30`) : null;
  });
  protected readonly expired = computed(() => { const at = this.closesAt(); return at !== null && at <= this.now(); });
  protected readonly open = computed(() => Number(this.settings()?.['registration_open']) === 1 && !this.expired());
  protected readonly closesText = computed(() => {
    const at = this.closesAt();
    return at === null ? '' : new Date(at).toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
  });

  constructor() {
    // Notice the closing time passing while the page stays open.
    const timer = setInterval(() => this.now.set(Date.now()), 10000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  async toggle(): Promise<void> {
    const start = !this.open();
    // A closing time in the past would keep registration closed, so starting has to clear it.
    const clear = start && this.expired();
    const ok = start
      ? await this.ui.confirm('Start registration?', clear ? 'Players can register again. The closing time that has passed will be cleared.' : 'Players can register on the website again.', 'Start registration')
      : await this.ui.confirm('Stop registration?', 'New players cannot register until you start it again.', 'Stop registration', true);
    if (!ok || this.busy()) return;
    this.busy.set(true);
    this.api.updateSettings({ registration_open: start ? 1 : 0, ...(clear ? { registration_closes_at: '' } : {}) })
      .pipe(finalize(() => this.busy.set(false))).subscribe({
        next: (r) => { this.changed.emit(r.data ?? {}); this.ui.toast(start ? 'Registration started' : 'Registration stopped'); },
        error: (e) => this.ui.error(start ? 'Could not start registration' : 'Could not stop registration', this.ui.apiMessage(e)),
      });
  }
}
