import { Component, computed, inject, input, signal } from '@angular/core';
import { LeagueService } from '../../../core/services/league.service';

/** Team logo with an initials fallback (no logo, or the image fails to load). */
@Component({
  selector: 'app-team-crest',
  standalone: true,
  template: `
    <span class="crest" [style.width]="size()" [style.height]="size()" [style.font-size]="'calc(' + size() + ' * .36)'">
      @if (src() && !failed()) {
        <img [src]="src()" alt="" loading="lazy" decoding="async" (error)="failed.set(true)">
      } @else {
        <span aria-hidden="true">{{ initials() }}</span>
      }
    </span>
  `,
  styles: [`
    :host { display: inline-flex; flex: none; }
    .crest { border-radius: 50%; overflow: hidden; display: grid; place-items: center; background: var(--npl-navy-800); color: #fff;
      font-family: 'Barlow Condensed', sans-serif; font-weight: 800; letter-spacing: .02em; box-shadow: 0 0 0 2px var(--bs-body-bg), 0 0 0 3px var(--bs-border-color); }
    img { width: 100%; height: 100%; object-fit: cover; background: #fff; }
  `],
})
export class TeamCrestComponent {
  private readonly league = inject(LeagueService);
  readonly logo = input<string | null | undefined>(null);
  readonly name = input<string | null | undefined>('');
  readonly short = input<string | null | undefined>(null);
  readonly size = input('2.5rem');
  protected readonly failed = signal(false);
  protected readonly src = computed(() => this.league.logoUrl(this.logo() ?? null));
  protected readonly initials = computed(() => {
    const s = (this.short() || '').trim();
    if (s) return s.slice(0, 3).toUpperCase();
    return (this.name() || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
  });
}
