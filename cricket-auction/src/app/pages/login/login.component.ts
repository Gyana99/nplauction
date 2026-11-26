import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PlayerAuthService } from '../../core/services/player-auth.service';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';

/** Player login (Player ID or mobile + password) → My Registration. Officials use the admin portal. */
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
              @if (expired) {
                <div class="alert alert-info small py-2" role="status">Your session ended. Please log in again.</div>
              }
              @if (error()) {
                <div class="alert alert-danger small py-2" role="alert">{{ error() }}</div>
              }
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
              <button type="submit" class="btn btn-primary w-100" [disabled]="busy()">
                @if (busy()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> Logging in… } @else { Log in }
              </button>
              <p class="small text-muted-npl mt-3 mb-0">Forgot your password? Contact the organising committee to reset it.</p>
              <hr>
              <p class="small mb-0">Not registered yet? <a routerLink="/register">Register as a player</a></p>
            </form>
          </div>
          <div class="col-md-5 col-lg-4">
            <div class="npl-card p-4 h-100">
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
export class LoginComponent implements OnInit {
  private readonly auth = inject(PlayerAuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  protected readonly adminUrl = environment.adminUrl;
  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected expired = false;
  protected readonly form = inject(NonNullableFormBuilder).group({
    login: ['', [Validators.required, Validators.pattern(/^\s*([6-9]\d{9}|NPL\d{2}-\d{4,})\s*$/i)]],
    password: ['', Validators.required],
  });

  ngOnInit(): void {
    this.expired = this.route.snapshot.queryParamMap.has('expired');
    if (this.auth.token()) this.router.navigate(['/my-registration']);
  }

  protected submit(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const { login, password } = this.form.getRawValue();
    this.error.set('');
    this.busy.set(true);
    this.auth.login(login, password).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (s) => {
        this.toast.success(`Welcome, ${s.name}`);
        this.router.navigate(['/my-registration']);
      },
      error: (e: HttpErrorResponse) => {
        this.form.controls.password.reset();
        this.error.set(e.status === 0 ? 'Cannot reach the server. Please try again later.' : e.error?.message ?? 'Login failed.');
      },
    });
  }
}
