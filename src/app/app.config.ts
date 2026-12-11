import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { provideNativeDateAdapter } from '@angular/material/core';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { AuthService } from './core/services/auth.service';
import { ProjectStoreService } from './core/services/project-store.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideRouter(routes),
    provideNativeDateAdapter(),
    provideAppInitializer(async () => {
      const auth = inject(AuthService);
      const store = inject(ProjectStoreService);
      await auth.restoreSession();
      if (auth.isAuthenticated()) {
        await store.initialize();
      }
    }),
  ],
};
