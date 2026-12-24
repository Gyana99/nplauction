import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from 'src/environments/environment';
import { Branding } from './branding.service';
import { LiveFeed, pingChannel } from './live-feed';

export type SlideType = 'welcome' | 'organisers' | 'teams' | 'announcement' | 'live';
export interface PresentationSlide { key: string; type: SlideType; page: number; pages: number; ids: number[] }
export interface PresentationOrganiser { id: number; name: string; designation: string; photo: string | null }
export interface PresentationTeam {
  id: number; name: string; short: string | null; logo: string | null; owner: string | null; ownerPhoto: string | null;
  ownerDesignation: string | null; tagline: string | null; color: string | null;
}
/** GET /public/presentation: slide list, current slide and content. Contains nothing private. */
export interface PresentationState {
  version: number;
  slide: string;
  slides: PresentationSlide[];
  paused: boolean;
  autoPlay: boolean;
  slideSeconds: number;
  branding: Branding;
  season: { name: string | null; year: number | null };
  welcome: { title: string; message: string };
  announcement: { heading: string; message: string; background: string | null; organisers: boolean; teams: boolean };
  organisers: PresentationOrganiser[];
  teams: PresentationTeam[];
}
export type PresentationFlag = 'show_welcome' | 'show_organisers' | 'show_teams' | 'show_announcement' | 'announce_organisers' | 'announce_teams' | 'auto_play';
export type PresentationText = 'auction_title' | 'welcome_message' | 'announcement_heading' | 'announcement_message';
export type PresentationSettings = Record<PresentationFlag, boolean> & Record<PresentationText, string> & { slide_seconds: number; background_image: string | null };
export type PresentationAction = 'next' | 'prev' | 'first' | 'live' | 'goto' | 'pause' | 'resume' | 'reset';
export interface PresentationResult { status: boolean; data: PresentationState; settings: PresentationSettings }

export const PRESENTATION_CHANNEL = 'npl-presentation';
/** Set on requests from the big screen: an expired login there must not replace the screen with the login page. */
export const KEEP_PAGE = new HttpContextToken<boolean>(() => false);

/** Screen side: follows the presentation in real time. */
@Injectable()
export class PresentationFeed extends LiveFeed<PresentationState> {
  protected readonly stateUrl = 'public/presentation';
  protected readonly streamUrl = 'public/presentation/stream';
  protected readonly channelName = PRESENTATION_CHANNEL;
}

/** Controller side (organiser, auction manager). Every change pings the screens in this browser; others get the stream. */
@Injectable({ providedIn: 'root' })
export class PresentationApiService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}presentation`;

  get(): Observable<PresentationResult> { return this.http.get<PresentationResult>(this.url); }

  control(action: PresentationAction, slide?: string, keepPage = false): Observable<PresentationResult> {
    return this.http.post<PresentationResult>(`${this.url}/control`, { action, slide }, { context: new HttpContext().set(KEEP_PAGE, keepPage) }).pipe(tap(() => pingChannel(PRESENTATION_CHANNEL)));
  }

  save(changes: Partial<PresentationSettings> & { remove_background?: boolean }): Observable<PresentationResult> {
    return this.http.post<PresentationResult>(`${this.url}/settings`, changes).pipe(tap(() => pingChannel(PRESENTATION_CHANNEL)));
  }
}
