/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { Navbar } from './components/Navbar';
import { AuthProvider } from './context/AuthContext';
import { useLocationPath } from './lib/router';
import { AdminPage } from './pages/AdminPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { EditFlipbookPage } from './pages/EditFlipbookPage';
import { HomePage } from './pages/HomePage';
import { LegalPage } from './pages/LegalPage';
import { LocalReaderPage } from './pages/LocalReaderPage';
import { PublicReaderPage } from './pages/PublicReaderPage';

function AppRouter() {
  const pathname = useLocationPath();
  const isEmbed = pathname.startsWith('/embed/');
  const hideSiteNavbar = isEmbed || pathname.startsWith('/b/');

  let pageContent: React.ReactNode = <HomePage />;

  if (pathname === '/' || pathname === '') {
    pageContent = <HomePage />;
  } else if (pathname === '/baca') {
    pageContent = <LocalReaderPage />;
  } else if (pathname === '/masuk') {
    pageContent = <AuthPage />;
  } else if (pathname === '/dashboard') {
    pageContent = <DashboardPage />;
  } else if (pathname.startsWith('/edit/')) {
    const id = decodeURIComponent(pathname.slice('/edit/'.length));
    pageContent = <EditFlipbookPage flipbookId={id} />;
  } else if (pathname.startsWith('/b/')) {
    const slug = decodeURIComponent(pathname.slice('/b/'.length));
    pageContent = <PublicReaderPage slug={slug} />;
  } else if (pathname.startsWith('/embed/')) {
    const slug = decodeURIComponent(pathname.slice('/embed/'.length));
    pageContent = <PublicReaderPage slug={slug} embedMode />;
  } else if (pathname === '/admin') {
    pageContent = <AdminPage />;
  } else if (pathname === '/privasi') {
    pageContent = <LegalPage docType="privasi" />;
  } else if (pathname === '/ketentuan') {
    pageContent = <LegalPage docType="ketentuan" />;
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      {!hideSiteNavbar && <Navbar currentPath={pathname} />}
      <main>{pageContent}</main>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppRouter />
    </AuthProvider>
  );
}
