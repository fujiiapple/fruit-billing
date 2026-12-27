'use client';

import { useState } from 'react';
import { api } from '../lib/api-client';
import { brandAsset, type BrandColor } from '../lib/brand-theme';
import Icon from './Icon';

export type AuthUser = { id: string; email: string; name: string; role: 'user' | 'admin' };

export default function LoginScreen({
  color,
  dark,
  onAuthenticated,
}: {
  color: BrandColor;
  dark: boolean;
  onAuthenticated: (user: AuthUser) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api<{ user: AuthUser }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      setPassword('');
      onAuthenticated(result.user);
    } catch (err) {
      setError((err as Error).message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell auth-shell">
      <main className="auth-main">
        <div className="card stack auth-card">
          <div className="auth-brand">
            <img src={brandAsset(color, dark, 'mark.svg')} width="56" height="56" alt="" />
            <h1>Sign in</h1>
            <small>Use your account email and password to access billing.</small>
          </div>
          <form className="stack" onSubmit={e => void submit(e)}>
            <label>
              Email
              <input
                required
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="owner@example.com"
                value={email}
                onChange={e => setEmail(e.target.value)}
              />
            </label>
            <label>
              Password
              <div className="password-field">
                <input
                  required
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="secondary password-toggle"
                  onClick={() => setShowPassword(s => !s)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </label>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="primary" aria-busy={busy} disabled={busy}>
              <Icon name="lock" size={18} />
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
