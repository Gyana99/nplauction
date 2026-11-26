import { Injectable, signal } from '@angular/core';
import Swal, { SweetAlertIcon } from 'sweetalert2';

/** Theme toggle + small helpers around SweetAlert2 so pages show consistent dialogs and toasts. */
@Injectable({ providedIn: 'root' })
export class UiService {
  private readonly themeKey = 'npl-admin-theme';
  readonly theme = signal<'light' | 'dark'>(this.initialTheme());

  constructor() { this.applyTheme(); }

  toggleTheme(): void {
    this.theme.set(this.theme() === 'light' ? 'dark' : 'light');
    localStorage.setItem(this.themeKey, this.theme());
    this.applyTheme();
  }

  toast(title: string, icon: SweetAlertIcon = 'success'): void {
    Swal.fire({ toast: true, position: 'bottom-end', icon, title, showConfirmButton: false, timer: 3000, timerProgressBar: true });
  }

  error(title: string, text?: string): void {
    Swal.fire({ icon: 'error', title, text: text || 'Something went wrong. Please try again.' });
  }

  async confirm(title: string, text: string, confirmText = 'Yes', danger = false): Promise<boolean> {
    const r = await Swal.fire({
      icon: danger ? 'warning' : 'question', title, text, showCancelButton: true,
      confirmButtonText: confirmText, cancelButtonText: 'Cancel', focusCancel: danger,
      confirmButtonColor: danger ? '#d93a3a' : '#12284d',
    });
    return r.isConfirmed;
  }

  /** Text prompt; resolves to the entered value, or null when cancelled. */
  async prompt(title: string, label: string, opts: { placeholder?: string; required?: boolean; password?: boolean } = {}): Promise<string | null> {
    const r = await Swal.fire({
      title, input: opts.password ? 'text' : 'textarea', inputLabel: label, inputPlaceholder: opts.placeholder ?? '',
      showCancelButton: true, confirmButtonText: 'Save', confirmButtonColor: '#12284d',
      inputValidator: (v: string) => (opts.required && !String(v ?? '').trim() ? 'This field is required.' : undefined),
    });
    return r.isConfirmed ? String(r.value ?? '').trim() : null;
  }

  /** Message from an API error body, falling back to a generic one. */
  apiMessage(err: any, fallback = 'Please try again.'): string {
    if (err?.status === 0) return 'Cannot reach the server. Is XAMPP running?';
    return err?.error?.message || fallback;
  }

  private initialTheme(): 'light' | 'dark' {
    const t = localStorage.getItem(this.themeKey);
    return t === 'dark' ? 'dark' : 'light';
  }

  private applyTheme(): void {
    document.documentElement.setAttribute('data-bs-theme', this.theme());
  }
}
