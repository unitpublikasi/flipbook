import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { navigate } from '../lib/router';
import { UserProfile } from '../types';

export function AuthPage() {
  const { user, authLoading, setAuthSession, localPdf } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [nama, setNama] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const searchParams = new URLSearchParams(window.location.search);
  const nextPath = searchParams.get('next') || (localPdf ? '/baca' : '/dashboard');

  useEffect(() => {
    if (!authLoading && user) {
      navigate(nextPath);
    }
  }, [authLoading, user, nextPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { email, password } : { nama, email, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { user?: UserProfile; token?: string; error?: string };
      if (!res.ok || !data.user || !data.token) {
        throw new Error(data.error || 'Autentikasi gagal.');
      }

      setAuthSession(data.user, data.token);
      navigate(nextPath);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center px-4 py-12">
      <div className="rounded-xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-xs">
        <h1 className="font-display text-2xl font-semibold text-neutral-950">
          {mode === 'login' ? 'Masuk ke Lembar' : 'Buat Akun Gratis'}
        </h1>
        <p className="mt-1.5 text-sm text-neutral-600">
          {localPdf
            ? `Masuk untuk menyimpan dan membagikan "${localPdf.judul}".`
            : 'Simpan flipbook Anda, sesuaikan tema, dan pantau statistik pembaca.'}
        </p>

        {/* Segmented Mode Tabs */}
        <div className="mt-6 grid grid-cols-2 gap-1 rounded-lg bg-neutral-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-md text-xs font-semibold transition-colors ${
              mode === 'login' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Masuk
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={`h-9 rounded-md text-xs font-semibold transition-colors ${
              mode === 'register' ? 'bg-white text-neutral-950 shadow-xs' : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Daftar Baru
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {mode === 'register' && (
            <div>
              <label htmlFor="auth-nama" className="block text-sm font-medium text-neutral-800">
                Nama Lengkap atau Instansi
              </label>
              <input
                id="auth-nama"
                type="text"
                required
                minLength={2}
                value={nama}
                onChange={(e) => setNama(e.target.value)}
                placeholder="Contoh: SMAN 1 Nusantara"
                className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-sm font-medium text-neutral-800">
              Alamat Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@sekolah.sch.id"
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="auth-pass" className="block text-sm font-medium text-neutral-800">
              Kata Sandi
            </label>
            <input
              id="auth-pass"
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimal 6 karakter"
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-800">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="h-11 w-full rounded-lg bg-blue-700 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50"
          >
            {loading ? 'Memproses...' : mode === 'login' ? 'Masuk Sekarang' : 'Daftar & Masuk'}
          </button>
        </form>
      </div>
    </div>
  );
}
