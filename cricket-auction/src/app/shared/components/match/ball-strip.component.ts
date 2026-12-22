import { Component, ElementRef, afterRender, input, viewChild } from '@angular/core';
import { BallChip } from '../../../core/models/models';

/**
 * Row of ball chips: dot, runs, 4, 6, W, extras.
 * scroll: one line that swipes sideways and opens at the newest ball (no wrapping).
 * overs: a divider with the over number where a new over starts.
 */
@Component({
  selector: 'app-ball-strip',
  standalone: true,
  template: `
    <div #box class="strip" [class.scroll]="scroll()" role="list" [attr.aria-label]="label()">
      @for (b of balls(); track $index) {
        @if (overs() && b.overNo && ($index === 0 || balls()[$index - 1].overNo !== b.overNo)) {
          <span class="ov" aria-hidden="true">Ov {{ b.overNo }}</span>
        }
        <span class="ball" role="listitem" [class.w]="b.wicket" [class.b4]="!b.wicket && b.boundary && b.runs === 4" [class.b6]="!b.wicket && b.boundary && b.runs === 6"
              [class.x]="!b.legal" [class.dot]="!b.wicket && b.legal && !b.runs" [style.min-width]="size()" [style.height]="size()">{{ b.label === '0' ? '•' : b.label }}</span>
      } @empty { <span class="small text-muted-npl">{{ empty() }}</span> }
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .strip { display: flex; flex-wrap: wrap; gap: .3rem; align-items: center; }
    .strip.scroll { flex-wrap: nowrap; overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: none; padding: 2px 0;
      -webkit-mask-image: linear-gradient(90deg, transparent 0, #000 .9rem); mask-image: linear-gradient(90deg, transparent 0, #000 .9rem); }
    .strip.scroll.fits { -webkit-mask-image: none; mask-image: none; }
    .strip.scroll::-webkit-scrollbar { display: none; }
    .ball { flex: none; min-width: 1.75rem; padding: 0 .35rem; white-space: nowrap; border-radius: 999px; display: inline-grid; place-items: center; font-weight: 700; font-size: .75rem;
      background: var(--bs-secondary-bg); color: var(--bs-body-color); line-height: 1; animation: pop .25s ease-out both; }
    .ball.dot { color: var(--npl-muted); }
    .ball.b4 { background: #1d5fd1; color: #fff; }
    .ball.b6 { background: #6f42c1; color: #fff; }
    .ball.w { background: #c62828; color: #fff; }
    .ball.x { background: #fdeedf; color: var(--npl-orange-dark); box-shadow: inset 0 0 0 1.5px var(--npl-orange); }
    .ball.x.w { background: #c62828; color: #fff; }
    .ov { flex: none; display: inline-flex; align-items: center; gap: .3rem; font-size: .62rem; font-weight: 700; text-transform: uppercase;
      letter-spacing: .04em; color: var(--npl-muted); white-space: nowrap; }
    .ov:not(:first-child)::before { content: ''; width: 1px; height: 1.3rem; background: var(--bs-border-color); margin: 0 .15rem 0 .1rem; }
    @keyframes pop { from { transform: scale(.6); opacity: 0; } to { transform: none; opacity: 1; } }
  `],
})
export class BallStripComponent {
  readonly balls = input<BallChip[]>([]);
  readonly label = input('Recent balls');
  readonly empty = input('—');
  readonly size = input('1.75rem');
  readonly scroll = input(false);
  readonly overs = input(false);

  private readonly box = viewChild<ElementRef<HTMLElement>>('box');
  private lastKey = '';

  constructor() {
    // Open at the newest ball; only when the balls change, so a reader's own swipe is not undone.
    afterRender(() => {
      const el = this.box()?.nativeElement;
      if (!el || !this.scroll()) return;
      el.classList.toggle('fits', el.scrollWidth <= el.clientWidth);
      const key = this.balls().map((b) => b.label).join(',') + '|' + el.clientWidth;
      if (key === this.lastKey) return;
      this.lastKey = key;
      el.scrollLeft = el.scrollWidth;
    });
  }
}
