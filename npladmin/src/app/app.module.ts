import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { provideHttpClient, withInterceptors, withInterceptorsFromDi } from '@angular/common/http';
import { authInterceptor } from './services/auth.interceptor';
import { TitleStrategy } from '@angular/router';
import { BrandTitleStrategy } from './core/services/branding.service';
// import { FilterPlayersPipe } from './filter-players.pipe';

@NgModule({
  declarations: [
    AppComponent,
    // FilterPlayersPipe,
  ],
  imports: [BrowserModule, AppRoutingModule],
  providers: [provideHttpClient(withInterceptorsFromDi(), withInterceptors([authInterceptor])), { provide: TitleStrategy, useExisting: BrandTitleStrategy }],
  bootstrap: [AppComponent],
})
export class AppModule {}
