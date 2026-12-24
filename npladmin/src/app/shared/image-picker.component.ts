import { Component, computed, inject, input, model } from '@angular/core';
import { UiService } from '../core/services/ui.service';

/** What the user did with an image: nothing (null), picked a new file (data URL), or removed it. */
export type ImageChange = { data: string } | 'removed' | null;

const MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon' };

/** Image field: preview (never stretched), choose / replace, remove and undo. The server validates the file again. */
@Component({
  selector: 'app-image-picker',
  standalone: true,
  template: `
    <div class="d-flex align-items-center gap-3">
      <div class="preview" [class]="shape()">
        @if (preview(); as src) { <img [src]="src" [alt]="label() + ' preview'"> }
        @else if (placeholder()) { <img [src]="placeholder()" alt="" class="default"> }
        @else { <i class="bi" [class.bi-person-fill]="shape() === 'round'" [class.bi-image]="shape() !== 'round'" aria-hidden="true"></i> }
      </div>
      <div class="min-w-0">
        <div class="d-flex flex-wrap gap-2">
          <label class="btn btn-sm btn-outline-primary mb-0">{{ preview() ? 'Replace' : 'Upload' }}
            <input type="file" class="visually-hidden" [accept]="accept()" [attr.aria-label]="label()" (change)="pick($event)">
          </label>
          @if (change() !== null) { <button type="button" class="btn btn-sm btn-outline-secondary" (click)="change.set(null)">Undo</button> }
          @else if (current() && removable()) { <button type="button" class="btn btn-sm btn-outline-danger" (click)="change.set('removed')">Remove</button> }
        </div>
        <div class="form-text mb-0">{{ hint() }}</div>
      </div>
    </div>
  `,
  styles: [`
    .preview { flex: none; width: 88px; height: 88px; display: grid; place-items: center; overflow: hidden; border-radius: .75rem;
      border: 1px solid var(--bs-border-color); color: var(--npl-muted); font-size: 2rem;
      background: repeating-conic-gradient(rgba(127, 140, 160, .16) 0 25%, transparent 0 50%) 0 0 / 16px 16px; }
    .preview img { width: 100%; height: 100%; object-fit: contain; }
    .preview.wide { width: 156px; } .preview.wide img { object-fit: cover; }
    .preview.round { border-radius: 50%; background: var(--npl-surface); } .preview.round img { object-fit: cover; }
    .preview .default { opacity: .45; }
  `],
})
export class ImagePickerComponent {
  private readonly ui = inject(UiService);
  readonly label = input.required<string>();
  /** URL of the saved image, if any. */
  readonly current = input<string | null>(null);
  /** Shown faded when there is no image (what visitors see instead). */
  readonly placeholder = input<string | null>(null);
  readonly shape = input<'square' | 'wide' | 'round'>('square');
  readonly types = input<string[]>(['jpg', 'png', 'webp']);
  readonly maxMb = input(5);
  readonly removable = input(true);
  readonly change = model<ImageChange>(null);

  protected readonly accept = computed(() => this.types().map((t) => (t === 'jpg' ? '.jpg,.jpeg' : '.' + t)).join(','));
  protected readonly hint = computed(() => `${this.types().map((t) => t.toUpperCase()).join(', ')}, up to ${this.maxMb()} MB`);
  protected readonly preview = computed(() => {
    const c = this.change();
    return c === 'removed' ? null : c ? c.data : this.current();
  });

  protected pick(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const f = el.files?.[0];
    if (!f) return;
    // Windows reports .ico as image/vnd.microsoft.icon, so check the extension too.
    const ok = this.types().some((t) => f.type === MIME[t] || (t === 'ico' && /\.ico$/i.test(f.name)));
    if (!ok || f.size > this.maxMb() * 1024 * 1024) this.ui.error('Invalid image', `Use ${this.hint()}.`);
    else {
      const r = new FileReader();
      r.onload = () => this.change.set({ data: String(r.result) });
      r.readAsDataURL(f);
    }
    el.value = ''; // the same file can be picked again
  }
}
