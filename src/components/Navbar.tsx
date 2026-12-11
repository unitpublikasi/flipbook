import React from 'react';
import { useAuth } from '../context/AuthContext';
import { navigate } from '../lib/router';

interface NavbarProps {
  currentPath: string;
}

export function Navbar({ currentPath }: NavbarProps) {
  const { user, logout } = useAuth();

  const handleLink = (e: React.MouseEvent, to: string) => {
    e.preventDefault();
    if (to.startsWith('/#')) {
      const targetId = to.slice(2);
      if (currentPath !== '/') {
        navigate('/');
        setTimeout(() => {
          document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
        }, 120);
      } else {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth' });
      }
      return;
    }
    navigate(to);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <a
          href="/"
          onClick={(e) => handleLink(e, '/')}
          className="font-display text-xl font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0"
        >
          Lembar
        </a>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav aria-label="Navigasi utama" className="hidden md:flex items-center gap-7 text-sm font-medium text-neutral-600">
          <a
            href="/"
            onClick={(e) => handleLink(e, '/')}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-neutral-950 ${
              currentPath === '/' ? 'text-neutral-950 underline underline-offset-8 decoration-blue-700 decoration-2' : ''
            }`}
          >
            Beranda
          </a>
          <a
            href="/#contoh"
            onClick={(e) => handleLink(e, '/#contoh')}
            className="whitespace-nowrap shrink-0 py-1 transition-colors hover:text-neutral-950"
          >
            Contoh
          </a>
          <a
            href="/dashboard"
            onClick={(e) => handleLink(e, '/dashboard')}
            className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-neutral-950 ${
              currentPath.startsWith('/dashboard') || currentPath.startsWith('/edit/')
                ? 'text-neutral-950 underline underline-offset-8 decoration-blue-700 decoration-2'
                : ''
            }`}
          >
            Dashboard
          </a>
          <a
            href="/#cara-kerja"
            onClick={(e) => handleLink(e, '/#cara-kerja')}
            className="whitespace-nowrap shrink-0 py-1 transition-colors hover:text-neutral-950"
          >
            Panduan
          </a>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => {
                if (currentPath === '/dashboard') {
                  logout();
                  navigate('/');
                } else {
                  navigate('/dashboard');
                }
              }}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              {currentPath === '/dashboard' ? 'Keluar' : 'Dashboard Saya'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/masuk')}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
            >
              Masuk
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
