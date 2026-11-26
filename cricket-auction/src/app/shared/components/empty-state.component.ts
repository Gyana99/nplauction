import { Component, input } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  template: `
    <div class="empty-state">
      <i class="bi {{ icon() }}" aria-hidden="true"></i>
      <h3>{{ title() }}</h3>
      @if (message()) { <p class="mb-0 mx-auto" style="max-width: 32rem">{{ message() }}</p> }
      <div class="mt-3"><ng-content /></div>
    </div>
  `,
})
export class EmptyStateComponent {
  readonly icon = input<string>('bi-inbox');
  readonly title = input.required<string>();
  readonly message = input<string>('');
}
