import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { environment } from 'src/environments/environment';
import { AuthService } from './auth.service';

/**
 * Adds "Authorization: Bearer <token>" to NPL API calls.
 * A 401 from the API (expired / invalid token) ends the session and returns to the login page.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const isApi = req.url.startsWith(environment.apiUrl);
  const isLogin = req.url === `${environment.apiUrl}login`;
  const token = isApi && !isLogin ? auth.token() : null;

  const request = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;

  return next(request).pipe(
    catchError((err: HttpErrorResponse) => {
      if (isApi && !isLogin && err.status === 401) {
        auth.logout('expired');
      }
      return throwError(() => err);
    }),
  );
};
