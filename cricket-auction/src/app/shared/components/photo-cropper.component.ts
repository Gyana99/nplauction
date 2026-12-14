import {
  AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, HostListener, OnDestroy, input, output, signal, viewChild,
} from '@angular/core';

/**
 * Square (1:1) photo cropper in a modal. No third-party library: the image is drawn on a canvas and
 * the player can drag (mouse, touch or arrow keys), zoom (slider, wheel, pinch or +/-) and rotate in
 * 90° steps. "Crop & Save" emits a compressed square JPEG File; nothing else is uploaded.
 */
@Component({
  selector: 'app-photo-cropper',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="cropper-backdrop" (click)="cancel()"></div>
    <div class="cropper-dialog" role="dialog" aria-modal="true" aria-labelledby="cropper-title" tabindex="-1" #dialog>
      <div class="cropper-head">
        <h2 id="cropper-title" class="h5 mb-0">Crop your photo</h2>
        <button type="button" class="btn-close" aria-label="Cancel and close" (click)="cancel()"></button>
      </div>

      <div class="cropper-stage-wrap" #wrap>
        <canvas #stage class="cropper-stage" tabindex="0" role="img"
                aria-label="Photo crop area. Drag or use arrow keys to move, plus and minus to zoom."
                (pointerdown)="onPointerDown($event)" (pointermove)="onPointerMove($event)"
                (pointerup)="onPointerUp($event)" (pointercancel)="onPointerUp($event)"
                (wheel)="onWheel($event)" (keydown)="onKey($event)"></canvas>
        <div class="cropper-grid" aria-hidden="true"></div>
        @if (loading()) { <div class="cropper-msg"><span class="spinner-border spinner-border-sm" aria-hidden="true"></span> Loading photo…</div> }
        @if (error(); as e) { <div class="cropper-msg text-danger">{{ e }}</div> }
      </div>
      <p class="small text-muted-npl text-center mt-2 mb-0">Drag to reposition. Keep your face in the centre.</p>

      <div class="cropper-controls">
        <div class="zoom-row">
          <button type="button" class="btn btn-outline-secondary btn-sm icon-btn" (click)="zoomBy(-0.2)" aria-label="Zoom out" [disabled]="loading()">
            <i class="bi bi-zoom-out" aria-hidden="true"></i></button>
          <input type="range" class="form-range" min="1" max="4" step="0.01" aria-label="Zoom"
                 [value]="zoom()" (input)="setZoom(+$any($event.target).value)" [disabled]="loading()">
          <button type="button" class="btn btn-outline-secondary btn-sm icon-btn" (click)="zoomBy(0.2)" aria-label="Zoom in" [disabled]="loading()">
            <i class="bi bi-zoom-in" aria-hidden="true"></i></button>
        </div>
        <div class="d-flex flex-wrap justify-content-center gap-2">
          <button type="button" class="btn btn-outline-secondary btn-sm" (click)="rotate(-90)" [disabled]="loading()">
            <i class="bi bi-arrow-counterclockwise" aria-hidden="true"></i> Rotate left</button>
          <button type="button" class="btn btn-outline-secondary btn-sm" (click)="rotate(90)" [disabled]="loading()">
            <i class="bi bi-arrow-clockwise" aria-hidden="true"></i> Rotate right</button>
          <button type="button" class="btn btn-outline-secondary btn-sm" (click)="reset()" [disabled]="loading()">
            <i class="bi bi-arrow-repeat" aria-hidden="true"></i> Reset</button>
        </div>
      </div>

      <div class="cropper-actions">
        <button type="button" class="btn btn-outline-primary" (click)="cancel()">Cancel</button>
        <button type="button" class="btn btn-accent" (click)="save()" [disabled]="loading() || !!error() || busy()">
          @if (busy()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> Saving… }
          @else { <i class="bi bi-crop" aria-hidden="true"></i> Crop &amp; Save }
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host { position: fixed; inset: 0; z-index: 1080; display: flex; align-items: center; justify-content: center; padding: 0.75rem; }
    .cropper-backdrop { position: absolute; inset: 0; background: rgba(7, 18, 38, 0.72); }
    .cropper-dialog {
      position: relative; width: 100%; max-width: 460px; max-height: 100%; overflow-y: auto; background: var(--bs-body-bg);
      border-radius: var(--npl-radius-lg); padding: 1rem; box-shadow: 0 1rem 3rem rgba(0, 0, 0, 0.35); outline: none;
    }
    .cropper-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.75rem; }
    .cropper-stage-wrap {
      position: relative; width: 100%; max-width: 380px; aspect-ratio: 1 / 1; margin: 0 auto; border-radius: var(--npl-radius);
      overflow: hidden; background: #0b1b36; touch-action: none; user-select: none;
    }
    .cropper-stage { display: block; width: 100%; height: 100%; cursor: grab; touch-action: none; }
    .cropper-stage:active { cursor: grabbing; }
    .cropper-stage:focus-visible { outline: 3px solid rgba(244, 122, 32, 0.8); outline-offset: -3px; }
    .cropper-grid {
      position: absolute; inset: 0; pointer-events: none; border: 2px solid rgba(255, 255, 255, 0.85);
      background:
        linear-gradient(to right, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.35) calc(33.33% - 0.5px), rgba(255,255,255,0.35) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), rgba(255,255,255,0.35) calc(66.66% - 0.5px), rgba(255,255,255,0.35) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px)),
        linear-gradient(to bottom, transparent calc(33.33% - 0.5px), rgba(255,255,255,0.35) calc(33.33% - 0.5px), rgba(255,255,255,0.35) calc(33.33% + 0.5px), transparent calc(33.33% + 0.5px), transparent calc(66.66% - 0.5px), rgba(255,255,255,0.35) calc(66.66% - 0.5px), rgba(255,255,255,0.35) calc(66.66% + 0.5px), transparent calc(66.66% + 0.5px));
    }
    .cropper-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; gap: 0.5rem; color: #fff; background: rgba(11, 27, 54, 0.85); padding: 1rem; text-align: center; }
    .cropper-controls { display: grid; gap: 0.75rem; margin-top: 0.75rem; }
    .zoom-row { display: flex; align-items: center; gap: 0.5rem; }
    .zoom-row .form-range { flex: 1; }
    .icon-btn { width: 2.75rem; height: 2.75rem; flex: none; display: grid; place-items: center; }
    .cropper-controls .btn-sm { min-height: 2.75rem; }
    .cropper-actions { display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 1rem; }
    .cropper-actions .btn { min-height: 2.75rem; }
    @media (max-width: 400px) { .cropper-actions .btn { flex: 1; } :host { padding: 0.5rem; } .cropper-dialog { padding: 0.75rem; } }
  `],
})
export class PhotoCropperComponent implements AfterViewInit, OnDestroy {
  /** The image the player picked (JPG, PNG or WebP). */
  readonly file = input.required<File>();
  /** Side of the saved square image, in pixels. */
  readonly outputSize = input(600);
  /** The saved JPEG is compressed until it is at most this many KB (quality never below 0.5). */
  readonly maxKb = input(900);

  readonly saved = output<File>();
  readonly cancelled = output<void>();

  private readonly stage = viewChild.required<ElementRef<HTMLCanvasElement>>('stage');
  private readonly wrap = viewChild.required<ElementRef<HTMLDivElement>>('wrap');
  private readonly dialog = viewChild.required<ElementRef<HTMLDivElement>>('dialog');

  protected readonly zoom = signal(1);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);

  private img: HTMLImageElement | null = null;
  private url: string | null = null;
  private rotation = 0; // 0, 90, 180, 270
  private ox = 0; // offset of the image centre from the frame centre, in CSS px of the frame
  private oy = 0;
  private size = 0; // frame side in CSS px
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinchStart: { dist: number; zoom: number } | null = null;
  private resizeObs?: ResizeObserver;
  private returnFocus: HTMLElement | null = null;
  private prevOverflow = '';

  ngAfterViewInit(): void {
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.dialog().nativeElement.focus();

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.wrap().nativeElement);
    this.load(this.file());
  }

  ngOnDestroy(): void {
    this.resizeObs?.disconnect();
    if (this.url) URL.revokeObjectURL(this.url);
    document.body.style.overflow = this.prevOverflow;
    this.returnFocus?.focus?.();
  }

  private async load(file: File): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      this.url = URL.createObjectURL(file);
      const img = new Image();
      img.decoding = 'async';
      img.src = this.url;
      await img.decode();
      if (!img.naturalWidth || !img.naturalHeight) throw new Error('empty');
      this.img = img;
      this.reset();
    } catch {
      this.error.set('This image could not be opened. Please choose a different JPG, PNG or WebP photo.');
    } finally {
      this.loading.set(false);
    }
  }

  // ---------- Geometry ----------
  /** Image size after rotation. */
  private rotated(): { w: number; h: number } {
    const img = this.img!;
    return this.rotation % 180 === 0 ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.naturalHeight, h: img.naturalWidth };
  }

  /** Scale (frame px per image px) at which the image just covers the frame, times the zoom. */
  private scale(): number {
    const { w, h } = this.rotated();
    return (this.size / Math.min(w, h)) * this.zoom();
  }

  /** Keep the frame fully covered by the image. */
  private clamp(): void {
    if (!this.img) return;
    const { w, h } = this.rotated();
    const s = this.scale();
    const maxX = Math.max(0, (w * s - this.size) / 2);
    const maxY = Math.max(0, (h * s - this.size) / 2);
    this.ox = Math.min(maxX, Math.max(-maxX, this.ox));
    this.oy = Math.min(maxY, Math.max(-maxY, this.oy));
  }

  private resize(): void {
    const el = this.wrap().nativeElement;
    const newSize = el.clientWidth;
    if (!newSize) return;
    // Keep the same relative position when the frame size changes (e.g. phone rotation).
    if (this.size) { const k = newSize / this.size; this.ox *= k; this.oy *= k; }
    this.size = newSize;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const c = this.stage().nativeElement;
    c.width = Math.round(newSize * dpr);
    c.height = Math.round(newSize * dpr);
    this.draw();
  }

  /** Draws the image into a square canvas of side `px`, using the current position, zoom and rotation. */
  private paint(ctx: CanvasRenderingContext2D, px: number): void {
    const k = px / this.size;
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, px, px);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.translate(px / 2 + this.ox * k, px / 2 + this.oy * k);
    ctx.rotate((this.rotation * Math.PI) / 180);
    const s = this.scale() * k;
    ctx.scale(s, s);
    const img = this.img!;
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
  }

  private draw(): void {
    if (!this.img || !this.size) return;
    const c = this.stage().nativeElement;
    const ctx = c.getContext('2d');
    if (ctx) this.paint(ctx, c.width);
  }

  // ---------- Controls ----------
  protected setZoom(z: number): void {
    const prev = this.zoom();
    const next = Math.min(4, Math.max(1, z));
    // Zoom around the frame centre.
    const k = next / prev;
    this.ox *= k;
    this.oy *= k;
    this.zoom.set(next);
    this.clamp();
    this.draw();
  }

  protected zoomBy(d: number): void {
    this.setZoom(this.zoom() + d);
  }

  protected rotate(deg: number): void {
    this.rotation = (this.rotation + deg + 360) % 360;
    // Rotate the offset with the image so the same spot stays in view.
    const [x, y] = [this.ox, this.oy];
    if (deg > 0) { this.ox = -y; this.oy = x; } else { this.ox = y; this.oy = -x; }
    this.clamp();
    this.draw();
  }

  protected reset(): void {
    this.rotation = 0;
    this.ox = 0;
    this.oy = 0;
    this.zoom.set(1);
    this.draw();
  }

  protected onPointerDown(e: PointerEvent): void {
    if (!this.img) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this.zoom() };
    }
  }

  protected onPointerMove(e: PointerEvent): void {
    const last = this.pointers.get(e.pointerId);
    if (!last) return;
    const cur = { x: e.clientX, y: e.clientY };
    this.pointers.set(e.pointerId, cur);
    if (this.pointers.size === 2 && this.pinchStart) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinchStart.dist > 0) this.setZoom(this.pinchStart.zoom * (dist / this.pinchStart.dist));
      return;
    }
    if (this.pointers.size === 1) {
      this.ox += cur.x - last.x;
      this.oy += cur.y - last.y;
      this.clamp();
      this.draw();
    }
  }

  protected onPointerUp(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchStart = null;
  }

  protected onWheel(e: WheelEvent): void {
    if (!this.img) return;
    e.preventDefault();
    this.setZoom(this.zoom() * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
  }

  protected onKey(e: KeyboardEvent): void {
    const step = e.shiftKey ? 30 : 10;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[e.key]) {
      e.preventDefault();
      this.ox += moves[e.key][0];
      this.oy += moves[e.key][1];
      this.clamp();
      this.draw();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault(); this.zoomBy(0.1);
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault(); this.zoomBy(-0.1);
    }
  }

  @HostListener('document:keydown.escape')
  protected cancel(): void {
    if (!this.busy()) this.cancelled.emit();
  }

  /** Renders the crop at outputSize and compresses it as JPEG. */
  protected async save(): Promise<void> {
    if (!this.img) return;
    this.busy.set(true);
    try {
      const px = this.outputSize();
      const out = document.createElement('canvas');
      out.width = px;
      out.height = px;
      const ctx = out.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      this.paint(ctx, px);
      let quality = 0.9;
      let blob = await toJpeg(out, quality);
      while (blob.size > this.maxKb() * 1024 && quality > 0.5) {
        quality = Math.round((quality - 0.1) * 10) / 10;
        blob = await toJpeg(out, quality);
      }
      const base = this.file().name.replace(/\.[^.]+$/, '') || 'photo';
      this.saved.emit(new File([blob], `${base}-cropped.jpg`, { type: 'image/jpeg', lastModified: Date.now() }));
    } catch {
      this.error.set('The photo could not be saved. Please try again or choose another photo.');
    } finally {
      this.busy.set(false);
    }
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/jpeg', quality));
}
