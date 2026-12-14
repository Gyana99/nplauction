import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { StaffAccount, Team } from '../../core/models/models';
import { ModalComponent } from '../../shared/modal.component';
import { AuthService, ROLE_LABEL, StaffRole } from '../../services/auth.service';

/** Organiser: staff accounts and roles (scorers, auction / tournament managers, team owners, viewers). */
@Component({
  selector: 'app-staff',
  standalone: true,
  imports: [FormsModule, ModalComponent],
  template: `
    <div class="page-head">
      <div><h1>Staff &amp; roles</h1><p>Who can sign in to the admin portal and what each role may do.</p></div>
      <button type="button" class="btn btn-accent btn-icon" (click)="open(null)"><i class="bi bi-person-plus" aria-hidden="true"></i> Add account</button>
    </div>
    <div class="row g-3">
      <div class="col-xl-8">
        <section class="panel">
          <div class="table-responsive">
            <table class="table table-npl">
              <thead><tr><th scope="col">User ID</th><th scope="col">Role</th><th scope="col">Team</th><th scope="col" class="text-end">Actions</th></tr></thead>
              <tbody>
                @for (s of rows(); track s.id) {
                  <tr>
                    <td class="fw-semibold">{{ s.userId }}@if (s.id === me) { <span class="badge text-bg-light border ms-1">you</span> }</td>
                    <td>{{ label(s.rollid) }}</td>
                    <td>{{ s.team_name || '—' }}</td>
                    <td class="text-end text-nowrap">
                      <button type="button" class="btn btn-sm btn-outline-primary" (click)="open(s)" [attr.aria-label]="'Edit ' + s.userId"><i class="bi bi-pencil" aria-hidden="true"></i></button>
                      @if (s.id !== me) { <button type="button" class="btn btn-sm btn-outline-danger ms-1" (click)="remove(s)" [attr.aria-label]="'Delete ' + s.userId"><i class="bi bi-trash" aria-hidden="true"></i></button> }
                    </td>
                  </tr>
                } @empty { <tr><td colspan="4"><div class="empty">Loading…</div></td></tr> }
              </tbody>
            </table>
          </div>
        </section>
      </div>
      <div class="col-xl-4">
        <section class="panel"><div class="panel-head"><h2>What each role can do</h2></div>
          <dl class="panel-body small mb-0">
            <dt>Organiser</dt><dd>Everything (super admin / admin).</dd>
            <dt>Tournament manager</dt><dd>Tournaments, fixtures, scorer assignment, live scoring.</dd>
            <dt>Auction manager</dt><dd>Run the auction: sell, unsold, undo.</dd>
            <dt>Scorer</dt><dd>Score fixtures assigned to them (or unassigned) and friendlies.</dd>
            <dt>Team owner</dt><dd>Own squad, roles and saved Playing XI.</dd>
            <dt>Viewer</dt><dd>Read-only.</dd>
          </dl>
        </section>
      </div>
    </div>

    @if (formOpen()) {
      <app-modal [title]="form.id ? 'Edit account' : 'Add account'" width="520px" (closed)="formOpen.set(false)">
        <form id="sForm" (ngSubmit)="save()" class="row g-3">
          <div class="col-12"><label class="form-label" for="s-u">User ID</label><input id="s-u" name="u" class="form-control" [(ngModel)]="form.userId" required autocomplete="off"></div>
          <div class="col-12"><label class="form-label" for="s-p">{{ form.id ? 'New password (leave empty to keep)' : 'Password' }}</label>
            <input id="s-p" name="p" type="password" class="form-control" [(ngModel)]="form.password" minlength="8" autocomplete="new-password"><div class="form-text">At least 8 characters.</div></div>
          <div class="col-md-6"><label class="form-label" for="s-r">Role</label>
            <select id="s-r" name="r" class="form-select" [(ngModel)]="form.rollid">@for (r of roles; track r) { <option [ngValue]="+r">{{ label(+r) }}</option> }</select></div>
          @if (form.rollid === 2) {
            <div class="col-md-6"><label class="form-label" for="s-t">Team</label>
              <select id="s-t" name="t" class="form-select" [(ngModel)]="form.team_id"><option [ngValue]="0" disabled>Select</option>
                @for (t of teams(); track t.id) { <option [ngValue]="t.id">{{ t.team_name }}</option> }</select></div>
          }
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="formOpen.set(false)">Cancel</button>
          <button type="submit" form="sForm" class="btn btn-accent" [disabled]="saving()">Save</button>
        </div>
      </app-modal>
    }
  `,
})
export class StaffComponent implements OnInit {
  private readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  protected readonly me = Number(inject(AuthService).user()?.id);
  protected readonly roles = Object.keys(ROLE_LABEL) as StaffRole[];
  readonly rows = signal<StaffAccount[]>([]);
  readonly teams = signal<Team[]>([]);
  readonly formOpen = signal(false);
  readonly saving = signal(false);
  form = { id: 0, userId: '', password: '', rollid: 3, team_id: 0 };

  ngOnInit(): void { this.load(); }

  label(r: number): string { return ROLE_LABEL[String(r) as StaffRole] ?? `Role ${r}`; }

  load(): void {
    forkJoin({ s: this.api.staff(), t: this.api.teams() }).subscribe({
      next: (r) => { this.rows.set(r.s); this.teams.set(r.t); },
      error: (e) => this.ui.error('Could not load accounts', this.ui.apiMessage(e)),
    });
  }

  open(s: StaffAccount | null): void {
    this.form = s ? { id: s.id, userId: s.userId, password: '', rollid: Number(s.rollid), team_id: Number(s.team_id) } : { id: 0, userId: '', password: '', rollid: 3, team_id: 0 };
    this.formOpen.set(true);
  }

  save(): void {
    const f = this.form;
    this.saving.set(true);
    this.api.saveStaff({ id: f.id || undefined, userId: f.userId.trim(), password: f.password || undefined, rollid: f.rollid, team_id: f.team_id })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => { this.ui.toast('Account saved'); this.formOpen.set(false); this.load(); },
        error: (e) => this.ui.error('Could not save', this.ui.apiMessage(e)),
      });
  }

  async remove(s: StaffAccount): Promise<void> {
    if (!(await this.ui.confirm(`Delete ${s.userId}?`, 'This account will no longer be able to sign in. This cannot be undone.', 'Delete', true))) return;
    this.api.deleteStaff(s.id).subscribe({
      next: () => { this.ui.toast('Account deleted'); this.load(); },
      error: (e) => this.ui.error('Could not delete', this.ui.apiMessage(e)),
    });
  }
}
