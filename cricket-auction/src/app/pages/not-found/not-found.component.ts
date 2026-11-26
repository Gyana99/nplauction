import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  template: `
    <section class="section">
      <div class="container text-center" style="max-width: 36rem">
        <div class="display-1 fw-bold text-warning" style="font-family: 'Barlow Condensed', sans-serif">404</div>
        <h1 class="h2">Caught out!</h1>
        <p class="text-muted-npl">The page you were looking for isn't here. It may have moved or never existed.</p>
        <a class="btn btn-primary" routerLink="/">Back to home</a>
      </div>
    </section>
  `,
})
export class NotFoundComponent {}
