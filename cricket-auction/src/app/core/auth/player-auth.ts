import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PlayerAuthService } from '../services/player-auth.service';

/** Adds the player's Bearer token to /player/* API calls (except login); a 401 ends the session. */
export const playerAuthInterceptor: HttpInterceptorFn = (req, next) => {
  const isPlayerApi = req.url.startsWith(`${environment.apiUrl}player/`) && !req.url.endsWith('/player/login');
  if (!isPlayerApi) return next(req);

  const auth = inject(PlayerAuthService);
  const token = auth.token();
  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(request).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401) auth.logout(true);
      return throwError(() => err);
    }),
  );
};

/** Only logged-in players may open the page. */
export const playerGuard: CanActivateFn = () => {
  const auth = inject(PlayerAuthService);
  return auth.token() ? true : inject(Router).createUrlTree(['/login']);
};
