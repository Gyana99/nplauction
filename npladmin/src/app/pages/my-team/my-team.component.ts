import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { Player, Team } from '../../core/models/models';
import { SQUAD_ROLES } from '../../core/config/squad-roles';
import { AvatarComponent } from '../../shared/avatar.component';

/** Team owner: purse, squad and captain / vice-captain / wicket-keeper roles. */
@Component({
  selector: 'app-my-team',
  standalone: true,
  imports: [DecimalPipe, FormsModule, RouterLink, AvatarComponent],
  template: `
    <div class="page-head">
      <div class="d-flex align-items-center gap-3">
        @if (team(); as t) { <app-avatar [src]="t.logo ? api.img.logo + t.logo : null" [name]="t.short_name" size="lg" /> }
        <div><h1>{{ team()?.team_name ?? 'My team' }}</h1><p>Your purse, your squad and leadership roles.</p></div>
      </div>
      <a class="btn btn-accent btn-icon" routerLink="/playing-xi"><i class="bi bi-list-ol" aria-hidden="true"></i> Playing XI</a>
    </div>

    <div class="row g-3 mb-4">
      @for (k of kpis(); track k.label) {
        <div class="col-6 col-xl-3">
          <div class="panel kpi">
            <span class="kpi-icon {{ k.tone }}"><i class="bi {{ k.icon }}" aria-hidden="true"></i></span>
            <span><span class="kpi-value d-block">{{ k.value }}</span><span class="kpi-label d-block">{{ k.label }}</span></span>
          </div>
        </div>
      }
    </div>

    <section class="panel">
      <div class="panel-head"><h2>Squad</h2><span class="small text-muted-npl">Captain, vice-captain and wicket-keeper are unique per team.</span></div>
      <div class="table-responsive">
        <table class="table table-npl">
          <thead><tr><th scope="col">Player</th><th scope="col">Type</th><th scope="col">Mobile</th><th scope="col" class="text-end">Bought for</th><th scope="col" style="width: 220px">Role</th></tr></thead>
          <tbody>
            @for (p of squad(); track p.id) {
              <tr>
                <td>
                  <div class="d-flex align-items-center gap-2">
                    <app-avatar [src]="p.photo ? api.img.player + p.photo : null" [name]="p.name" />
                    <div><strong>{{ p.name }}</strong>
                      @if (p.player_roll && p.player_roll !== 'P') { <span class="role-chip ms-1">{{ p.player_roll }}</span> }
                      <div class="small text-muted-npl">{{ p.registration_no }}</div></div>
                  </div>
                </td>
                <td>{{ p.type_of_player }}</td>
                <td class="text-nowrap">{{ p.mobile_no }}</td>
                <td class="text-end fw-bold">{{ p.occupied_price | number }}</td>
                <td>
                  <select class="form-select form-select-sm" [ngModel]="p.player_roll || 'P'" (ngModelChange)="setRole(p, $event)" [attr.aria-label]="'Role for ' + p.name" [disabled]="busyId() === p.id">
                    @for (r of roles; track r.value) { <option [value]="r.value">{{ r.label }}</option> }
                  </select>
                </td>
              </tr>
            } @empty {
              <tr><td colspan="5"><div class="empty"><i class="bi bi-people" aria-hidden="true"></i>{{ loaded() ? 'No players bought yet. They appear here as soon as you win them in the auction.' : 'Loading…' }}</div></td></tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
})
export class MyTeamComponent {
  protected readonly api = inject(AdminApiService);
  private readonly ui = inject(UiService);
  protected readonly roles = SQUAD_ROLES;

  protected readonly team = signal<Team | null>(null);
  protected readonly squad = signal<Player[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<number | null>(null);
  private readonly stats = signal({ amount: 0, spent: 0, max: 15, min: 11 });

  protected readonly kpis = computed(() => {
    const s = this.stats();
    return [
      { label: 'Points left', value: s.amount.toLocaleString('en-IN'), icon: 'bi-coin', tone: '' },
      { label: 'Points spent', value: s.spent.toLocaleString('en-IN'), icon: 'bi-cash-stack', tone: 'orange' },
      { label: `Squad (max ${s.max})`, value: `${this.squad().length}`, icon: 'bi-people', tone: 'navy' },
      { label: 'Still needed (min)', value: `${Math.max(0, s.min - this.squad().length)}`, icon: 'bi-person-plus', tone: 'red' },
    ];
  });

  constructor() { this.load(); }

  load(): void {
    this.api.myTeam().subscribe({
      next: (r) => {
        this.team.set(r.team ?? null);
        this.squad.set(r.total_players ?? []);
        this.stats.set({ amount: Number(r.amount) || 0, spent: Number(r.spent) || 0, max: r.squad_max || 15, min: r.squad_min || 11 });
        this.loaded.set(true);
      },
      error: (e) => { this.loaded.set(true); this.ui.error('Could not load your team', this.ui.apiMessage(e)); },
    });
  }

  setRole(p: Player, role: string): void {
    this.busyId.set(p.id);
    this.api.assignRole(p.id, role).subscribe({
      next: (r) => { this.busyId.set(null); r.status ? this.ui.toast('Role updated') : this.ui.error('Not updated', r.message); this.load(); },
      error: (e) => { this.busyId.set(null); this.ui.error('Could not update role', this.ui.apiMessage(e)); this.load(); },
    });
  }
}
