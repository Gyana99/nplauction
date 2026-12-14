import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Everything the registration form sends (photo as a data: URL of the cropped JPEG). */
export interface RegistrationPayload {
  name: string;
  mobile_no: string;
  age: number;
  type_of_player: string;
  photo: string;
  dob: string;
  gender: string;
  whatsapp_no: string;
  email: string;
  address: string;
  district: string;
  state: string;
  /** Only for player types that bat / bowl; otherwise null. */
  batting_style: string | null;
  bowling_style: string | null;
  /** Optional: played in the previous season, with self-reported totals (null when not given). */
  played_previous: boolean;
  previous_tournament: string | null;
  prev_runs: number | null;
  prev_wickets: number | null;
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

  /** Reads a Blob/File as a data: URL (the format the backend expects). */
  static toDataUrl(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
}
