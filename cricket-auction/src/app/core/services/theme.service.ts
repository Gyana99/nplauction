import { Injectable, signal } from '@angular/core';

export type Theme = 'light' | 'dark';

/** Light/dark theme using Bootstrap 5.3's data-bs-theme attribute; remembers the choice. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly key = 'npl-theme';
  readonly theme = signal<Theme>(this.initial());

  constructor() {
    this.apply(this.theme());
  }

  toggle(): void {
    const next: Theme = this.theme() === 'light' ? 'dark' : 'light';
    this.theme.set(next);
    this.apply(next);
    try { localStorage.setItem(this.key, next); } catch { /* storage unavailable */ }
  }

  private initial(): Theme {
    try {
      const saved = localStorage.getItem(this.key);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch { /* storage unavailable */ }
    return 'light';
  }

  private apply(theme: Theme): void {
    document.documentElement.setAttribute('data-bs-theme', theme);
  }
}
