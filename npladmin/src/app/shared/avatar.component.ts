import { Component, computed, input, signal } from '@angular/core';

/** Round photo with initials fallback (missing file or no photo). */
@Component({
  selector: 'app-avatar',
  standalone: true,
  template: `
    <span class="avatar-sm" [class.lg]="size() === 'lg'">
      @if (src() && !failed()) {
        <img [src]="src()" alt="" loading="lazy" (error)="failed.set(true)">
      } @else {
        <span aria-hidden="true">{{ initials() }}</span>
      }
    </span>
  `,
  styles: [':host { display: inline-flex; }'],
})
export class AvatarComponent {
  readonly src = input<string | null>(null);
  readonly name = input<string>('');
  readonly size = input<'sm' | 'lg'>('sm');
  protected readonly failed = signal(false);
  protected readonly initials = computed(() =>
    this.name().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?');
}
