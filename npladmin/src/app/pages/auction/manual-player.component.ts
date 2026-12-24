import { Component, computed, inject, output, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuctionPoolService, PoolPlayer } from '../../core/services/auction-pool.service';
import { AdminApiService } from '../../core/services/admin-api.service';
import { UiService } from '../../core/services/ui.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { ModalComponent } from '../../shared/modal.component';

/** "Add player by hand" on the auction page: any approved, eligible, unsold player, also without a category. */
@Component({
  selector: 'app-manual-player',
  standalone: true,
  imports: [DecimalPipe, FormsModule, AvatarComponent, ModalComponent],
  template: `
    <app-modal title="Add player by hand" width="520px" (closed)="closed.emit()">
      <input type="search" class="form-control mb-2" placeholder="Search name or registration number" aria-label="Search all players" [ngModel]="search()" (ngModelChange)="search.set($event)">
      <ul class="list-unstyled mb-0 rows">
        @for (p of shown(); track p.id) {
          <li><button type="button" class="row-btn" (click)="chosen.emit(p)">
            <app-avatar [src]="photo(p)" [name]="p.name" />
            <span class="flex-grow-1 min-w-0"><strong class="d-block text-truncate">{{ p.name }}</strong>
              <span class="small text-muted-npl d-block text-truncate">{{ p.registration_no }} · {{ p.type_of_player }} · base {{ p.base_price | number }}</span></span>
            @if (p.category_id) { <span class="cat-tag" [style.--c]="p.category_color">{{ p.category_name }}</span> } @else { <span class="badge-soft excluded">No category</span> }
            @if (p.state === 'unsold') { <span class="badge-soft unsold">Unsold</span> }
          </button></li>
        } @empty { <li class="empty small">{{ loading() ? 'Loading…' : search() ? 'No player matches.' : 'Every approved player is sold.' }}</li> }
      </ul>
    </app-modal>
  `,
  styles: [`
    .rows { max-height: 55vh; overflow-y: auto; }
    .row-btn { width: 100%; display: flex; align-items: center; gap: .6rem; padding: .5rem; border: 0; border-radius: .6rem; background: none; color: inherit; text-align: left; }
    .row-btn:hover { background: rgba(127, 127, 127, .12); }
  `],
})
export class ManualPlayerComponent {
  private readonly admin = inject(AdminApiService);
  readonly closed = output<void>();
  readonly chosen = output<PoolPlayer>();
  protected readonly loading = signal(true);
  protected readonly search = signal('');
  private readonly players = signal<PoolPlayer[]>([]);
  protected readonly shown = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.players().filter((p) => (p.state === 'available' || p.state === 'unsold') && p.is_eligible
      && (!q || p.name.toLowerCase().includes(q) || (p.registration_no ?? '').toLowerCase().includes(q)));
  });

  constructor() {
    const ui = inject(UiService);
    inject(AuctionPoolService).players().subscribe({
      next: (r) => { this.players.set(r.data ?? []); this.loading.set(false); },
      error: (e) => { this.loading.set(false); ui.error('Could not load the players', ui.apiMessage(e)); },
    });
  }

  photo(p: PoolPlayer): string | null { return p.photo ? this.admin.img.player + p.photo : null; }
}
