import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Edit3,
  ExternalLink,
  FileUp,
  Lock,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { ShareModal } from '../components/ShareModal';
import { useAuth } from '../context/AuthContext';
import { validateAndInspectPdf } from '../lib/pdfEngine';
import { navigate } from '../lib/router';
import { Flipbook, FlipbookVisibility } from '../types';

export function DashboardPage() {
  const { user, authLoading, apiFetch } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [flipbooks, setFlipbooks] = useState<Flipbook[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [visFilter, setVisFilter] = useState<'semua' | FlipbookVisibility>('semua');

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [editingTitleId, setEditingTitleId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [editingSlugId, setEditingSlugId] = useState<string | null>(null);
  const [draftSlug, setDraftSlug] = useState('');
  const [shareTarget, setShareTarget] = useState<Flipbook | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Flipbook | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchFlipbooks = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/flipbooks');
      const data = (await res.json()) as { flipbooks?: Flipbook[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Gagal memuat daftar flipbook.');
      setFlipbooks(data.flipbooks || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Terjadi kesalahan.');
    } finally {
      setLoading(false);
    }
  }, [user, apiFetch]);

  useEffect(() => {
    if (authLoading) return;
    if (user) {
      void fetchFlipbooks();
    } else {
      setLoading(false);
    }
  }, [authLoading, user, fetchFlipbooks]);

  const handleUploadNew = async (file: File | undefined) => {
    if (!file || !user) return;
    setUploadError(null);
    setUploading(true);
    try {
      const inspected = await validateAndInspectPdf(file);

      const reqUpload = await apiFetch('/api/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ size: inspected.bytes.byteLength }),
      });
      const uploadMeta = (await reqUpload.json()) as {
        uploadUrl?: string;
        fileKey?: string;
        uploadToken?: string;
        error?: string;
      };
      if (!reqUpload.ok || !uploadMeta.uploadUrl || !uploadMeta.uploadToken || !uploadMeta.fileKey) {
        throw new Error(uploadMeta.error || 'Gagal meminta URL unggah.');
      }

      const putRes = await apiFetch(uploadMeta.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/pdf',
          'X-Upload-Token': uploadMeta.uploadToken,
        },
        body: new Blob([inspected.bytes.slice()], { type: 'application/pdf' }),
      });
      if (!putRes.ok) {
        const putErr = (await putRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(putErr.error || 'Gagal mengunggah file PDF.');
      }

      const createRes = await apiFetch('/api/flipbooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          judul: inspected.judul,
          file_key: uploadMeta.fileKey,
          jumlah_halaman: inspected.numPages,
          visibilitas: 'publik',
        }),
      });
      const created = (await createRes.json()) as { flipbook?: Flipbook; error?: string };
      if (!createRes.ok || !created.flipbook) {
        throw new Error(created.error || 'Gagal membuat flipbook.');
      }

      await fetchFlipbooks();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah PDF.');
    } finally {
      setUploading(false);
    }
  };

  const handleSaveTitle = async (id: string) => {
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    try {
      const res = await apiFetch(`/api/flipbooks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ judul: trimmed }),
      });
      const data = (await res.json()) as { flipbook?: Flipbook; error?: string };
      if (!res.ok || !data.flipbook) {
        throw new Error(data.error || 'Gagal memperbarui judul.');
      }
      setFlipbooks((prev) => prev.map((f) => (f.id === id ? data.flipbook! : f)));
      setEditingTitleId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui judul.');
    }
  };

  const handleSaveSlug = async (id: string) => {
    const cleaned = draftSlug
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (cleaned.length < 3) {
      setErrorMsg('URL kustom minimal 3 karakter (huruf, angka, atau tanda hubung).');
      return;
    }
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/api/flipbooks/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: cleaned }),
      });
      const data = (await res.json()) as { flipbook?: Flipbook; error?: string };
      if (!res.ok || !data.flipbook) {
        throw new Error(data.error || 'Gagal memperbarui URL kustom.');
      }
      setFlipbooks((prev) => prev.map((f) => (f.id === id ? data.flipbook! : f)));
      setEditingSlugId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memperbarui URL kustom.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await apiFetch(`/api/flipbooks/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Gagal menghapus flipbook.');
      }
      setFlipbooks((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus flipbook.');
    } finally {
      setDeleting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="h-10 w-64 animate-pulse rounded bg-neutral-200" />
        <div className="mt-6 space-y-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="h-24 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100" />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-lg flex-col items-center justify-center px-4 text-center">
        <div className="w-full rounded-xl border border-neutral-200 bg-white p-8">
          <Lock className="mx-auto h-8 w-8 text-blue-700" />
          <h1 className="mt-4 font-display text-2xl font-semibold text-neutral-900">
            Masuk untuk Mengakses Dashboard
          </h1>
          <p className="mt-2 text-sm text-neutral-600">
            Kelola daftar flipbook Anda, ubah tema tampilan, pasang hotspot interaktif, dan lihat statistik pembaca.
          </p>
          <button
            type="button"
            onClick={() => navigate('/masuk?next=/dashboard')}
            className="mt-6 h-11 rounded-lg bg-blue-700 px-6 text-sm font-medium text-white transition-colors hover:bg-blue-800"
          >
            Masuk atau Daftar Gratis
          </button>
        </div>
      </div>
    );
  }

  const filtered = flipbooks.filter((fb) => {
    const matchesVis = visFilter === 'semua' || fb.visibilitas === visFilter;
    const matchesQuery =
      !searchQuery.trim() ||
      fb.judul.toLowerCase().includes(searchQuery.toLowerCase()) ||
      fb.slug.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesVis && matchesQuery;
  });

  const visLabel: Record<FlipbookVisibility, string> = {
    publik: 'Publik',
    tautan: 'Hanya lewat link',
    password: 'Berpassword',
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {/* Header Row */}
      <div className="flex flex-col justify-between gap-4 border-b border-neutral-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-neutral-500">
            {user.nama} · <span className="font-mono tabular-nums">{flipbooks.length} / 10</span> flipbook tersimpan
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-neutral-950">Dashboard Flipbook</h1>
        </div>

        <div className="flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => {
              void handleUploadNew(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={uploading || flipbooks.length >= 10}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap"
          >
            <FileUp className="h-4 w-4" />
            <span>{uploading ? 'Mengunggah...' : 'Unggah PDF Baru'}</span>
          </button>
        </div>
      </div>

      {uploadError && (
        <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {uploadError}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="mt-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul atau slug..."
            className="h-10 w-full rounded-lg border border-neutral-300 bg-white pl-9 pr-3 text-sm text-neutral-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-neutral-100 p-1 overflow-x-auto">
          {(
            [
              { id: 'semua', label: 'Semua' },
              { id: 'publik', label: 'Publik' },
              { id: 'tautan', label: 'Lewat Link' },
              { id: 'password', label: 'Berpassword' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setVisFilter(tab.id)}
              className={`h-8 rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                visFilter === tab.id
                  ? 'bg-white text-neutral-950 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Flipbooks List */}
      <div className="mt-6">
        {loading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div key={idx} className="h-24 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-neutral-200 bg-white px-6 py-14 text-center">
            <h2 className="font-display text-xl font-semibold text-neutral-900">
              {flipbooks.length === 0 ? 'Belum Ada Flipbook Tersimpan' : 'Tidak Ada Flipbook yang Cocok'}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-neutral-600">
              {flipbooks.length === 0
                ? 'Unggah dokumen PDF pertama Anda (maks. 20 MB, 200 halaman) untuk dibagikan dengan tautan unik dan QR code.'
                : 'Coba ubah kata kunci pencarian atau filter visibilitas.'}
            </p>
            {flipbooks.length === 0 && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-5 inline-flex h-10 items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white hover:bg-blue-800"
              >
                <FileUp className="h-4 w-4" />
                <span>Unggah PDF Pertama</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 bg-white">
            {filtered.map((fb) => (
              <div
                key={fb.id}
                className="flex flex-col justify-between gap-4 p-5 transition-colors hover:bg-neutral-50/60 lg:flex-row lg:items-center"
              >
                <div className="min-w-0 flex-1">
                  {editingTitleId === fb.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveTitle(fb.id);
                      }}
                      className="flex items-center gap-2 max-w-lg"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        className="h-9 flex-1 rounded-lg border border-blue-500 px-3 text-sm font-medium text-neutral-900 focus:outline-none"
                      />
                      <button
                        type="submit"
                        aria-label="Simpan judul"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-blue-700 text-white hover:bg-blue-800"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTitleId(null)}
                        aria-label="Batal ubah judul"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-300 text-neutral-600 hover:bg-neutral-100"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2">
                      <a
                        href={`/b/${fb.slug}`}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(`/b/${fb.slug}`);
                        }}
                        className="truncate font-display text-lg font-semibold text-neutral-900 hover:text-blue-700"
                      >
                        {fb.judul}
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSlugId(null);
                          setEditingTitleId(fb.id);
                          setDraftTitle(fb.judul);
                        }}
                        aria-label={`Ubah judul ${fb.judul}`}
                        title="Ubah judul"
                        className="inline-flex h-7 w-7 items-center justify-center rounded text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800 shrink-0"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-500">
                    {editingSlugId === fb.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveSlug(fb.id);
                        }}
                        className="flex items-center gap-1.5"
                      >
                        <div className="flex items-center rounded-md border border-blue-500 bg-white px-2">
                          <span className="font-mono text-xs text-neutral-400">/b/</span>
                          <input
                            type="text"
                            autoFocus
                            value={draftSlug}
                            onChange={(e) =>
                              setDraftSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-'))
                            }
                            placeholder="url-kustom"
                            className="h-7 w-40 sm:w-52 bg-transparent pl-0.5 font-mono text-xs text-neutral-900 focus:outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          aria-label="Simpan URL kustom"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-blue-700 text-white hover:bg-blue-800"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingSlugId(null)}
                          aria-label="Batal ubah URL"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-neutral-300 text-neutral-600 hover:bg-neutral-100"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </form>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <span className="font-mono text-neutral-600">/b/{fb.slug}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTitleId(null);
                            setEditingSlugId(fb.id);
                            setDraftSlug(fb.slug);
                            setErrorMsg(null);
                          }}
                          aria-label={`Ubah URL kustom ${fb.slug}`}
                          title="Ubah URL kustom"
                          className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-[11px] font-medium text-blue-700 hover:bg-blue-50"
                        >
                          <Edit3 className="h-3 w-3" />
                          <span>Ubah URL</span>
                        </button>
                      </span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{visLabel[fb.visibilitas]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {fb.jumlah_halaman} hal · {formatSize(fb.ukuran)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{fb.total_views || 0} dibuka</span>
                    {fb.status === 'nonaktif' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-red-700">Dinonaktifkan moderator</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate(`/b/${fb.slug}`)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-100 whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Buka</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate(`/edit/${fb.id}`)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-100 whitespace-nowrap"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Tema &amp; Hotspot</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShareTarget(fb)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Bagikan</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(fb)}
                    aria-label={`Hapus ${fb.judul}`}
                    title="Hapus flipbook"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-neutral-200 text-neutral-500 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Share Modal */}
      {shareTarget && (
        <ShareModal
          isOpen={Boolean(shareTarget)}
          onClose={() => setShareTarget(null)}
          slug={shareTarget.slug}
          judul={shareTarget.judul}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl">
            <h2 className="font-display text-xl font-semibold text-neutral-950">Hapus Flipbook?</h2>
            <p className="mt-2 text-sm text-neutral-600">
              Flipbook <strong className="text-neutral-900">{deleteTarget.judul}</strong> beserta file PDF dan
              tautan baginya akan dihapus permanen.
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="h-10 rounded-lg border border-neutral-300 px-4 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="h-10 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? 'Menghapus...' : 'Ya, Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
