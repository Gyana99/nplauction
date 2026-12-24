import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BrandingService } from '../../core/services/branding.service';
import { RegistrationStatusService } from '../../core/services/registration-status.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';

@Component({
  selector: 'app-about',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent],
  template: `
    <app-page-header title="About the League" crumb="About League"
      [subtitle]="site().name + ' — ' + site().season + ', ' + site().year" />

    <section class="section">
      <div class="container">
        <div class="row g-4 g-lg-5 align-items-center">
          <div class="col-lg-7">
            <span class="eyebrow">Our story</span>
            <h2 class="display-6 mt-2">Cricket for the community, run like a pro league</h2>
            <p class="lead">{{ site().intro }}</p>
            <p class="text-muted-npl">
              Players register online, the organising committee reviews every application, and approved
              players go into a transparent live auction where franchise owners build their squads within
              a fixed purse. Every match is scored ball by ball so fans can follow along live.
            </p>
            <!-- TODO: replace with the league's own history, venue and organiser details. -->
          </div>
          <div class="col-lg-5 text-center">
            <img [src]="branding.logo()" class="img-fluid" style="width: min(100%, 320px); max-height: 320px; object-fit: contain" alt="{{ site().name }} badge">
          </div>
        </div>
      </div>
    </section>

    <section class="section section-surface">
      <div class="container">
        <div class="section-title"><span class="eyebrow">What we stand for</span><h2>League values</h2></div>
        <div class="row g-4">
          @for (v of values; track v.title) {
            <div class="col-md-6 col-lg-3">
              <div class="npl-card p-4">
                <div class="icon-tile {{ v.tone }} mb-3"><i class="bi {{ v.icon }}" aria-hidden="true"></i></div>
                <h3 class="h5">{{ v.title }}</h3>
                <p class="text-muted-npl mb-0">{{ v.text }}</p>
              </div>
            </div>
          }
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="section-title"><span class="eyebrow">Format</span><h2>How the season runs</h2></div>
        <div class="row g-4">
          @for (f of format; track f.label) {
            <div class="col-6 col-lg-3">
              <div class="npl-card p-4 text-center stat">
                <div class="stat-value display-6">{{ f.value }}</div>
                <div class="stat-label">{{ f.label }}</div>
              </div>
            </div>
          }
        </div>
        @if (registration.open()) {
          <div class="text-center mt-5">
            <a class="btn btn-accent btn-lg" routerLink="/register">Register for {{ site().year }}</a>
          </div>
        }
      </div>
    </section>
  `,
})
export class AboutComponent {
  protected readonly branding = inject(BrandingService);
  protected readonly registration = inject(RegistrationStatusService);
  protected readonly site = this.branding.site;
  protected readonly values = [
    { icon: 'bi-people', tone: '', title: 'Open to all', text: 'Any eligible local cricketer can register — talent decides, not connections.' },
    { icon: 'bi-shield-check', tone: 'navy', title: 'Fair & transparent', text: 'A public player pool, fixed team purses and an open auction.' },
    { icon: 'bi-lightning-charge', tone: 'orange', title: 'Competitive cricket', text: 'Professional match management, umpiring and live scoring.' },
    { icon: 'bi-heart', tone: '', title: 'Community first', text: 'A season that brings families, clubs and sponsors together.' },
  ];
  // TODO: confirm these numbers with the organising committee.
  protected readonly format = [
    { value: 'T20', label: 'Format' },
    { value: '5,000', label: 'Points purse per team' },
    { value: '15', label: 'Max squad size' },
    { value: 'Live', label: 'Ball-by-ball scoring' },
  ];
}
