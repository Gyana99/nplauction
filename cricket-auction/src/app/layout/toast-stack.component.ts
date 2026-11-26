import { Component, inject } from '@angular/core';
import { ToastService } from '../core/services/toast.service';

@Component({
  selector: 'app-toast-stack',
  standalone: true,
  template: `
    <div class="toast-stack" aria-live="polite" aria-atomic="false">
      @for (t of toasts.toasts(); track t.id) {
        <div class="toast show fade-up border-0 shadow" role="status">
          <div class="d-flex">
            <div class="toast-body d-flex gap-2">
              <i class="bi fs-5" aria-hidden="true"
                 [class.bi-check-circle-fill]="t.kind === 'success'" [class.text-success]="t.kind === 'success'"
                 [class.bi-x-circle-fill]="t.kind === 'danger'" [class.text-danger]="t.kind === 'danger'"
                 [class.bi-exclamation-triangle-fill]="t.kind === 'warning'" [class.text-warning]="t.kind === 'warning'"
                 [class.bi-info-circle-fill]="t.kind === 'info'" [class.text-info]="t.kind === 'info'"></i>
              <div>
                <strong class="d-block">{{ t.title }}</strong>
                @if (t.message) { <span class="small text-body-secondary">{{ t.message }}</span> }
              </div>
            </div>
            <button type="button" class="btn-close me-2 m-auto" aria-label="Close" (click)="toasts.dismiss(t.id)"></button>
          </div>
        </div>
      }
    </div>
  `,
})
export class ToastStackComponent {
  protected readonly toasts = inject(ToastService);
}
