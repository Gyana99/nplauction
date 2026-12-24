import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { BrandingService } from '../../core/services/branding.service';
import { UiService } from '../../core/services/ui.service';
import { AuthService, LoginResponse } from '../../services/auth.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly ui = inject(UiService);
  protected readonly branding = inject(BrandingService);

  protected readonly captcha = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly info = signal('');
  protected readonly show = signal(false);

  protected readonly form = inject(NonNullableFormBuilder).group({
    userid: ['', Validators.required],
    password: ['', Validators.required],
    code: ['', Validators.required],
  });

  ngOnInit(): void {
    this.newCaptcha();
    if (this.route.snapshot.queryParamMap.get('reason') === 'expired') this.info.set('Your session expired. Please log in again.');
  }

  protected newCaptcha(): void {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    this.captcha.set(Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''));
    this.form.controls.code.reset();
  }

  protected submit(): void {
    this.error.set('');
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const { userid, password, code } = this.form.getRawValue();
    if (code.trim().toUpperCase() !== this.captcha()) {
      this.error.set('The security code does not match. A new code has been generated.');
      this.newCaptcha();
      return;
    }
    this.busy.set(true);
    this.api.login(userid.trim(), password).pipe(finalize(() => this.busy.set(false))).subscribe({
      next: (res: LoginResponse) => {
        if (res.status && res.token) {
          this.auth.saveSession(res);
          this.router.navigate(['/dashboard']);
        } else {
          this.error.set(res.message || 'Invalid user ID or password.');
          this.newCaptcha();
        }
      },
      error: (e: HttpErrorResponse) => {
        this.error.set(e.status === 401 ? 'Invalid user ID or password.' : this.ui.apiMessage(e));
        this.form.controls.password.reset();
        this.newCaptcha();
      },
    });
  }
}
