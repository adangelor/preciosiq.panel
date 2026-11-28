import { Component, inject, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth';
import { destinoSeguro } from '../../core/destino';
import { BackLinkComponent } from '../../layout/back-link/back-link';
import { AuthLayoutComponent } from '../../layout/auth-layout/auth-layout';

// Login estandar (E-Auth, 15-ago-2026) -- alta con email + contraseña, alternativa al
// alta inline que ya hacia StartOtp (OTP crea el ApplicationUser si el mail no existia).
// Termina en el mismo lugar que login/OTP/Google: sesion iniciada -> /alta (ahi se crea
// el BusinessAccount sobre este usuario, un paso aparte, igual que con OTP/Google).
@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, BackLinkComponent, AuthLayoutComponent],
  templateUrl: './register.html',
  styleUrl: './register.scss',
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  // BP-365 (28-nov-2026) -- quien llega desde una invitación sin cuenta vuelve a /invitacion/:token después de
  // registrarse. Antes iba siempre a /alta y terminaba creando un comercio nuevo en vez de sumarse al que lo invitó.
  protected readonly volverA = destinoSeguro(inject(ActivatedRoute).snapshot.queryParamMap.get('returnUrl'));

  protected readonly submitting = signal(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    firstName: [''],
    lastName: [''],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    const { email, password, firstName, lastName } = this.form.getRawValue();
    this.authService
      .register({ email, password, firstName: firstName || undefined, lastName: lastName || undefined })
      .subscribe({
        next: () => {
          this.submitting.set(false);
          this.router.navigateByUrl(this.volverA ?? '/alta');
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMessage.set(err?.error?.error ?? 'No pudimos crear tu cuenta. Probá de nuevo.');
        },
      });
  }
}
