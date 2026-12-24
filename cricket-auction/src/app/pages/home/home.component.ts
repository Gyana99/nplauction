import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UpperCasePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { BrandingService } from '../../core/services/branding.service';
import { LeagueService } from '../../core/services/league.service';
import { RegistrationStatusService } from '../../core/services/registration-status.service';
import { PlayerCardComponent } from '../../shared/components/player-card.component';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, UpperCasePipe, PlayerCardComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly league = inject(LeagueService);
  protected readonly branding = inject(BrandingService);
  protected readonly registration = inject(RegistrationStatusService);
  protected readonly site = this.branding.site;
  /** Tagline and introduction as two sentences. */
  protected readonly lead = computed(() => { const { tagline, intro } = this.site(); return `${tagline}${/[.!?…]$/.test(tagline) ? '' : '.'} ${intro}`; });

  protected readonly players = toSignal(this.league.approvedPlayers().pipe(catchError(() => of(null))), { initialValue: undefined });
  protected readonly teams = toSignal(this.league.teams().pipe(catchError(() => of(null))), { initialValue: undefined });

  protected readonly featured = computed(() => (this.players() ?? []).slice(0, 4));
  protected readonly stats = computed(() => [
    { value: this.players()?.length ?? '—', label: 'Approved players' },
    { value: this.teams()?.length ?? '—', label: 'Franchise teams' },
    { value: 'T20', label: 'Match format' },
    { value: this.site().season.replace('Season ', 'S'), label: this.site().year + ' edition' },
  ]);

  protected readonly steps = [
    { icon: 'bi-pencil-square', title: 'Register', text: 'Fill in your details, cricket record and photo online in a few minutes.' },
    { icon: 'bi-patch-check', title: 'Get approved', text: 'The organising committee reviews every registration. Track your status any time.' },
    { icon: 'bi-hammer', title: 'Go to auction', text: 'Approved players enter the live auction where franchise owners bid for them.' },
    { icon: 'bi-trophy', title: 'Play the season', text: 'Join your squad, make the playing XI and compete for the league trophy.' },
  ];
}
