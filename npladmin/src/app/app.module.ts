import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { provideHttpClient, withInterceptors, withInterceptorsFromDi } from '@angular/common/http';
import { authInterceptor } from './services/auth.interceptor';
// import { FilterPlayersPipe } from './filter-players.pipe';

@NgModule({
  declarations: [
    AppComponent,
    // FilterPlayersPipe,
  ],
  imports: [BrowserModule, AppRoutingModule],
  providers: [provideHttpClient(withInterceptorsFromDi(), withInterceptors([authInterceptor]))],
  bootstrap: [AppComponent],
})
export class AppModule {}
