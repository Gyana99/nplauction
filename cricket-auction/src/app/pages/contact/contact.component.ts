import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SITE } from '../../core/config/site-content';
import { RegistrationStatusService } from '../../core/services/registration-status.service';
import { PageHeaderComponent } from '../../shared/components/page-header.component';

@Component({
  selector: 'app-contact',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent],
  template: `
    <app-page-header title="Contact" subtitle="Questions about registration, teams or sponsorship? Reach the organising committee." />

    <section class="section">
      <div class="container">
        <div class="row g-4">
          @for (c of cards; track c.label) {
            <div class="col-sm-6 col-lg-3">
              <div class="npl-card p-4">
                <div class="icon-tile {{ c.tone }} mb-3"><i class="bi {{ c.icon }}" aria-hidden="true"></i></div>
                <h2 class="h5">{{ c.label }}</h2>
                @if (c.href && c.value) {
                  <a class="text-break" [href]="c.href">{{ c.value }}</a>
                } @else {
                  <p class="text-muted-npl mb-0">{{ c.value || 'To be announced' }}</p>
                }
              </div>
            </div>
          }
        </div>

        <div class="row g-4 mt-1">
          <div class="col-lg-8">
            <div class="npl-card p-4 h-100">
              <h2 class="h4">Frequently asked</h2>
              <div class="accordion accordion-flush" id="faq">
                @for (q of faq; track q.q; let i = $index) {
                  <div class="accordion-item">
                    <h3 class="accordion-header">
                      <button class="accordion-button" type="button" [class.collapsed]="open !== i"
                              (click)="open = open === i ? -1 : i" [attr.aria-expanded]="open === i">{{ q.q }}</button>
                    </h3>
                    <div class="accordion-collapse collapse" [class.show]="open === i">
                      <div class="accordion-body text-muted-npl">{{ q.a }}</div>
                    </div>
                  </div>
                }
              </div>
            </div>
          </div>
          <div class="col-lg-4">
            <div class="npl-card p-4 h-100 text-center d-flex flex-column justify-content-center">
              <i class="bi bi-pencil-square display-5 text-success" aria-hidden="true"></i>
              <h2 class="h4 mt-2">Ready to play?</h2>
              @if (registration.open()) {
                <p class="text-muted-npl">Registration takes about 5 minutes.</p>
                <a class="btn btn-accent" routerLink="/register">Register now</a>
              } @else { <p class="text-muted-npl mb-0">Registrations are closed.</p> }
            </div>
          </div>
        </div>
      </div>
    </section>
  `,
})
export class ContactComponent {
  protected readonly registration = inject(RegistrationStatusService);
  protected open = 0;
  protected readonly cards = [
    { icon: 'bi-geo-alt', tone: '', label: 'Venue', value: SITE.contact.venue, href: '' },
    { icon: 'bi-telephone', tone: 'orange', label: 'Phone', value: SITE.contact.phone, href: SITE.contact.phone ? 'tel:' + SITE.contact.phone : '' },
    { icon: 'bi-whatsapp', tone: '', label: 'WhatsApp', value: SITE.contact.whatsapp, href: SITE.contact.whatsapp ? 'https://wa.me/91' + SITE.contact.whatsapp : '' },
    { icon: 'bi-envelope', tone: 'navy', label: 'Email', value: SITE.contact.email, href: SITE.contact.email ? 'mailto:' + SITE.contact.email : '' },
  ];
  protected readonly faq = [
    { q: 'Who can register?', a: `Any player aged ${SITE.registration.minAge} to ${SITE.registration.maxAge} can register. The committee reviews every application.` },
    { q: 'How do I know if I was approved?', a: 'Log in with your Player ID (or mobile number) and the password you set while registering to see your status.' },
    { q: 'What photo should I upload?', a: `A clear, recent face photo in JPG, PNG or WebP, up to ${SITE.registration.maxPhotoMb} MB. You can crop and straighten it on the form.` },
    { q: 'How does the auction work?', a: 'Approved players are put up one by one. Franchise owners bid from a fixed purse; the highest bid wins the player.' },
  ];
}
