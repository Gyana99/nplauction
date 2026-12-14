import { Component, ElementRef, HostListener, OnInit, inject, input, output } from '@angular/core';

/** Accessible modal (no Bootstrap JS): Esc / backdrop closes, focus moves into the dialog. */
@Component({
  selector: 'app-modal',
  standalone: true,
  template: `
    <div class="npl-modal-backdrop" (click)="closed.emit()"></div>
    <div class="npl-modal" (click)="onOutsideClick($event)">
      <div class="modal-content rounded-4 border-0" role="dialog" aria-modal="true" [attr.aria-labelledby]="titleId" [style.max-width]="width()">
        <div class="modal-header">
          <h2 class="modal-title h5" [id]="titleId">{{ title() }}</h2>
          <button type="button" class="btn-close" aria-label="Close" (click)="closed.emit()"></button>
        </div>
        <div class="modal-body"><ng-content /></div>
        <div class="modal-footer"><ng-content select="[footer]" /></div>
      </div>
    </div>
  `,
})
export class ModalComponent implements OnInit {
  readonly title = input.required<string>();
  readonly width = input<string>('720px');
  readonly closed = output<void>();
  protected readonly titleId = 'm' + Math.random().toString(36).slice(2, 8);
  private readonly host = inject(ElementRef<HTMLElement>);

  ngOnInit(): void {
    setTimeout(() => (this.host.nativeElement as HTMLElement).querySelector<HTMLElement>('input, select, textarea, button.btn-close')?.focus());
  }

  /**
   * Close only when the click lands on the dark area outside the dialog. This must not return a value:
   * an Angular (click) handler that returns false cancels the click, which stopped footer
   * Save buttons (type="submit" form="…") from submitting their forms.
   */
  protected onOutsideClick(e: MouseEvent): void {
    if (e.target === e.currentTarget) this.closed.emit();
  }

  @HostListener('document:keydown.escape')
  onEsc(): void { this.closed.emit(); }
}
