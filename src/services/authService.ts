import { AdminUser } from '../types';
import { api, ApiError, AUTH_TOKEN_KEY } from './api';

const ADMIN_SESSION_KEY = 'artecrafts_admin_session';

// Reads the expiry from the token so the UI can drop an expired session.
// This is only for convenience: the server verifies the token's signature on every request.
function tokenExpiresAt(token: string): number {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload));
    return typeof exp === 'number' ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

export class AuthService {
  static getToken(): string | null {
    try {
      const token = localStorage.getItem(AUTH_TOKEN_KEY);
      if (!token) return null;
      if (tokenExpiresAt(token) <= Date.now()) {
        this.logout();
        return null;
      }
      return token;
    } catch {
      return null;
    }
  }

  static getSession(): AdminUser | null {
    if (!this.getToken()) return null;
    try {
      const stored = localStorage.getItem(ADMIN_SESSION_KEY);
      return stored ? (JSON.parse(stored) as AdminUser) : null;
    } catch {
      return null;
    }
  }

  static getCurrentUser(): AdminUser | null {
    return this.getSession();
  }

  static isAuthenticated(): boolean {
    return !!this.getSession();
  }

  static async login(
    email: string,
    password: string
  ): Promise<{ success: boolean; user?: AdminUser; error?: string }> {
    const cleanEmail = email.trim();
    if (!cleanEmail) return { success: false, error: 'Por favor ingresa tu correo.' };
    if (!password) return { success: false, error: 'Por favor ingresa tu contraseña.' };

    try {
      const { token, user } = await api.login(cleanEmail, password);
      localStorage.setItem(AUTH_TOKEN_KEY, token);
      localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(user));
      return { success: true, user };
    } catch (error) {
      if (error instanceof ApiError) {
        return { success: false, error: error.message };
      }
      return { success: false, error: 'No se pudo conectar con el servidor. Inténtalo de nuevo.' };
    }
  }

  static logout(): void {
    try {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(ADMIN_SESSION_KEY);
    } catch (e) {
      console.warn('Could not remove session', e);
    }
  }
}
