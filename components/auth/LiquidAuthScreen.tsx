'use client';

import Image from 'next/image';
import { useState } from 'react';
import { Lock, Mail, Moon, Sun, User } from 'lucide-react';
import { AmbientBackdrop } from '@/components/glass/AmbientBackdrop';
import {
  registerWithEmail,
  signInWithEmail,
  signInWithGoogleUniversal,
} from '@/lib/firebase';

function mapAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password')) {
    return 'Email atau kata sandi salah.';
  }
  if (msg.includes('auth/user-not-found')) {
    return 'Akun dengan email tersebut belum terdaftar.';
  }
  if (msg.includes('auth/email-already-in-use')) {
    return 'Email ini sudah terdaftar. Silakan masuk.';
  }
  if (msg.includes('auth/weak-password')) {
    return 'Kata sandi minimal 6 karakter.';
  }
  if (msg.includes('auth/popup-closed-by-user')) {
    return 'Jendela login Google ditutup sebelum selesai.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    return 'Domain ini belum diizinkan di Firebase Authentication > Settings > Authorized domains.';
  }
  if (msg.includes('auth/operation-not-allowed')) {
    return 'Metode login ini belum diaktifkan di Firebase Console > Authentication > Sign-in method.';
  }
  return msg || 'Gagal masuk. Silakan coba lagi.';
}

export function LiquidAuthScreen({
  dark,
  onToggleTheme,
}: {
  dark: boolean;
  onToggleTheme: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogleUniversal();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else {
        await registerWithEmail(email, password, name);
      }
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4 py-10">
      <AmbientBackdrop />

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label="Ganti tema"
        className="liquid-glass-tile fixed right-5 top-5 flex h-10 w-10 items-center justify-center rounded-full text-slate-700 transition hover:scale-105 dark:text-slate-200"
      >
        {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>

      <div className="liquid-glass w-full max-w-md rounded-[32px] p-6 sm:p-8">
        <div className="flex flex-col items-center text-center">
          <div className="relative h-20 w-20 overflow-hidden rounded-[22px] shadow-[0_14px_30px_-8px_rgba(14,165,233,0.6)] ring-1 ring-white/60 dark:ring-white/20">
            <Image
              src="/prichie-logo.png"
              alt="Logo PriChie"
              fill
              sizes="80px"
              priority
              className="scale-[1.06] object-cover"
            />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            PriChie
          </h1>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            Keuangan pribadi Liquid Glass · Sinkron real-time Web & HP
          </p>
        </div>

        {/* Google Sign-In */}
        <button
          type="button"
          disabled={busy}
          onClick={handleGoogle}
          className="liquid-glass-tile mt-6 flex w-full items-center justify-center gap-2.5 rounded-full py-3 text-sm font-bold text-slate-800 transition hover:scale-[1.01] disabled:opacity-50 dark:text-white"
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
            />
          </svg>
          Masuk dengan Google
        </button>

        <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <span className="h-px flex-1 bg-slate-900/10 dark:bg-white/10" />
          atau pakai email
          <span className="h-px flex-1 bg-slate-900/10 dark:bg-white/10" />
        </div>

        {/* Mode Tabs */}
        <div className="liquid-glass-tile mb-4 grid grid-cols-2 rounded-full p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`rounded-full py-1.5 text-xs font-semibold transition ${
              mode === 'login'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-white/20 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`rounded-full py-1.5 text-xs font-semibold transition ${
              mode === 'register'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-white/20 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Daftar Baru
          </button>
        </div>

        {error && (
          <p className="mb-3 rounded-2xl bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300">
            {error}
          </p>
        )}

        <form onSubmit={handleEmailSubmit} className="space-y-3">
          {mode === 'register' && (
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nama panggilan"
                className="liquid-input pl-10"
              />
            </div>
          )}

          <div className="relative">
            <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Alamat email"
              className="liquid-input pl-10"
            />
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Kata sandi (min. 6 karakter)"
              className="liquid-input pl-10"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="liquid-button-primary w-full rounded-full py-2.5 text-sm font-bold disabled:opacity-50"
          >
            {busy
              ? 'Memproses...'
              : mode === 'login'
              ? 'Masuk ke PriChie'
              : 'Buat Akun PriChie'}
          </button>
        </form>
      </div>
    </div>
  );
}
