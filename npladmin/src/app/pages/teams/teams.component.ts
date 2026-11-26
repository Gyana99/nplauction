import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { Player, Team } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';
import { ModalComponent } from '../../shared/modal.component';

/** Organiser: add/edit franchises (logo + owner photo) and set each team's points purse. */
@Component({
  selector: 'app-teams',
  standalone: true,
  imports: [DecimalPipe, ReactiveFormsModule, AvatarComponent, ModalComponent],
  template: `
    <div class="page-head">
      <div><h1>Teams &amp; purses</h1><p>Franchises, owners and auction purses. New teams start with 0 points until you set the purse.</p></div>
      <button type="button" class="btn btn-accent btn-icon" (click)="openForm(null)"><i class="bi bi-plus-lg" aria-hidden="true"></i> Add team</button>
    </div>

    <div class="row g-4">
      @for (t of views(); track t.id) {
        <div class="col-md-6 col-xl-3">
          <article class="panel h-100 d-flex flex-column">
            <div class="panel-body text-center flex-grow-1">
              <app-avatar [src]="t.logo ? api.img.logo + t.logo : null" [name]="t.short_name" size="lg" />
              <h2 class="h5 mt-2 mb-0">{{ t.team_name }}</h2>
              <p class="small text-muted-npl text-uppercase mb-3">{{ t.short_name }}</p>
              <div class="d-flex align-items-center justify-content-center gap-2 mb-3">
                <app-avatar [src]="t.woner_image ? api.img.owner + t.woner_image : null" [name]="t.woner_name || '?'" />
                <span class="small">{{ t.woner_name || 'Owner TBA' }}</span>
              </div>
              <div class="row g-0 text-center border-top pt-3">
                <div class="col"><div class="fw-bold fs-5">{{ t.amount | number }}</div><div class="small text-muted-npl">Points left</div></div>
                <div class="col border-start"><div class="fw-bold fs-5">{{ t.squad }}</div><div class="small text-muted-npl">Players</div></div>
                <div class="col border-start"><div class="fw-bold fs-5">{{ t.spent | number }}</div><div class="small text-muted-npl">Spent</div></div>
              </div>
            </div>
            <div class="d-flex gap-2 p-3 border-top">
              <button type="button" class="btn btn-sm btn-outline-primary flex-grow-1" (click)="openForm(t)"><i class="bi bi-pencil" aria-hidden="true"></i> Edit</button>
              <button type="button" class="btn btn-sm btn-outline-secondary flex-grow-1" (click)="resetPurse(t)" [disabled]="busyId() === t.id"><i class="bi bi-coin" aria-hidden="true"></i> Set purse</button>
            </div>
          </article>
        </div>
      } @empty {
        <div class="col-12"><div class="panel empty"><i class="bi bi-shield" aria-hidden="true"></i>{{ loaded() ? 'No teams yet. Add the first one.' : 'Loading…' }}</div></div>
      }
    </div>

    @if (formOpen()) {
      <app-modal [title]="editId() ? 'Edit team' : 'Add team'" width="600px" (closed)="formOpen.set(false)">
        <form id="teamForm" [formGroup]="form" (ngSubmit)="save()" novalidate class="row g-3">
          <div class="col-md-8">
            <label class="form-label" for="t-name">Team name</label>
            <input id="t-name" class="form-control" formControlName="team_name" [class.is-invalid]="bad('team_name')">
            <div class="invalid-feedback">Team name is required.</div>
          </div>
          <div class="col-md-4">
            <label class="form-label" for="t-short">Short name</label>
            <input id="t-short" class="form-control text-uppercase" formControlName="short_name" maxlength="6" [class.is-invalid]="bad('short_name')">
            <div class="invalid-feedback">Required (max 6).</div>
          </div>
          <div class="col-12">
            <label class="form-label" for="t-owner">Owner name</label>
            <input id="t-owner" class="form-control" formControlName="woner_name" [class.is-invalid]="bad('woner_name')">
            <div class="invalid-feedback">Owner name is required.</div>
          </div>
          <div class="col-md-6">
            <span class="form-label d-block">Team logo @if (!editId()) { <span class="text-danger">*</span> }</span>
            <div class="d-flex align-items-center gap-2">
              <app-avatar [src]="logoData() || existingLogo()" [name]="form.controls.short_name.value || '?'" size="lg" />
              <label class="btn btn-sm btn-outline-primary mb-0">Choose<input type="file" class="visually-hidden" accept=".jpg,.jpeg,.png" (change)="onImage($event, 'logo')"></label>
            </div>
          </div>
          <div class="col-md-6">
            <span class="form-label d-block">Owner photo @if (!editId()) { <span class="text-danger">*</span> }</span>
            <div class="d-flex align-items-center gap-2">
              <app-avatar [src]="ownerData() || existingOwner()" [name]="form.controls.woner_name.value || '?'" size="lg" />
              <label class="btn btn-sm btn-outline-primary mb-0">Choose<input type="file" class="visually-hidden" accept=".jpg,.jpeg,.png" (change)="onImage($event, 'owner')"></label>
            </div>
          </div>
        </form>
        <div footer>
          <button type="button" class="btn btn-outline-secondary" (click)="formOpen.set(false)">Cancel</button>
          <button type="submit" form="teamForm" class="btn btn-primary ms-2" [disabled]="saving()">@if (saving()) { <span class="spinner-border spinner-border-sm" aria-hidden="true"></span> } Save team</button>
        </div>
      </app-modal>
    }
  `,
})
export class TeamsComponent {
  protected readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  private readonly fb = inject(NonNullableFormBuilder);

  private readonly teams = signal<Team[]>([]);
  private readonly players = signal<Player[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<number | null>(null);
  protected readonly purse = signal(5000);

  protected readonly views = computed(() => this.teams().map((t) => {
    const squad = this.players().filter((p) => p.auction_status === 'sold' && Number(p.team) === t.id);
    return { ...t, squad: squad.length, spent: squad.reduce((s, p) => s + Number(p.occupied_price), 0) };
  }));

  // form
  protected readonly formOpen = signal(false);
  protected readonly editId = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly logoData = signal<string | null>(null);
  protected readonly ownerData = signal<string | null>(null);
  protected readonly existingLogo = signal<string | null>(null);
  protected readonly existingOwner = signal<string | null>(null);
  protected readonly form = this.fb.group({
    team_name: ['', [Validators.required, Validators.maxLength(100)]],
    short_name: ['', [Validators.required, Validators.maxLength(6)]],
    woner_name: ['', [Validators.required, Validators.maxLength(200)]],
  });

  constructor() { this.load(); }

  load(): void {
    forkJoin({ teams: this.api.teams(), players: this.api.players(), settings: this.api.settings() }).subscribe({
      next: (d) => { this.teams.set(d.teams); this.players.set(d.players); this.purse.set(Number(d.settings['team_purse']) || 5000); this.loaded.set(true); },
      error: (e) => { this.loaded.set(true); this.ui.error('Could not load teams', this.ui.apiMessage(e)); },
    });
  }

  bad(c: 'team_name' | 'short_name' | 'woner_name'): boolean { return this.form.controls[c].invalid && this.form.controls[c].touched; }

  openForm(t: Team | null): void {
    this.editId.set(t?.id ?? null);
    this.logoData.set(null); this.ownerData.set(null);
    this.existingLogo.set(t?.logo ? this.api.img.logo + t.logo : null);
    this.existingOwner.set(t?.woner_image ? this.api.img.owner + t.woner_image : null);
    this.form.reset({ team_name: t?.team_name ?? '', short_name: t?.short_name ?? '', woner_name: t?.woner_name ?? '' });
    this.formOpen.set(true);
  }

  onImage(ev: Event, kind: 'logo' | 'owner'): void {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (!['image/jpeg', 'image/png'].includes(f.type) || f.size > 5 * 1024 * 1024) { this.ui.error('Invalid image', 'Use a JPG or PNG up to 5 MB.'); return; }
    const r = new FileReader();
    r.onload = () => (kind === 'logo' ? this.logoData : this.ownerData).set(String(r.result));
    r.readAsDataURL(f);
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const id = this.editId();
    if (!id && (!this.logoData() || !this.ownerData())) { this.ui.error('Images required', 'Choose a team logo and an owner photo.'); return; }
    const body = { ...this.form.getRawValue(), short_name: this.form.getRawValue().short_name.toLowerCase(),
      logo: this.logoData() ?? undefined, woner_image: this.ownerData() ?? undefined };
    this.saving.set(true);
    (id ? this.api.updateTeam({ id, ...body } as never) : this.api.addTeam(body as never))
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => { this.ui.toast(id ? 'Team updated' : 'Team added'); this.formOpen.set(false); this.load(); },
        error: (e) => this.ui.error('Could not save team', this.ui.apiMessage(e)),
      });
  }

  async resetPurse(t: Team): Promise<void> {
    const ok = await this.ui.confirm(`Set ${t.team_name}'s purse?`,
      `Points will be set to ${this.purse().toLocaleString('en-IN')} (the team purse in Settings). Use this before the auction starts — it does not refund or remove players.`, 'Set purse', true);
    if (!ok) return;
    this.busyId.set(t.id);
    this.api.resetPurse(t.id).pipe(finalize(() => this.busyId.set(null))).subscribe({
      next: () => { this.ui.toast('Purse set'); this.load(); },
      error: (e) => this.ui.error('Could not set purse', this.ui.apiMessage(e)),
    });
  }
}
