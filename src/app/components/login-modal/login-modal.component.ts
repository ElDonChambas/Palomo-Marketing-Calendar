import { Component, effect, inject, input, output, signal } from '@angular/core';
import { AUTH_SERVICE } from '../../services/auth.service';

@Component({
  selector: 'app-login-modal',
  standalone: true,
  templateUrl: './login-modal.component.html',
})
export class LoginModalComponent {
  private readonly authService = inject(AUTH_SERVICE);

  readonly isOpen = input<boolean>(false);
  readonly closed = output<void>();

  readonly email = signal<string>('');
  readonly password = signal<string>('');
  readonly errorMessage = signal<string | null>(null);
  readonly isSubmitting = signal<boolean>(false);

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        this.errorMessage.set(null);
      }
    });
  }

  closeModal(): void {
    if (this.isSubmitting()) {
      return;
    }
    this.errorMessage.set(null);
    this.closed.emit();
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.isSubmitting()) {
      return;
    }

    const emailVal = this.email().trim();
    const passwordVal = this.password();

    if (!emailVal || !passwordVal) {
      this.errorMessage.set('Please enter both your email address and password.');
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);

    try {
      const result = await this.authService.login(emailVal, passwordVal);
      if (!result.ok) {
        this.errorMessage.set(result.error ?? 'Invalid email or password.');
        return;
      }
      this.password.set('');
      this.closed.emit();
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
