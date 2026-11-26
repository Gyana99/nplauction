import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'danger' | 'warning' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}

/** Lightweight, non-blocking notifications rendered by <app-toast-stack>. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private nextId = 1;

  show(kind: ToastKind, title: string, message?: string, timeoutMs = 5000): void {
    const toast: Toast = { id: this.nextId++, kind, title, message };
    this.toasts.update((list) => [...list, toast]);
    if (timeoutMs > 0) setTimeout(() => this.dismiss(toast.id), timeoutMs);
  }

  success(title: string, message?: string): void { this.show('success', title, message); }
  error(title: string, message?: string): void { this.show('danger', title, message, 8000); }
  info(title: string, message?: string): void { this.show('info', title, message); }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }
}
