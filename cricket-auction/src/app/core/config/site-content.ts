/**
 * Editable site content and league settings for the public website.
 * Replace the placeholder text (marked "TODO") with the league's real details.
 */
export const SITE = {
  shortName: 'NPL',
  /** Brand shown in the header, footer, page titles and badges. */
  brand: 'NPL 6',
  name: 'Narendrapur Prativa League',
  season: 'Season 5',
  year: 2026,
  tagline: 'Where local talent becomes league legend.',
  intro:
    'NPL brings the best cricketers of the region together for a season of competitive, ' +
    'professionally run T20 cricket — from open player registration to a live auction and the final.',

  /** Optional hero photo, e.g. 'assets/img/hero.jpg'. Leave empty to use the navy pitch design. */
  heroImage: '',

  registration: {
    open: true,
    /** Minimum player age on the day of registration. */
    minAge: 15,
    maxAge: 60,
    /** Largest photo a player may pick (before cropping and compression). */
    maxPhotoMb: 10,
    photoTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'],
    /** The cropped photo is saved as a square JPEG of this size, compressed to stay under uploadMaxKb. */
    photoOutputPx: 600,
    uploadMaxKb: 900,
    /** Season whose records a returning player can look up (heading of the Previous Performance section). */
    previousSeasonLabel: 'NPL 2026',
  },

  /** Key dates shown on the home page. TODO: replace with real dates. */
  timeline: [
    { label: 'Registration opens', date: 'To be announced', icon: 'bi-pencil-square' },
    { label: 'Player shortlist', date: 'To be announced', icon: 'bi-list-check' },
    { label: 'Player auction', date: 'To be announced', icon: 'bi-hammer' },
    { label: 'Season kick-off', date: 'To be announced', icon: 'bi-trophy' },
  ],

  /** TODO: replace with the organising committee's real contact details. */
  contact: {
    venue: 'Venue address to be announced',
    email: '',
    phone: '',
    whatsapp: '',
    hours: 'Mon – Sat, 10:00 – 18:00',
  },

  social: [] as { label: string; icon: string; url: string }[],
};
