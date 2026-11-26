import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/**
 * Logged-in check (valid, unexpired JWT) plus optional role check:
 *   { path: 'teams', component: TeamComponent, canActivate: [AuthGuard], data: { roles: ['1'] } }
 * The API enforces the same roles, so this guard is for navigation only.
 */
export const AuthGuard: CanActivateFn = (route: ActivatedRouteSnapshot) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) {
    return router.createUrlTree(['/login']);
  }
  const roles = route.data?.['roles'] as string[] | undefined;
  if (roles?.length && !roles.includes(auth.role())) {
    return router.createUrlTree(['/dashboard']);
  }
  return true;
};

/** Sends an already logged-in user from the login page to the dashboard. */
export const LoginPageGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isLoggedIn() ? inject(Router).createUrlTree(['/dashboard']) : true;
};
