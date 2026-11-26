import { Component, computed, input, signal } from '@angular/core';

/** Player photo with an initials fallback when there is no photo or it fails to load. */
@Component({
  selector: 'app-player-avatar',
  standalone: true,
  template: `
    <div class="avatar" [style.font-size]="fontSize()">
      @if (src() && !failed()) {
        <img [src]="src()" [alt]="'Photo of ' + name()" loading="lazy" (error)="failed.set(true)">
      } @else {
        <span aria-hidden="true">{{ initials() }}</span>
        <span class="visually-hidden">{{ name() }}</span>
      }
    </div>
  `,
})
export class PlayerAvatarComponent {
  readonly src = input<string | null>(null);
  readonly name = input<string>('');
  readonly fontSize = input<string>('2.5rem');
  protected readonly failed = signal(false);
  protected readonly initials = computed(() =>
    this.name().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?',
  );
}
