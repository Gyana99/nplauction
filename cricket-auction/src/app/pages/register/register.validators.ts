import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

export const MOBILE_PATTERN = /^[6-9]\d{9}$/;
export const PASSWORD_PATTERN = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;
export const BEST_BOWLING_PATTERN = /^\d{1,2}\s*\/\s*\d{1,3}$/;

/** Whole years between the date of birth and today. Returns null for an invalid date. */
export function ageFromDob(dob: string | null | undefined, today = new Date()): number | null {
  if (!dob) return null;
  const d = new Date(dob + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  let age = today.getFullYear() - d.getFullYear();
  const m = today.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--;
  return age;
}

/** Date of birth must be in the past and give an age within [min, max]. */
export function dobValidator(min: number, max: number): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    if (!c.value) return null;
    const age = ageFromDob(c.value);
    if (age === null) return { dobInvalid: true };
    if (new Date(c.value + 'T00:00:00') > new Date()) return { dobFuture: true };
    if (age < min) return { minAge: { min, actual: age } };
    if (age > max) return { maxAge: { max, actual: age } };
    return null;
  };
}

/** Photo must be a File of an allowed type and size. */
export function photoValidator(types: string[], maxMb: number): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const f = c.value as File | null;
    if (!f) return null;
    if (!types.includes(f.type.toLowerCase())) return { photoType: true };
    if (f.size > maxMb * 1024 * 1024) return { photoSize: { maxMb } };
    return null;
  };
}

/** Group-level: password and confirmation must match. */
export const passwordsMatch: ValidatorFn = (g: AbstractControl): ValidationErrors | null => {
  const p = g.get('password')?.value;
  const c = g.get('confirmPassword')?.value;
  return p && c && p !== c ? { passwordMismatch: true } : null;
};
