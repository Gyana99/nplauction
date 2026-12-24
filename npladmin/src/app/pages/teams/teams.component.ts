import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize, forkJoin } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { Player, Team } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';
import { ImageChange, ImagePickerComponent } from '../../shared/image-picker.component';
import { ModalComponent } from '../../shared/modal.component';

/** Organiser: add/edit franchises (logo + owner photo) and set each team's points purse. */
@Component({
  selector: 'app-teams',
  standalone: true,
  imports: [DecimalPipe, ReactiveFormsModule, AvatarComponent, ImagePickerComponent, ModalComponent],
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
              <p class="small text-muted-npl text-uppercase mb-1">{{ t.short_name }}</p>
              @if (t.tagline) { <p class="small fst-italic mb-1">{{ t.tagline }}</p> }
              @if (!t.show_in_presentation) { <span class="badge-soft unsold">Not in presentation</span> }
              <div class="d-flex align-items-center justify-content-center gap-2 my-3">
                <app-avatar [src]="t.woner_image ? api.img.owner + t.woner_image : null" [name]="t.woner_name || '?'" />
                <span class="small text-start">{{ t.woner_name || 'Owner TBA' }}@if (t.owner_designation) { <span class="d-block text-muted-npl">{{ t.owner_designation }}</span> }</span>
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
          <div class="col-md-7">
            <label class="form-label" for="t-owner">Owner name</label>
            <input id="t-owner" class="form-control" formControlName="woner_name" [class.is-invalid]="bad('woner_name')">
            <div class="invalid-feedback">Owner name is required.</div>
          </div>
          <div class="col-md-5">
            <label class="form-label" for="t-desig">Owner designation</label>
            <input id="t-desig" class="form-control" formControlName="owner_designation" maxlength="80" placeholder="e.g. Chairman">
          </div>
          <div class="col-12">
            <label class="form-label" for="t-tag">Team slogan / tagline</label>
            <input id="t-tag" class="form-control" formControlName="tagline" maxlength="160">
          </div>
          <div class="col-md-6">
            <span class="form-label d-block">Team logo @if (!editId()) { <span class="text-danger">*</span> }</span>
            <app-image-picker label="Team logo" [removable]="false" [current]="existingLogo()" [(change)]="logo" />
          </div>
          <div class="col-md-6">
            <span class="form-label d-block">Owner photo @if (!editId()) { <span class="text-danger">*</span> }</span>
            <app-image-picker label="Owner photo" shape="round" [removable]="false" [current]="existingOwner()" [(change)]="owner" />
          </div>
          <div class="col-6 col-md-4">
            <label class="form-label" for="t-order">Display order</label>
            <input id="t-order" type="number" min="0" max="9999" class="form-control" formControlName="display_order" placeholder="Last">
          </div>
          <div class="col-6 col-md-8">
            <span class="form-label d-block">Team colour</span>
            <div class="d-flex align-items-center gap-2">
              @if (form.controls.theme_color.value) {
                <input type="color" class="form-control form-control-color" formControlName="theme_color" aria-label="Team colour">
                <button type="button" class="btn btn-sm btn-outline-secondary" (click)="form.controls.theme_color.setValue('')">Automatic</button>
              } @else {
                <button type="button" class="btn btn-sm btn-outline-primary" (click)="form.controls.theme_color.setValue('#f47a20')">Choose colour</button>
                <span class="form-text mt-0">Automatic</span>
              }
            </div>
          </div>
          <div class="col-12">
            <div class="form-check form-switch">
              <input class="form-check-input" type="checkbox" role="switch" id="t-show" formControlName="show_in_presentation">
              <label class="form-check-label" for="t-show">Show in auction presentation</label>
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
  protected readonly logo = signal<ImageChange>(null);
  protected readonly owner = signal<ImageChange>(null);
  protected readonly existingLogo = signal<string | null>(null);
  protected readonly existingOwner = signal<string | null>(null);
  protected readonly form = this.fb.group({
    team_name: ['', [Validators.required, Validators.maxLength(100)]],
    short_name: ['', [Validators.required, Validators.maxLength(6)]],
    woner_name: ['', [Validators.required, Validators.maxLength(200)]],
    owner_designation: [''],
    tagline: [''],
    theme_color: [''],
    display_order: [null as number | null],
    show_in_presentation: [true],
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
    this.logo.set(null); this.owner.set(null);
    this.existingLogo.set(t?.logo ? this.api.img.logo + t.logo : null);
    this.existingOwner.set(t?.woner_image ? this.api.img.owner + t.woner_image : null);
    this.form.reset({ team_name: t?.team_name ?? '', short_name: t?.short_name ?? '', woner_name: t?.woner_name ?? '',
      owner_designation: t?.owner_designation ?? '', tagline: t?.tagline ?? '', theme_color: t?.theme_color ?? '',
      display_order: t?.display_order ?? null, show_in_presentation: t ? !!t.show_in_presentation : true });
    this.formOpen.set(true);
  }

  save(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const id = this.editId();
    const file = (c: ImageChange) => (c && c !== 'removed' ? c.data : undefined);
    const logo = file(this.logo()), owner = file(this.owner());
    if (!id && (!logo || !owner)) { this.ui.error('Images required', 'Choose a team logo and an owner photo.'); return; }
    const body = { ...this.form.getRawValue(), short_name: this.form.getRawValue().short_name.toLowerCase(),
      logo, woner_image: owner };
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
