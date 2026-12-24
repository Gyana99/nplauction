import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { FormControl, NonNullableFormBuilder, ReactiveFormsModule, Validators, AbstractControl } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { toSignal, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, startWith, map } from 'rxjs';
import { SITE } from '../../core/config/site-content';
import { BrandingService } from '../../core/services/branding.service';
import {
  BATTING_STYLES, BOWLING_STYLES, GENDERS, INDIAN_STATES, PLAYER_TYPES, showsBatting, showsBowling,
} from '../../core/config/options';
import { RegistrationPayload, RegistrationService } from '../../core/services/registration.service';
import { RegistrationStatusService } from '../../core/services/registration-status.service';
import { ToastService } from '../../core/services/toast.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { PhotoCropperComponent } from '../../shared/components/photo-cropper.component';
import {
  MOBILE_PATTERN, PASSWORD_PATTERN, ageFromDob, dobValidator, passwordsMatch, photoValidator,
} from './register.validators';

type StepKey = 'photo' | 'personal' | 'cricket' | 'account';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, PageHeaderComponent, PhotoCropperComponent],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly registration = inject(RegistrationService);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);

  protected readonly site = inject(BrandingService).site;
  protected readonly reg = SITE.registration;
  protected readonly status = inject(RegistrationStatusService);
  protected readonly prevLabel = SITE.registration.previousSeasonLabel;
  protected readonly opts = { types: PLAYER_TYPES, batting: BATTING_STYLES, bowling: BOWLING_STYLES, genders: GENDERS, states: INDIAN_STATES };
  protected readonly maxDob = new Date().toISOString().slice(0, 10);
  protected readonly acceptTypes = '.jpg,.jpeg,.png,.webp,' + SITE.registration.photoTypes.join(',');

  protected readonly steps: { key: StepKey; label: string; icon: string }[] = [
    { key: 'photo', label: 'Photo', icon: 'bi-camera' },
    { key: 'personal', label: 'Personal', icon: 'bi-person' },
    { key: 'cricket', label: 'Cricket', icon: 'bi-trophy' },
    { key: 'account', label: 'Submit', icon: 'bi-send' },
  ];

  protected readonly form = this.fb.group({
    /** The cropped square JPEG (never the original file). */
    photo: new FormControl<File | null>(null, [Validators.required, photoValidator(['image/jpeg'], this.reg.uploadMaxKb / 1024)]),
    personal: this.fb.group({
      fullName: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(100), Validators.pattern(/^[A-Za-z][A-Za-z .'-]*$/)]],
      dob: ['', [Validators.required, dobValidator(this.reg.minAge, this.reg.maxAge)]],
      gender: ['', Validators.required],
      mobile: ['', [Validators.required, Validators.pattern(MOBILE_PATTERN)]],
      sameAsMobile: [true],
      whatsapp: ['', [Validators.required, Validators.pattern(MOBILE_PATTERN)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(150)]],
      address: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(300)]],
      district: ['', [Validators.required, Validators.maxLength(80)]],
      state: ['', Validators.required],
    }),
    cricket: this.fb.group({
      playerType: ['', Validators.required],
      // Validators are switched on/off by player type (see constructor).
      battingStyle: [''],
      bowlingStyle: [''],
      /** Optional: 'yes' / 'no' for "Did you play in the previous season?". */
      playedPrevious: [''],
      /** Optional self-reported totals, only kept when playedPrevious is 'yes'. */
      prevRuns: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(100000), Validators.pattern(/^\d+$/)]),
      prevWickets: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(5000), Validators.pattern(/^\d+$/)]),
    }),
    account: this.fb.group(
      {
        password: ['', [Validators.required, Validators.pattern(PASSWORD_PATTERN), Validators.maxLength(64)]],
        confirmPassword: ['', Validators.required],
        terms: [false, Validators.requiredTrue],
        confirmInfo: [false, Validators.requiredTrue],
      },
      { validators: passwordsMatch },
    ),
  });

  protected readonly step = signal(0);
  protected readonly maxReached = signal(0);
  protected readonly submitting = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly result = signal<{ registrationNo: string | null; name: string } | null>(null);

  // ---------- Photo state ----------
  /** File waiting in the cropper (null = cropper closed). */
  protected readonly cropSource = signal<File | null>(null);
  /** Last original the player picked, so they can re-crop it. */
  private originalPhoto: File | null = null;
  protected readonly preview = signal<string | null>(null);
  protected readonly dragOver = signal(false);
  protected readonly photoError = signal<string | null>(null);

  protected readonly age = toSignal(
    this.form.controls.personal.controls.dob.valueChanges.pipe(startWith(''), map((v) => ageFromDob(v))),
    { initialValue: null },
  );
  protected readonly playerType = toSignal(this.form.controls.cricket.controls.playerType.valueChanges, { initialValue: '' });
  protected readonly playedPrevious = toSignal(this.form.controls.cricket.controls.playedPrevious.valueChanges, { initialValue: '' });
  protected readonly needsBatting = computed(() => showsBatting(this.playerType()));
  protected readonly needsBowling = computed(() => showsBowling(this.playerType()));
  protected readonly progress = computed(() => Math.round(((this.step() + 1) / this.steps.length) * 100));

  constructor() {
    const p = this.form.controls.personal.controls;
    // Keep WhatsApp in sync with mobile while "same as mobile" is ticked.
    p.sameAsMobile.valueChanges.pipe(startWith(p.sameAsMobile.value), takeUntilDestroyed()).subscribe((same) => {
      if (same) { p.whatsapp.setValue(p.mobile.value); p.whatsapp.disable({ emitEvent: false }); }
      else { p.whatsapp.enable({ emitEvent: false }); }
    });
    p.mobile.valueChanges.pipe(takeUntilDestroyed()).subscribe((m) => {
      if (p.sameAsMobile.value) p.whatsapp.setValue(m);
    });

    // Batting / bowling style: required only when shown; hidden values are cleared.
    const c = this.form.controls.cricket.controls;
    c.playerType.valueChanges.pipe(takeUntilDestroyed()).subscribe((type) => {
      this.toggle(c.battingStyle, showsBatting(type));
      this.toggle(c.bowlingStyle, showsBowling(type));
    });

    // Totals are cleared when the player answers "No".
    c.playedPrevious.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => {
      if (v !== 'yes') { c.prevRuns.reset(null); c.prevWickets.reset(null); }
    });

    this.destroyRef.onDestroy(() => this.revokePreview());
  }

  private toggle(ctrl: FormControl<string>, shown: boolean): void {
    if (shown) {
      ctrl.setValidators(Validators.required);
    } else {
      ctrl.clearValidators();
      ctrl.reset('', { emitEvent: false });
    }
    ctrl.updateValueAndValidity({ emitEvent: false });
  }

  // ---------- Step navigation ----------
  protected group(key: StepKey): AbstractControl {
    return this.form.controls[key];
  }

  protected next(): void {
    const current = this.group(this.steps[this.step()].key);
    if (current.invalid) {
      current.markAllAsTouched();
      this.focusFirstInvalid();
      return;
    }
    this.goTo(this.step() + 1);
  }

  protected back(): void {
    this.goTo(this.step() - 1);
  }

  protected goTo(i: number): void {
    if (i < 0 || i >= this.steps.length || i > this.maxReached() + 1) return;
    // Only allow jumping forward past steps that are valid.
    for (let s = 0; s < i; s++) {
      if (this.group(this.steps[s].key).invalid) { i = s; break; }
    }
    this.step.set(i);
    this.maxReached.update((m) => Math.max(m, i));
    queueMicrotask(() => this.host.nativeElement.querySelector('#reg-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  protected stepDone(i: number): boolean {
    return i < this.maxReached() + 1 && i !== this.step() && this.group(this.steps[i].key).valid;
  }

  // ---------- Field helpers ----------
  protected invalid(path: string): boolean {
    const c = this.form.get(path);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  protected error(path: string, label: string): string {
    const e = this.form.get(path)?.errors;
    if (!e) return '';
    if (e['required']) return `${label} is required.`;
    if (e['email']) return 'Enter a valid email address, e.g. name@example.com.';
    if (e['min']) return `${label} cannot be negative.`;
    if (e['max']) return `${label} cannot be more than ${e['max'].max}.`;
    if (e['minlength']) return `${label} must be at least ${e['minlength'].requiredLength} characters.`;
    if (e['maxlength']) return `${label} must be at most ${e['maxlength'].requiredLength} characters.`;
    if (e['dobFuture']) return 'Date of birth cannot be in the future.';
    if (e['dobInvalid']) return 'Enter a valid date of birth.';
    if (e['minAge']) return `Players must be at least ${e['minAge'].min} years old.`;
    if (e['maxAge']) return `Players must be ${e['maxAge'].max} or younger.`;
    if (e['photoType']) return 'The cropped photo could not be prepared. Please crop it again.';
    if (e['photoSize']) return 'The cropped photo is too large. Please crop it again.';
    if (e['duplicate']) return e['duplicate'] as string;
    if (e['pattern']) {
      if (/mobile|whatsapp/i.test(path)) return 'Enter a valid 10-digit Indian mobile number.';
      if (/password/i.test(path)) return 'Use at least 8 characters with letters and numbers.';
      if (/prevRuns|prevWickets/.test(path)) return `${label} must be a whole number.`;
      if (/fullName/.test(path)) return 'Use letters, spaces, dots, hyphens or apostrophes only.';
      return `${label} is not in the right format.`;
    }
    return `${label} is not valid.`;
  }

  // ---------- Photo ----------
  protected onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.pickPhoto(input.files?.[0] ?? null);
    input.value = ''; // allow choosing the same file again
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    this.pickPhoto(event.dataTransfer?.files?.[0] ?? null);
  }

  /** Checks the picked file, then opens the cropper straight away. */
  private pickPhoto(file: File | null): void {
    if (!file) return;
    const type = (file.type || '').toLowerCase();
    const extOk = /\.(jpe?g|png|webp)$/i.test(file.name);
    if (!this.reg.photoTypes.includes(type) || !extOk) {
      this.photoError.set('Only JPG, JPEG, PNG or WebP images are allowed.');
      this.form.controls.photo.markAsTouched();
      return;
    }
    if (file.size > this.reg.maxPhotoMb * 1024 * 1024) {
      this.photoError.set(`The photo must be ${this.reg.maxPhotoMb} MB or smaller.`);
      this.form.controls.photo.markAsTouched();
      return;
    }
    this.photoError.set(null);
    this.originalPhoto = file;
    this.cropSource.set(file);
  }

  protected recrop(): void {
    if (this.originalPhoto) this.cropSource.set(this.originalPhoto);
  }

  protected onCropped(file: File): void {
    const ctrl = this.form.controls.photo;
    ctrl.setValue(file);
    ctrl.markAsTouched();
    this.revokePreview();
    this.preview.set(URL.createObjectURL(file));
    this.cropSource.set(null);
  }

  protected onCropCancelled(): void {
    this.cropSource.set(null);
    this.form.controls.photo.markAsTouched();
  }

  protected removePhoto(): void {
    this.form.controls.photo.setValue(null);
    this.form.controls.photo.markAsTouched();
    this.originalPhoto = null;
    this.photoError.set(null);
    this.revokePreview();
  }

  private revokePreview(): void {
    const url = this.preview();
    if (url) URL.revokeObjectURL(url);
    this.preview.set(null);
  }

  protected fileSize(f: File): string {
    return f.size > 1024 * 1024 ? (f.size / 1024 / 1024).toFixed(1) + ' MB' : Math.round(f.size / 1024) + ' KB';
  }

  // ---------- Submit ----------
  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      const firstBad = this.steps.findIndex((s) => this.group(s.key).invalid);
      if (firstBad >= 0 && firstBad !== this.step()) { this.step.set(firstBad); }
      queueMicrotask(() => this.focusFirstInvalid());
      this.toast.error('Please check the form', 'Some fields need your attention.');
      return;
    }
    this.submitting.set(true);
    try {
      const payload = await this.buildPayload();
      this.registration.register(payload).pipe(finalize(() => this.submitting.set(false))).subscribe({
        next: (res) => {
          if (res.ok) {
            this.result.set({ registrationNo: res.registrationNo, name: payload.name });
            this.toast.success('Registration submitted', 'Your registration is now pending review.');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            this.toast.error('Registration failed', res.message ?? 'Please try again.');
          }
        },
        error: (err: HttpErrorResponse) => this.handleError(err),
      });
    } catch {
      this.submitting.set(false);
      this.toast.error('Could not read the photo', 'Please choose the photo again.');
    }
  }

  private async buildPayload(): Promise<RegistrationPayload> {
    const v = this.form.getRawValue();
    const p = v.personal, c = v.cricket;
    const played = c.playedPrevious === 'yes';
    return {
      name: p.fullName.trim(),
      mobile_no: p.mobile,
      age: ageFromDob(p.dob) ?? 0,
      type_of_player: c.playerType,
      photo: await RegistrationService.toDataUrl(v.photo!),
      dob: p.dob,
      gender: p.gender,
      whatsapp_no: p.whatsapp,
      email: p.email.trim().toLowerCase(),
      address: p.address.trim(),
      district: p.district.trim(),
      state: p.state,
      batting_style: showsBatting(c.playerType) ? c.battingStyle : null,
      bowling_style: showsBowling(c.playerType) ? c.bowlingStyle : null,
      played_previous: played,
      previous_tournament: played ? this.prevLabel : null,
      prev_runs: played ? c.prevRuns : null,
      prev_wickets: played ? c.prevWickets : null,
      password: v.account.password,
      password_confirmation: v.account.confirmPassword,
      terms_accepted: v.account.terms,
    };
  }

  private handleError(err: HttpErrorResponse): void {
    const body = (err.error ?? {}) as { message?: string; errors?: Record<string, string[] | string> };
    if (err.status === 409 || err.status === 422) {
      // Map server field errors back onto the form.
      const map: Record<string, string> = {
        mobile_no: 'personal.mobile', email: 'personal.email', whatsapp_no: 'personal.whatsapp', dob: 'personal.dob',
        batting_style: 'cricket.battingStyle', bowling_style: 'cricket.bowlingStyle', type_of_player: 'cricket.playerType',
        prev_runs: 'cricket.prevRuns', prev_wickets: 'cricket.prevWickets', photo: 'photo',
      };
      let firstStep = -1;
      const serverErrors: [AbstractControl, string][] = [];
      for (const [field, msgs] of Object.entries(body.errors ?? {})) {
        const path = map[field];
        const ctrl = path ? this.form.get(path) : null;
        if (!path || !ctrl) continue;
        serverErrors.push([ctrl, Array.isArray(msgs) ? msgs[0] : msgs]);
        const idx = this.steps.findIndex((s) => path === s.key || path.startsWith(s.key + '.'));
        if (idx >= 0 && (firstStep < 0 || idx < firstStep)) firstStep = idx;
      }
      const apply = () => serverErrors.forEach(([ctrl, msg]) => { ctrl.setErrors({ ...(ctrl.errors ?? {}), duplicate: msg }); ctrl.markAsTouched(); });
      apply();
      if (firstStep >= 0) {
        this.step.set(firstStep);
        // The step's inputs re-run validation when they render, so apply the server errors again afterwards.
        afterNextRender(() => { apply(); this.focusFirstInvalid(); }, { injector: this.injector });
      }
      this.toast.error('Registration not accepted', body.message ?? 'Please correct the highlighted fields.');
      return;
    }
    this.toast.error('Server error', err.status === 0 ? 'Cannot reach the server. Check your connection.' : body.message ?? 'Please try again later.');
  }

  protected startOver(): void {
    this.form.reset();
    this.removePhoto();
    this.result.set(null);
    this.step.set(0);
    this.maxReached.set(0);
  }

  private focusFirstInvalid(): void {
    setTimeout(() => {
      const el = this.host.nativeElement.querySelector<HTMLElement>('#reg-form .ng-invalid:not(form):not([formgroupname]):not(fieldset):not([type=hidden])');
      el?.focus();
    });
  }
}
