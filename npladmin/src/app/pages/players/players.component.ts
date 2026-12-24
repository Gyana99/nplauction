import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { BrandingService } from '../../core/services/branding.service';
import { UiService } from '../../core/services/ui.service';
import { AuthService } from '../../services/auth.service';
import { Player, PlayerState, STATE_LABEL, Team, playerState } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';
import { ModalComponent } from '../../shared/modal.component';
import { downloadPlayersPdf } from './players-pdf';

type Tab = PlayerState | 'all';

@Component({
  selector: 'app-players',
  standalone: true,
  imports: [DatePipe, DecimalPipe, FormsModule, ReactiveFormsModule, AvatarComponent, ModalComponent],
  templateUrl: './players.component.html',
})
export class PlayersComponent {
  protected readonly api = inject(AdminApiService);
  protected readonly auth = inject(AuthService);
  private readonly ui = inject(UiService);
  private readonly branding = inject(BrandingService);
  private readonly router = inject(Router);
  private readonly fb = inject(NonNullableFormBuilder);

  /** ?tab= query param (bound by withComponentInputBinding). */
  readonly tab = input<string>('pending');

  protected readonly types = ['Batsman', 'Bowler', 'All-Rounder', 'Wicketkeeper-Batsman'];
  /** Older records may use previous labels; treat them as the current ones. */
  protected static normType(t: string | null | undefined): string {
    const v = (t ?? '').trim();
    if (v === 'Wicket Keeper') return 'Wicketkeeper-Batsman';
    if (v.toLowerCase() === 'all-rounder') return 'All-Rounder';
    return v;
  }
  protected readonly label = STATE_LABEL;
  protected readonly stateOf = playerState;
  protected readonly tabs: { key: Tab; label: string }[] = [
    { key: 'pending', label: 'Pending' }, { key: 'pool', label: 'In pool' }, { key: 'sold', label: 'Sold' },
    { key: 'unsold', label: 'Unsold' }, { key: 'rejected', label: 'Rejected' }, { key: 'all', label: 'All' },
  ];

  protected readonly players = signal<Player[] | null>(null);
  protected readonly teams = signal<Team[]>([]);
  protected readonly failed = signal(false);
  protected readonly search = signal('');
  protected readonly type = signal('');
  protected readonly busyId = signal<number | null>(null);

  protected readonly activeTab = computed<Tab>(() => (this.tabs.some((t) => t.key === this.tab()) ? (this.tab() as Tab) : 'pending'));
  protected readonly counts = computed(() => {
    const c: Record<string, number> = { all: 0 };
    for (const p of this.players() ?? []) { const s = playerState(p); c[s] = (c[s] ?? 0) + 1; c['all']++; }
    return c;
  });
  protected readonly rows = computed(() => {
    const q = this.search().trim().toLowerCase();
    return (this.players() ?? []).filter((p) =>
      (this.activeTab() === 'all' || playerState(p) === this.activeTab()) &&
      (!this.type() || PlayersComponent.normType(p.type_of_player) === this.type()) &&
      (!q || p.name?.toLowerCase().includes(q) || (p.registration_no ?? '').toLowerCase().includes(q) || (p.mobile_no ?? '').includes(q)));
  });
  protected readonly teamName = computed(() => new Map(this.teams().map((t) => [t.id, t.team_name])));

  // Detail + edit
  protected readonly viewing = signal<Player | null>(null);
  protected readonly editing = signal<Player | null>(null);
  protected readonly saving = signal(false);
  protected readonly editPhoto = signal<string | null>(null);
  protected readonly editForm = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    mobile_no: ['', [Validators.required, Validators.pattern(/^[6-9]\d{9}$/)]],
    age: [18, [Validators.required, Validators.min(10), Validators.max(80)]],
    type_of_player: ['', Validators.required],
    base_price: [50, [Validators.required, Validators.min(1)]],
  });

  constructor() { this.load(); }

  load(): void {
    this.failed.set(false);
    forkJoin({ players: this.api.players(), teams: this.api.teams() }).subscribe({
      next: ({ players, teams }) => { this.players.set(players); this.teams.set(teams); },
      error: () => { this.failed.set(true); this.players.set([]); },
    });
  }

  setTab(t: Tab): void { this.router.navigate([], { queryParams: { tab: t }, queryParamsHandling: 'merge' }); }

  photo(p: Player): string | null { return p.photo ? this.api.img.player + p.photo : null; }

  protected readonly pdfBusy = signal(false);
  /** Downloads the list as shown (tab, search and type filter): photo, name, mobile number, type. */
  async pdf(): Promise<void> {
    const tab = this.tabs.find((t) => t.key === this.activeTab())!;
    this.pdfBusy.set(true);
    try {
      await downloadPlayersPdf(
        this.rows().map((p) => ({ name: p.name, mobile: p.mobile_no ?? '', type: PlayersComponent.normType(p.type_of_player), photoUrl: this.photo(p) })),
        { title: `Players - ${tab.label}${this.type() ? ` - ${this.type()}` : ''}`, brand: this.branding.brand(), fileName: `Players_${tab.label.replace(/ /g, '_')}.pdf` },
      );
    } catch {
      this.ui.error('Could not create the PDF', 'Check your connection and try again.');
    } finally { this.pdfBusy.set(false); }
  }

  // ---------- Organiser actions ----------
  async approve(p: Player): Promise<void> {
    if (!(await this.ui.confirm('Approve player?', `${p.name} will join the auction pool.`, 'Approve'))) return;
    this.run(p, this.api.approve(p.id), `${p.name} approved`);
  }

  async reject(p: Player): Promise<void> {
    const reason = await this.ui.prompt(`Reject ${p.name}?`, 'Reason (shown to the player)', { placeholder: 'e.g. Photo is not clear', required: true });
    if (reason === null) return;
    this.run(p, this.api.reject(p.id, reason), `${p.name} rejected`);
  }

  async remove(p: Player): Promise<void> {
    if (!(await this.ui.confirm('Delete player permanently?', `${p.name}'s registration and photo will be deleted. This cannot be undone.`, 'Delete', true))) return;
    this.run(p, this.api.deletePlayer(p.id), `${p.name} deleted`);
  }

  async resetPassword(p: Player): Promise<void> {
    const pw = await this.ui.prompt(`New password for ${p.name}`, 'At least 8 characters with letters and numbers. Share it privately.', { required: true, password: true });
    if (pw === null) return;
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(pw)) { this.ui.error('Password too weak', 'Use at least 8 characters with letters and numbers.'); return; }
    this.busyId.set(p.id);
    this.api.resetPlayerPassword(p.id, pw).pipe(finalize(() => this.busyId.set(null))).subscribe({
      next: () => this.ui.toast('Password reset'),
      error: (e) => this.ui.error('Reset failed', this.ui.apiMessage(e)),
    });
  }

  openEdit(p: Player): void {
    this.editing.set(p);
    this.editPhoto.set(null);
    this.editForm.reset({ name: p.name, mobile_no: p.mobile_no ?? '', age: Number(p.age), type_of_player: PlayersComponent.normType(p.type_of_player), base_price: Number(p.base_price) });
  }

  onEditPhoto(ev: Event): void {
    const f = (ev.target as HTMLInputElement).files?.[0];
    if (!f) return;
    if (!['image/jpeg', 'image/png'].includes(f.type) || f.size > 5 * 1024 * 1024) { this.ui.error('Invalid photo', 'Use a JPG or PNG up to 5 MB.'); return; }
    const r = new FileReader();
    r.onload = () => this.editPhoto.set(String(r.result));
    r.readAsDataURL(f);
  }

  saveEdit(): void {
    const p = this.editing();
    if (!p) return;
    if (this.editForm.invalid) { this.editForm.markAllAsTouched(); return; }
    this.saving.set(true);
    this.api.updatePlayer({ id: p.id, ...this.editForm.getRawValue(), photo: this.editPhoto() })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => { this.ui.toast('Player updated'); this.editing.set(null); this.load(); },
        error: (e) => this.ui.error('Update failed', this.ui.apiMessage(e)),
      });
  }

  private run(p: Player, req: ReturnType<AdminApiService['approve']>, done: string): void {
    this.busyId.set(p.id);
    req.pipe(finalize(() => this.busyId.set(null))).subscribe({
      next: (r) => { if (r.status) { this.ui.toast(done); this.viewing.set(null); this.load(); } else this.ui.error('Not done', r.message); },
      error: (e) => this.ui.error('Action failed', this.ui.apiMessage(e)),
    });
  }
}
