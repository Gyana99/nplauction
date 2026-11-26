import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Everything the registration form collects (photo as a data: URL). */
export interface RegistrationPayload {
  // Legacy keys the existing /registration endpoint already reads.
  name: string;
  mobile_no: string;
  age: number;
  type_of_player: string;
  photo: string;
  // New keys (stored once the Phase 3 columns exist; ignored by the old endpoint).
  dob: string;
  gender: string;
  whatsapp_no: string;
  email: string;
  address: string;
  district: string;
  state: string;
  batting_style: string;
  bowling_style: string;
  previous_team: string;
  previous_tournament: string;
  prev_matches: number | null;
  prev_runs: number | null;
  highest_score: string;
  batting_avg: number | null;
  prev_wickets: number | null;
  best_bowling: string;
  bowling_avg: number | null;
  experience: string;
  category: string;
  availability: string;
  preferred_position: string;
  emergency_contact: string;
  password: string;
  password_confirmation: string;
  terms_accepted: boolean;
}

export interface RegistrationResult {
  ok: boolean;
  registrationNo: string | null;
  message: string | null;
}

@Injectable({ providedIn: 'root' })
export class RegistrationService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  register(payload: RegistrationPayload): Observable<RegistrationResult> {
    return this.http.post<Record<string, unknown>>(`${this.api}registration`, payload).pipe(
      map((res) => {
        const status = res['status'];
        const data = (res['data'] ?? {}) as Record<string, unknown>;
        const ok = status === true || status === 'ok' || status === '200' || status === 200;
        const regNo = (res['registration_no'] ?? data['registration_no'] ?? null) as string | null;
        return { ok, registrationNo: regNo, message: (res['message'] as string) ?? null };
      }),
    );
  }

  /** Reads a File as a data: URL (the format the backend expects). */
  static toDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
}
