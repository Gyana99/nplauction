import { Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';

/**
 * Player login (Player ID or mobile + password) to check registration status.
 * The JWT endpoint POST /player/login arrives in Phase 4; until then submitting explains that.
 */
@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent],
  template: `
    <app-page-header title="Login" subtitle="Players: check your registration status. Officials and team owners use the admin portal." />
    <section class="section-sm section-surface">
      <div class="container">
        <div class="row g-4 justify-content-center">
          <div class="col-md-7 col-lg-5">
            <form class="form-section" [formGroup]="form" (ngSubmit)="submit()" novalidate>
              <div class="form-section-title"><span class="icon-tile"><i class="bi bi-person-badge" aria-hidden="true"></i></span><h2>Player login</h2></div>
              <div class="mb-3">
                <label class="form-label" for="login-id">Player ID or mobile number</label>
                <input id="login-id" class="form-control" formControlName="login" autocomplete="username" placeholder="e.g. NPL26-0001 or 98XXXXXXXX"
                       [class.is-invalid]="form.controls.login.invalid && form.controls.login.touched">
                <div class="invalid-feedback">Enter your Player ID or 10-digit mobile number.</div>
              </div>
              <div class="mb-3">
                <label class="form-label" for="login-pw">Password</label>
                <div class="input-group has-validation">
                  <input id="login-pw" [type]="show() ? 'text' : 'password'" class="form-control" formControlName="password" autocomplete="current-password"
                         [class.is-invalid]="form.controls.password.invalid && form.controls.password.touched">
                  <button type="button" class="btn btn-outline-secondary" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
                    <i class="bi" [class.bi-eye]="!show()" [class.bi-eye-slash]="show()" aria-hidden="true"></i>
                  </button>
                  <div class="invalid-feedback">Enter your password.</div>
                </div>
              </div>
              <button type="submit" class="btn btn-primary w-100">Log in</button>
              <p class="small text-muted-npl mt-3 mb-0">Forgot your password? Contact the organising committee to reset it.</p>
              <hr>
              <p class="small mb-0">Not registered yet? <a routerLink="/register">Register as a player</a></p>
            </form>
          </div>
          <div class="col-md-5 col-lg-4">
            <div class="npl-card p-4 h-100 official">
              <div class="icon-tile navy mb-3"><i class="bi bi-shield-lock" aria-hidden="true"></i></div>
              <h2 class="h4">Officials & team owners</h2>
              <p class="text-muted-npl">Organisers and franchise owners manage players, teams and the auction in the admin portal.</p>
              <a class="btn btn-outline-primary btn-icon" [href]="adminUrl"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i> Go to admin portal</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  `,
})
export class LoginComponent {
  private readonly toast = inject(ToastService);
  protected readonly adminUrl = environment.adminUrl;
  protected readonly show = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    login: ['', [Validators.required, Validators.pattern(/^([6-9]\d{9}|NPL\d{2}-\d{4,})$/i)]],
    password: ['', Validators.required],
  });

  protected submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    // TODO(Phase 4): call POST /player/login, store the JWT and route to the player's status page.
    this.toast.info('Player login is almost ready', 'Status checks open with the next update. Your registration is safe.');
  }
}
