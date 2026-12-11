import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Lock, X } from 'lucide-react';
import { FlipbookViewer } from '../components/FlipbookViewer';
import { ShareModal } from '../components/ShareModal';
import { useAuth } from '../context/AuthContext';
import { destroyPdfDocument, openPdfDocumentFromUrl } from '../lib/pdfEngine';
import { navigate } from '../lib/router';
import { Flipbook, Hotspot } from '../types';

interface PublicReaderPageProps {
  slug: string;
  embedMode?: boolean;
}

export function PublicReaderPage({ slug, embedMode = false }: PublicReaderPageProps) {
  const { user, token } = useAuth();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockToken, setUnlockToken] = useState<string | null>(null);

  const [flipbook, setFlipbook] = useState<Flipbook | null>(null);
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pageDims, setPageDims] = useState<{ width: number; height: number }>({ width: 595, height: 842 });

  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportSent, setReportSent] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const anonSessionRef = useRef<string>(
    `ses-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`,
  );

  const loadPdfBinary = useCallback(
    async (targetSlug: string, activeUnlockToken: string | null) => {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      if (activeUnlockToken) headers['X-Unlock-Token'] = activeUnlockToken;

      const doc = await openPdfDocumentFromUrl(`/api/b/${targetSlug}/pdf`, headers);
      const firstPage = await doc.getPage(1);
      const vp = firstPage.getViewport({ scale: 1 });
      setPageDims({ width: vp.width, height: vp.height });
      setPdfDoc(doc);
    },
    [token],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setErrorMsg(null);
    setPdfDoc(null);

    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (unlockToken) headers['X-Unlock-Token'] = unlockToken;

    fetch(`/api/b/${encodeURIComponent(slug)}`, { headers })
      .then(async (res) => {
        const data = (await res.json()) as {
          locked?: boolean;
          flipbook?: Flipbook;
          hotspots?: Hotspot[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error || 'Flipbook tidak tersedia.');
        return data;
      })
      .then(async (data) => {
        if (cancelled) return;
        setFlipbook(data.flipbook || null);
        setHotspots(data.hotspots || []);
        if (data.locked) {
          setLocked(true);
          setLoading(false);
          return;
        }
        setLocked(false);
        await loadPdfBinary(slug, unlockToken);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat flipbook.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slug, token, unlockToken, loadPdfBinary]);

  useEffect(() => {
    return () => {
      if (pdfDoc) {
        void destroyPdfDocument(pdfDoc);
      }
    };
  }, [pdfDoc]);

  // Record initial view of page 1 once unlocked & loaded
  const recordPageView = useCallback(
    (pageNumber: number) => {
      if (!flipbook || locked) return;
      void fetch(`/api/b/${encodeURIComponent(slug)}/view`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          halaman: pageNumber,
          sesi_anonim: anonSessionRef.current,
        }),
      }).catch(() => {
        // ignore analytics error
      });
    },
    [flipbook, locked, slug],
  );

  useEffect(() => {
    if (pdfDoc && flipbook && !locked) {
      recordPageView(1);
    }
  }, [pdfDoc, flipbook, locked, recordPageView]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    setUnlocking(true);
    try {
      const res = await fetch(`/api/b/${encodeURIComponent(slug)}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = (await res.json()) as {
        unlockToken?: string;
        flipbook?: Flipbook;
        hotspots?: Hotspot[];
        error?: string;
      };
      if (!res.ok || !data.unlockToken) {
        throw new Error(data.error || 'Password salah.');
      }
      setUnlockToken(data.unlockToken);
      if (data.flipbook) setFlipbook(data.flipbook);
      if (data.hotspots) setHotspots(data.hotspots);
      setLocked(false);
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Gagal membuka kunci.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportError(null);
    try {
      const res = await fetch(`/api/b/${encodeURIComponent(slug)}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alasan: reportReason }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal mengirim laporan.');
      setReportSent(true);
      setReportReason('');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Gagal mengirim laporan.');
    }
  };

  if (loading) {
    return (
      <div className="flex h-[calc(100vh-4rem)] items-center justify-center bg-neutral-900 text-white">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
          <p className="mt-3 text-sm text-neutral-300">Memuat dokumen flipbook...</p>
        </div>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col items-center justify-center px-4 text-center">
        <div className="w-full rounded-xl border border-neutral-200 bg-white p-8">
          <h1 className="font-display text-xl font-semibold text-neutral-900">Flipbook Tidak Dapat Dibuka</h1>
          <p className="mt-2 text-sm text-neutral-600">{errorMsg}</p>
          {!embedMode && (
            <button
              type="button"
              onClick={() => navigate('/')}
              className="mt-6 h-10 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800"
            >
              Kembali ke Beranda
            </button>
          )}
        </div>
      </div>
    );
  }

  if (locked && flipbook) {
    return (
      <div className="flex min-h-[calc(100vh-4rem)] items-center justify-center bg-neutral-900 px-4 py-12">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm rounded-xl border border-neutral-200 bg-white p-6 text-neutral-900 shadow-2xl"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
            <Lock className="h-5 w-5" />
          </div>
          <h1 className="mt-4 font-display text-xl font-semibold text-neutral-950">{flipbook.judul}</h1>
          <p className="mt-1.5 text-xs text-neutral-600">
            Dokumen ini dilindungi password oleh pemiliknya. Masukkan password untuk membaca.
          </p>

          <input
            type="password"
            required
            autoFocus
            value={passwordInput}
            onChange={(e) => setPasswordInput(e.target.value)}
            placeholder="Masukkan password flipbook"
            className="mt-4 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
          />

          {unlockError && (
            <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {unlockError}
            </div>
          )}

          <button
            type="submit"
            disabled={unlocking}
            className="mt-4 h-10 w-full rounded-lg bg-blue-700 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {unlocking ? 'Memeriksa...' : 'Buka Dokumen'}
          </button>
        </form>
      </div>
    );
  }

  if (!pdfDoc || !flipbook) return null;

  const isOwner = Boolean(user && user.id === flipbook.pemilik_id);

  const handleDownloadOriginal = async () => {
    if (!flipbook) return;
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (unlockToken) headers['X-Unlock-Token'] = unlockToken;

    const res = await fetch(`/api/b/${encodeURIComponent(slug)}/pdf`, { headers });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${flipbook.slug || 'dokumen'}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <>
      <FlipbookViewer
        pdfDoc={pdfDoc}
        judul={flipbook.judul}
        pageWidth={pageDims.width}
        pageHeight={pageDims.height}
        theme={flipbook.tema}
        hotspots={hotspots}
        embedMode={embedMode}
        onPageChange={recordPageView}
        onBack={!embedMode ? () => navigate('/') : undefined}
        onEdit={isOwner && !embedMode ? () => navigate(`/edit/${flipbook.id}`) : undefined}
        onShare={!embedMode ? () => setShareOpen(true) : undefined}
        onReport={!embedMode ? () => setReportOpen(true) : undefined}
        onDownload={handleDownloadOriginal}
      />

      <ShareModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        slug={flipbook.slug}
        judul={flipbook.judul}
      />

      {reportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 text-neutral-900 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <h2 className="font-display text-lg font-semibold">Laporkan Konten</h2>
              <button
                type="button"
                onClick={() => {
                  setReportOpen(false);
                  setReportSent(false);
                }}
                aria-label="Tutup"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {reportSent ? (
              <div className="mt-4 space-y-4">
                <p className="text-sm text-neutral-700">
                  Terima kasih. Laporan Anda telah diterima dan akan ditinjau oleh tim moderator Lembar.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setReportOpen(false);
                    setReportSent(false);
                  }}
                  className="h-10 w-full rounded-lg bg-blue-700 text-sm font-medium text-white"
                >
                  Tutup
                </button>
              </div>
            ) : (
              <form onSubmit={handleReportSubmit} className="mt-4 space-y-4">
                <p className="text-xs text-neutral-600">
                  Laporkan dokumen ini jika mengandung konten ilegal, pelanggaran hak cipta, atau penyalahgunaan.
                </p>
                <textarea
                  required
                  minLength={8}
                  rows={3}
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Tuliskan alasan laporan secara singkat..."
                  className="w-full rounded-lg border border-neutral-300 p-3 text-sm focus:border-blue-600 focus:outline-none"
                />
                {reportError && (
                  <p className="text-xs font-medium text-red-700">{reportError}</p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setReportOpen(false)}
                    className="h-10 rounded-lg border border-neutral-300 px-4 text-sm font-medium text-neutral-700"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="h-10 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700"
                  >
                    Kirim Laporan
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
