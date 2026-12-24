import { Component, computed, inject } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, forkJoin, map, of } from 'rxjs';
import { AdminApiService } from '../../core/services/admin-api.service';
import { AuthService } from '../../services/auth.service';
import { playerState } from '../../core/models/models';
import { AvatarComponent } from '../../shared/avatar.component';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DatePipe, DecimalPipe, RouterLink, AvatarComponent],
  templateUrl: './dashboard.component.html',
})
export class DashboardComponent {
  protected readonly api = inject(AdminApiService);
  protected readonly auth = inject(AuthService);
  /** Active committee members from Settings > Organiser management. */
  protected readonly organisers = toSignal(this.api.organisers().pipe(map((l) => l.filter((o) => o.is_active)), catchError(() => of([]))), { initialValue: [] });

  private readonly data = toSignal(
    forkJoin({
      players: this.api.players(),
      teams: this.api.teams(),
      log: this.api.bidHistory(8).pipe(catchError(() => of([]))),
    }).pipe(catchError(() => of(null))),
  );

  /** Live first, then the latest results (scoring integration). */
  protected readonly matches = toSignal(this.api.matches().pipe(map((m) => m.slice(0, 6)), catchError(() => of([]))), { initialValue: [] });

  protected readonly loading = computed(() => this.data() === undefined);
  protected readonly failed = computed(() => this.data() === null);
  protected readonly log = computed(() => this.data()?.log ?? []);

  protected readonly kpis = computed(() => {
    const ps = this.data()?.players ?? [];
    const count = (s: string) => ps.filter((p) => playerState(p) === s).length;
    return [
      { label: 'Pending review', value: count('pending'), icon: 'bi-hourglass-split', tone: 'orange', link: '/players', tab: 'pending' },
      { label: 'In player pool', value: count('pool') + count('unsold'), icon: 'bi-people', tone: 'navy', link: '/players', tab: 'pool' },
      { label: 'Sold', value: count('sold'), icon: 'bi-hammer', tone: '', link: '/players', tab: 'sold' },
      { label: 'Rejected', value: count('rejected'), icon: 'bi-x-octagon', tone: 'red', link: '/players', tab: 'rejected' },
    ];
  });

  protected readonly teams = computed(() => {
    const d = this.data();
    if (!d) return [];
    return d.teams.map((t) => {
      const squad = d.players.filter((p) => p.auction_status === 'sold' && Number(p.team) === t.id);
      const spent = squad.reduce((s, p) => s + Number(p.occupied_price), 0);
      const total = spent + Number(t.amount);
      return { ...t, squad: squad.length, spent, pct: total ? Math.round((spent / total) * 100) : 0 };
    });
  });
}
