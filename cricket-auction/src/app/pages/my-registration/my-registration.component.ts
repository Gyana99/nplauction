import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, finalize, of } from 'rxjs';
import { PlayerAuthService, PlayerProfile } from '../../core/services/player-auth.service';
import { LeagueService } from '../../core/services/league.service';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { PlayerAvatarComponent } from '../../shared/components/player-avatar.component';
import { PASSWORD_PATTERN } from '../register/register.validators';

@Component({
  selector: 'app-my-registration',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, RouterLink, PageHeaderComponent, PlayerAvatarComponent],
  templateUrl: './my-registration.component.html',
  styleUrl: './my-registration.component.scss',
})
export class MyRegistrationComponent {
  protected readonly auth = inject(PlayerAuthService);
  private readonly league = inject(LeagueService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  /** undefined = loading, null = failed. */
  protected readonly profile = toSignal<PlayerProfile | null>(this.auth.me().pipe(catchError(() => of(null))));
  protected readonly photoUrl = computed(() => {
    const p = this.profile();
    return p?.photo ? this.league.playerImageBase + p.photo : null;
  });

  protected readonly steps = computed(() => {
    const p = this.profile();
    if (!p) return [];
    const approved = p.status === 1, rejected = p.status === 2, sold = p.auction_status === 'sold';
    return [
      { label: 'Registered', done: true, note: p.created_at },
      rejected
        ? { label: 'Rejected', done: true, bad: true, note: p.reject_reason || 'See the organising committee for details.' }
        : { label: approved ? 'Approved' : 'Under review', done: approved, note: approved ? 'You are in the player pool.' : 'The committee is reviewing your details.' },
      ...(rejected ? [] : [{
        label: sold ? `Sold to ${p.team_name ?? 'a team'}` : p.auction_status === 'unsold' ? 'Unsold in auction' : 'Auction',
        done: sold, note: sold ? `For ${p.occupied_price} points` : `Base price ${p.base_price} points`,
      }]),
    ] as { label: string; done: boolean; bad?: boolean; note: string | null }[];
  });

  protected readonly statusBadge = computed(() => {
    switch (this.profile()?.status) {
      case 1: return { text: 'Approved', cls: 'text-bg-success', icon: 'bi-patch-check-fill' };
      case 2: return { text: 'Rejected', cls: 'text-bg-danger', icon: 'bi-x-octagon-fill' };
      default: return { text: 'Pending', cls: 'text-bg-warning', icon: 'bi-hourglass-split' };
    }
  });

  // ---------- Change password ----------
  protected readonly showPw = signal(false);
  protected readonly saving = signal(false);
  protected readonly pwForm = this.fb.group(
    {
      current: ['', Validators.required],
      password: ['', [Validators.required, Validators.pattern(PASSWORD_PATTERN), Validators.maxLength(64)]],
      confirm: ['', Validators.required],
    },
    { validators: (g: AbstractControl): ValidationErrors | null =>
        g.get('password')?.value && g.get('confirm')?.value && g.get('password')?.value !== g.get('confirm')?.value
          ? { mismatch: true } : null },
  );

  protected bad(name: 'current' | 'password' | 'confirm'): boolean {
    const c = this.pwForm.controls[name];
    return c.invalid && c.touched;
  }

  protected changePassword(): void {
    if (this.pwForm.invalid) { this.pwForm.markAllAsTouched(); return; }
    const { current, password } = this.pwForm.getRawValue();
    this.saving.set(true);
    this.auth.changePassword(current, password).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: (r) => { this.toast.success('Password changed', r.message); this.pwForm.reset(); },
      error: (e: HttpErrorResponse) => {
        if (e.error?.errors?.current_password) this.pwForm.controls.current.setErrors({ server: true });
        this.toast.error('Could not change password', e.error?.message ?? 'Please try again.');
      },
    });
  }
}
