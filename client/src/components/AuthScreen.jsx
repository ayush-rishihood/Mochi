import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, Users, Flame, Clock, Palette, Check, AlertCircle } from 'lucide-react';
import { studyApi } from '../services/studyApi';
import { JAPANESE_AVATARS } from '../utils/avatars';

export function OnboardingModal({ user, onComplete, onLogout }) {
  const [username, setUsername] = useState(user?.username || '');
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [avatarId, setAvatarId] = useState(user?.avatarId || 'avatar-01');
  const [useGooglePicture, setUseGooglePicture] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onComplete({ username, displayName, avatarId, useGooglePicture });
    } catch (err) {
      setError(err.message || 'Could not complete setup');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative z-10">
      <div className="surface-elevated rounded-3xl w-full max-w-lg p-6 sm:p-8 space-y-6">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
            Welcome to Mochi
          </span>
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] mt-1">
            Set up your study profile
          </h1>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Choose a unique username and a Japanese-inspired avatar. You can change this anytime.
          </p>
        </div>

        {error && (
          <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-500 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Display Name
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                Unique Username
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border)] text-sm text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Choose your Avatar
              </label>
              {user?.googlePictureUrl && (
                <button
                  type="button"
                  onClick={() => setUseGooglePicture((v) => !v)}
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg border transition ${
                    useGooglePicture
                      ? 'bg-[var(--accent-soft)] border-[var(--border-strong)] text-[var(--accent)]'
                      : 'border-[var(--border)] text-[var(--text-muted)]'
                  }`}
                >
                  {useGooglePicture ? 'Using Google Photo ✓' : 'Use Google Photo instead'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-5 gap-2.5">
              {JAPANESE_AVATARS.map((av) => {
                const selected = !useGooglePicture && avatarId === av.id;
                return (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => {
                      setUseGooglePicture(false);
                      setAvatarId(av.id);
                    }}
                    title={av.name}
                    className={`relative rounded-2xl p-1.5 border transition flex flex-col items-center gap-1 ${
                      selected
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/25'
                        : 'border-[var(--border)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <img src={av.url} alt={av.name} className="w-11 h-11 rounded-full" />
                    {selected && (
                      <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-fg)] flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={onLogout}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Sign out
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-6 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] text-sm font-semibold transition disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Enter The Library'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function AuthScreen({ auth, theme, onToggleTheme }) {
  const [googleClientId, setGoogleClientId] = useState(
    () => import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const googleBtnRef = useRef(null);

  useEffect(() => {
    if (googleClientId) return;
    studyApi
      .getAuthConfig()
      .then((cfg) => {
        if (cfg?.googleClientId) setGoogleClientId(cfg.googleClientId);
      })
      .catch(() => {});
  }, [googleClientId]);

  useEffect(() => {
    if (!googleClientId || !googleBtnRef.current) return;

    const initGsi = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return false;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response) => {
          if (!response?.credential) return;
          setBusy(true);
          setError('');
          try {
            await auth.loginWithGoogle(response.credential);
          } catch (err) {
            setError(err.message || 'Google sign-in failed');
          } finally {
            setBusy(false);
          }
        },
      });
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: theme === 'crimson' ? 'filled_black' : 'outline',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        width: 320,
      });
      return true;
    };

    if (!initGsi()) {
      const id = setInterval(() => {
        if (initGsi()) clearInterval(id);
      }, 300);
      return () => clearInterval(id);
    }
  }, [googleClientId, theme, auth]);

  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-10 relative z-10">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left: Product Storytelling */}
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full surface-card text-xs font-medium text-[var(--accent)]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Social Study &amp; Accountability</span>
          </div>

          <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[var(--text-primary)] leading-[1.1]">
            Make studying a consistent{' '}
            <span className="text-[var(--accent)] italic">social habit.</span>
          </h1>

          <p className="text-base text-[var(--text-secondary)] leading-relaxed max-w-xl">
            Enter a calm digital library where friends study together, track verified focus hours,
            chat in real time, and build daily streaks—even offline.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              { icon: Users, label: 'Live Library Presence', sub: 'Study alongside friends' },
              { icon: Flame, label: 'Verified Streaks', sub: 'Timestamps never faked' },
              { icon: Clock, label: 'PiP & Soundscapes', sub: 'Float timer anywhere' },
              { icon: Palette, label: 'Dual Aesthetics', sub: 'Sakura & Crimson Dark' },
            ].map((item) => (
              <div key={item.label} className="surface-card rounded-2xl p-3.5">
                <item.icon className="w-4 h-4 text-[var(--accent)] mb-1.5" />
                <div className="text-sm font-semibold text-[var(--text-primary)]">{item.label}</div>
                <div className="text-xs text-[var(--text-muted)] mt-0.5">{item.sub}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Google-Only Auth Card */}
        <div className="lg:col-span-6">
          <div className="surface-elevated rounded-3xl p-6 sm:p-8 max-w-md mx-auto space-y-6">
            <div>
              <h2 className="text-xl font-bold text-[var(--text-primary)]">
                Continue with Google
              </h2>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                One-tap Google sign-in. Your study timer and history work offline too.
              </p>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-500 font-medium">
                {error}
              </div>
            )}

            {googleClientId ? (
              <div className="space-y-4">
                <div className="flex justify-center py-2" ref={googleBtnRef} />
                {busy && (
                  <p className="text-center text-xs text-[var(--text-muted)]">
                    Verifying your Google account...
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--bg-subtle)] border border-[var(--border)] p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--warning)]">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Google OAuth Client ID Required</span>
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Set <code className="px-1 py-0.5 rounded bg-[var(--bg-elevated)]">VITE_GOOGLE_CLIENT_ID</code> and{' '}
                  <code className="px-1 py-0.5 rounded bg-[var(--bg-elevated)]">GOOGLE_CLIENT_ID</code> in your{' '}
                  <code className="px-1 py-0.5 rounded bg-[var(--bg-elevated)]">.env</code> file, then restart the server.
                </p>
              </div>
            )}

            <div className="pt-4 border-t border-[var(--border)] flex items-center justify-between text-xs text-[var(--text-muted)]">
              <span>Theme: {theme === 'sakura' ? 'Cherry Blossom' : 'Crimson Dark'}</span>
              <button
                type="button"
                onClick={onToggleTheme}
                className="text-[var(--accent)] font-medium hover:underline"
              >
                Switch theme
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
