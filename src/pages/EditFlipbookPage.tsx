import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  BarChart3,
  Check,
  ChevronLeft,
  ExternalLink,
  Image as ImageIcon,
  MousePointerClick,
  Palette,
  Play,
  Plus,
  Settings,
  Share2,
  Trash2,
} from 'lucide-react';
import { ShareModal } from '../components/ShareModal';
import { useAuth } from '../context/AuthContext';
import { destroyPdfDocument, openPdfDocumentFromUrl, renderPdfPageToDataUrl } from '../lib/pdfEngine';
import { navigate } from '../lib/router';
import { isSafeHttpUrl } from '../lib/youtube';
import {
  Flipbook,
  FlipbookStats,
  FlipbookTheme,
  FlipbookThemePreset,
  FlipbookVisibility,
  Hotspot,
  HotspotType,
  THEME_PRESETS,
} from '../types';

interface EditFlipbookPageProps {
  flipbookId: string;
}

export function EditFlipbookPage({ flipbookId }: EditFlipbookPageProps) {
  const { user, token, authLoading, apiFetch } = useAuth();

  const [activeTab, setActiveTab] = useState<'umum' | 'tema' | 'hotspot' | 'statistik'>('tema');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);

  const [flipbook, setFlipbook] = useState<Flipbook | null>(null);
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [stats, setStats] = useState<FlipbookStats>({ totalViews: 0, uniqueSessions: 0, topPages: [] });

  // Form states
  const [judul, setJudul] = useState('');
  const [slug, setSlug] = useState('');
  const [visibilitas, setVisibilitas] = useState<FlipbookVisibility>('publik');
  const [newPassword, setNewPassword] = useState('');
  const [tema, setTema] = useState<FlipbookTheme | null>(null);

  // Hotspot editor states
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [editorPage, setEditorPage] = useState(1);
  const [editorPageImg, setEditorPageImg] = useState<string | null>(null);
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(null);
  const [savingAll, setSavingAll] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  // Drag-to-draw hotspot on page canvas
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [drawCurrent, setDrawCurrent] = useState<{ x: number; y: number } | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }
    let cancelled = false;

    const loadAll = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiFetch(`/api/flipbooks/${flipbookId}`);
        const data = (await res.json()) as {
          flipbook?: Flipbook;
          hotspots?: Hotspot[];
          stats?: FlipbookStats;
          error?: string;
        };
        if (!res.ok || !data.flipbook) {
          throw new Error(data.error || 'Gagal memuat data flipbook.');
        }
        if (cancelled) return;

        setFlipbook(data.flipbook);
        setJudul(data.flipbook.judul);
        setSlug(data.flipbook.slug);
        setVisibilitas(data.flipbook.visibilitas);
        setTema(data.flipbook.tema);
        setHotspots(data.hotspots || []);
        setStats(data.stats || { totalViews: 0, uniqueSessions: 0, topPages: [] });

        // Load PDF document for Hotspot visual page preview
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const doc = await openPdfDocumentFromUrl(`/api/b/${data.flipbook.slug}/pdf`, headers);
        if (cancelled) {
          void destroyPdfDocument(doc);
          return;
        }
        setPdfDoc(doc);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat editor.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [flipbookId, user, token, authLoading, apiFetch]);

  useEffect(() => {
    return () => {
      if (pdfDoc) {
        void destroyPdfDocument(pdfDoc);
      }
    };
  }, [pdfDoc]);

  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    setEditorPageImg(null);
    renderPdfPageToDataUrl(pdfDoc, editorPage, 860)
      .then((url) => {
        if (!cancelled) setEditorPageImg(url);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, editorPage]);

  const showNotice = (msg: string) => {
    setSaveBanner(msg);
    setTimeout(() => setSaveBanner(null), 3000);
  };

  const handleSaveSettingsAndTheme = async () => {
    if (!flipbook || !tema) return;
    setErrorMsg(null);
    setSavingAll(true);
    try {
      const res = await apiFetch(`/api/flipbooks/${flipbook.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          judul,
          slug,
          visibilitas,
          ...(visibilitas === 'password' && newPassword ? { password: newPassword } : {}),
          tema,
        }),
      });
      const data = (await res.json()) as { flipbook?: Flipbook; error?: string };
      if (!res.ok || !data.flipbook) {
        throw new Error(data.error || 'Gagal menyimpan pengaturan.');
      }
      setFlipbook(data.flipbook);
      setSlug(data.flipbook.slug);
      setNewPassword('');
      showNotice('Pengaturan dan tema berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingAll(false);
    }
  };

  const handleUploadAsset = async (file: File | undefined, target: 'logo' | 'bg') => {
    if (!file || !tema) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/assets', {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || 'Gagal mengunggah gambar.');
      }
      setTema((prev) =>
        prev
          ? {
              ...prev,
              ...(target === 'logo' ? { logoUrl: data.url! } : { gambarLatarUrl: data.url! }),
            }
          : prev,
      );
      showNotice(target === 'logo' ? 'Logo berhasil diunggah. Klik Simpan untuk menerapkan.' : 'Gambar latar diunggah. Klik Simpan untuk menerapkan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah gambar.');
    }
  };

  const handleSaveHotspots = async () => {
    if (!flipbook) return;
    setErrorMsg(null);

    for (const hs of hotspots) {
      if (!isSafeHttpUrl(hs.url)) {
        setErrorMsg(`URL hotspot di halaman ${hs.halaman} harus diawali http:// atau https://.`);
        return;
      }
    }

    setSavingAll(true);
    try {
      const res = await apiFetch(`/api/flipbooks/${flipbook.id}/hotspots`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hotspots }),
      });
      const data = (await res.json()) as { hotspots?: Hotspot[]; error?: string };
      if (!res.ok || !data.hotspots) {
        throw new Error(data.error || 'Gagal menyimpan hotspot.');
      }
      setHotspots(data.hotspots);
      showNotice('Semua hotspot interaktif berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan hotspot.');
    } finally {
      setSavingAll(false);
    }
  };

  const addHotspotRect = (x: number, y: number, lebar: number, tinggi: number) => {
    if (!flipbook) return;
    const id = `hs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newHs: Hotspot = {
      id,
      flipbook_id: flipbook.id,
      halaman: editorPage,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      lebar: Math.round(Math.max(8, lebar) * 10) / 10,
      tinggi: Math.round(Math.max(5, tinggi) * 10) / 10,
      jenis: 'link',
      url: 'https://',
      label: 'Buka Tautan',
    };
    setHotspots((prev) => [...prev, newHs]);
    setSelectedHotspotId(id);
  };

  const updateHotspot = (id: string, patch: Partial<Hotspot>) => {
    setHotspots((prev) => prev.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  };

  const removeHotspot = (id: string) => {
    setHotspots((prev) => prev.filter((h) => h.id !== id));
    if (selectedHotspotId === id) setSelectedHotspotId(null);
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="h-10 w-64 animate-pulse rounded bg-neutral-200" />
        <div className="mt-6 h-96 animate-pulse rounded-xl bg-neutral-200" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-sm text-neutral-600">Silakan masuk untuk mengedit flipbook ini.</p>
        <button
          type="button"
          onClick={() => navigate(`/masuk?next=/edit/${flipbookId}`)}
          className="mt-4 h-10 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white"
        >
          Masuk
        </button>
      </div>
    );
  }

  if (!flipbook || !tema) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-sm font-medium text-red-700">{errorMsg || 'Flipbook tidak ditemukan.'}</p>
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="mt-4 h-10 rounded-lg border border-neutral-300 px-4 text-sm font-medium"
        >
          Kembali ke Dashboard
        </button>
      </div>
    );
  }

  const pageHotspots = hotspots.filter((h) => h.halaman === editorPage);
  const selectedHotspot = hotspots.find((h) => h.id === selectedHotspotId) || null;
  const maxViews = stats.topPages.reduce((max, item) => Math.max(max, item.jumlah), 1);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {/* Breadcrumb & Primary Actions */}
      <div className="flex flex-col justify-between gap-4 border-b border-neutral-200 pb-5 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-900"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Dashboard</span>
          </button>
          <h1 className="mt-1 truncate font-display text-2xl font-semibold text-neutral-950">{flipbook.judul}</h1>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => navigate(`/b/${flipbook.slug}`)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 text-sm font-medium text-neutral-800 hover:bg-neutral-50 whitespace-nowrap"
          >
            <ExternalLink className="h-4 w-4" />
            <span>Pratinjau</span>
          </button>
          <button
            type="button"
            onClick={() => setShareOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            <Share2 className="h-4 w-4" />
            <span>Bagikan</span>
          </button>
        </div>
      </div>

      {/* Feedback banners */}
      {saveBanner && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          <Check className="h-4 w-4 shrink-0" />
          <span>{saveBanner}</span>
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {errorMsg}
        </div>
      )}

      {/* Segmented Studio Tabs */}
      <div className="mt-6 flex items-center gap-1 overflow-x-auto rounded-lg bg-neutral-100 p-1 w-fit max-w-full">
        {(
          [
            { id: 'tema', label: 'Tema & Branding', icon: Palette },
            { id: 'hotspot', label: 'Editor Hotspot', icon: MousePointerClick },
            { id: 'umum', label: 'Privasi & Tautan', icon: Settings },
            { id: 'statistik', label: 'Statistik Pembaca', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex h-9 items-center gap-1.5 rounded-md px-3.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'bg-white text-neutral-950 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: TEMA & BRANDING */}
      {activeTab === 'tema' && (
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-6 rounded-xl border border-neutral-200 bg-white p-6 lg:col-span-7">
            <div>
              <h2 className="text-base font-semibold text-neutral-900">Pilih Tema Tampilan</h2>
              <p className="mt-1 text-xs text-neutral-500">
                Sesuaikan suasana ruang baca flipbook seperti studio penerbitan digital.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(Object.keys(THEME_PRESETS) as FlipbookThemePreset[]).map((key) => {
                  const p = THEME_PRESETS[key];
                  const active = tema.preset === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() =>
                        setTema({
                          ...tema,
                          preset: key,
                          warnaAksen: p.warnaAksen,
                          warnaLatar: p.warnaLatar,
                        })
                      }
                      className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors ${
                        active ? 'border-blue-600 bg-blue-50/50' : 'border-neutral-200 hover:border-neutral-300'
                      }`}
                    >
                      <span
                        className="mt-0.5 h-8 w-8 rounded-md border border-black/10 shrink-0"
                        style={{ backgroundColor: p.warnaLatar }}
                      >
                        <span
                          className="block h-2.5 w-full rounded-t-[5px]"
                          style={{ backgroundColor: p.warnaAksen }}
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-neutral-900">{p.nama}</div>
                        <div className="mt-0.5 text-xs text-neutral-500">{p.deskripsi}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-neutral-200 pt-5 sm:grid-cols-2">
              <div>
                <label htmlFor="tema-aksen" className="block text-sm font-medium text-neutral-800">
                  Warna Aksen Tombol
                </label>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    id="tema-aksen"
                    type="color"
                    value={tema.warnaAksen}
                    onChange={(e) => setTema({ ...tema, warnaAksen: e.target.value })}
                    className="h-10 w-12 cursor-pointer rounded border border-neutral-300 bg-white p-1"
                  />
                  <input
                    type="text"
                    value={tema.warnaAksen}
                    onChange={(e) => setTema({ ...tema, warnaAksen: e.target.value })}
                    className="h-10 w-full rounded-lg border border-neutral-300 px-3 font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="tema-latar" className="block text-sm font-medium text-neutral-800">
                  Warna Latar Ruang Baca
                </label>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    id="tema-latar"
                    type="color"
                    value={tema.warnaLatar}
                    onChange={(e) => setTema({ ...tema, warnaLatar: e.target.value })}
                    className="h-10 w-12 cursor-pointer rounded border border-neutral-300 bg-white p-1"
                  />
                  <input
                    type="text"
                    value={tema.warnaLatar}
                    onChange={(e) => setTema({ ...tema, warnaLatar: e.target.value })}
                    className="h-10 w-full rounded-lg border border-neutral-300 px-3 font-mono text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Logo & Background Image */}
            <div className="space-y-4 border-t border-neutral-200 pt-5">
              <div>
                <label htmlFor="logo-url-input" className="block text-sm font-medium text-neutral-800">
                  Logo Organisasi / Sekolah
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    id="logo-url-input"
                    type="text"
                    value={tema.logoUrl}
                    onChange={(e) => setTema({ ...tema, logoUrl: e.target.value })}
                    placeholder="https://... atau unggah gambar"
                    className="h-10 flex-1 min-w-[180px] rounded-lg border border-neutral-300 px-3 text-xs"
                  />
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      void handleUploadAsset(e.target.files?.[0], 'logo');
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50 whitespace-nowrap"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Unggah Logo</span>
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="bg-url-input" className="block text-sm font-medium text-neutral-800">
                  Gambar Latar Belakang (Opsional)
                </label>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input
                    id="bg-url-input"
                    type="text"
                    value={tema.gambarLatarUrl}
                    onChange={(e) => setTema({ ...tema, gambarLatarUrl: e.target.value })}
                    placeholder="https://... atau unggah gambar latar"
                    className="h-10 flex-1 min-w-[180px] rounded-lg border border-neutral-300 px-3 text-xs"
                  />
                  <input
                    ref={bgInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={(e) => {
                      void handleUploadAsset(e.target.files?.[0], 'bg');
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => bgInputRef.current?.click()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50 whitespace-nowrap"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>Unggah Latar</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Behavior Toggles */}
            <div className="space-y-3 border-t border-neutral-200 pt-5">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <span className="text-sm font-medium text-neutral-900">Suara Balik Halaman</span>
                  <p className="text-xs text-neutral-500">Efek suara halus kertas saat membalik halaman.</p>
                </div>
                <input
                  type="checkbox"
                  checked={tema.suaraBalik}
                  onChange={(e) => setTema({ ...tema, suaraBalik: e.target.checked })}
                  className="h-4 w-4 accent-blue-700"
                />
              </label>
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <span className="text-sm font-medium text-neutral-900">Sampul Depan Tunggal</span>
                  <p className="text-xs text-neutral-500">Halaman pertama dan terakhir tampil sebagai sampul keras.</p>
                </div>
                <input
                  type="checkbox"
                  checked={tema.sampulTunggal}
                  onChange={(e) => setTema({ ...tema, sampulTunggal: e.target.checked })}
                  className="h-4 w-4 accent-blue-700"
                />
              </label>
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <span className="text-sm font-medium text-neutral-900">Tampilkan Nomor Halaman</span>
                  <p className="text-xs text-neutral-500">Menampilkan angka halaman kecil di bagian bawah lembar.</p>
                </div>
                <input
                  type="checkbox"
                  checked={tema.tampilkanNomorHalaman}
                  onChange={(e) => setTema({ ...tema, tampilkanNomorHalaman: e.target.checked })}
                  className="h-4 w-4 accent-blue-700"
                />
              </label>
            </div>

            <div className="border-t border-neutral-200 pt-5">
              <button
                type="button"
                disabled={savingAll}
                onClick={() => void handleSaveSettingsAndTheme()}
                className="h-10 rounded-lg bg-blue-700 px-6 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {savingAll ? 'Menyimpan...' : 'Simpan Tema & Branding'}
              </button>
            </div>
          </div>

          {/* Live Stage Mini Preview */}
          <div className="lg:col-span-5">
            <div className="sticky top-24 rounded-xl border border-neutral-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-neutral-900">Pratinjau Ruang Baca</h2>
              <div
                style={{
                  backgroundColor: tema.warnaLatar,
                  ...(tema.gambarLatarUrl && (isSafeHttpUrl(tema.gambarLatarUrl) || tema.gambarLatarUrl.startsWith('/api/assets/'))
                    ? {
                        backgroundImage: `linear-gradient(rgba(10,12,16,0.38), rgba(10,12,16,0.38)), url("${tema.gambarLatarUrl}")`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                      }
                    : {}),
                }}
                className="mt-4 flex h-80 flex-col justify-between overflow-hidden rounded-lg border border-neutral-300"
              >
                <div className="flex h-10 items-center justify-between bg-black/40 px-3 text-white backdrop-blur-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    {tema.logoUrl && (
                      <img
                        src={tema.logoUrl}
                        alt="Preview logo"
                        className="h-5 w-auto max-w-[70px] object-contain"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <span className="truncate text-xs font-medium">{judul}</span>
                  </div>
                  <span
                    style={{ backgroundColor: tema.warnaAksen }}
                    className="rounded px-2 py-1 text-[10px] font-medium text-white shrink-0"
                  >
                    Bagikan
                  </span>
                </div>

                <div className="flex flex-1 items-center justify-center p-5">
                  <div className="flex h-44 w-56 overflow-hidden rounded shadow-2xl">
                    <div className="flex-1 border-r border-neutral-200 bg-white p-3">
                      <div className="h-2 w-12 rounded bg-neutral-200" />
                      <div className="mt-2 h-1.5 w-full rounded bg-neutral-100" />
                      <div className="mt-1 h-1.5 w-4/5 rounded bg-neutral-100" />
                    </div>
                    <div className="flex-1 bg-neutral-50 p-3">
                      <div className="h-14 w-full rounded bg-neutral-200/70" />
                      <div className="mt-2 h-1.5 w-full rounded bg-neutral-200" />
                    </div>
                  </div>
                </div>

                <div className="flex h-9 items-center justify-center gap-3 bg-black/40 text-[11px] font-mono text-white/90 tabular-nums">
                  <span>1 / {flipbook.jumlah_halaman}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HOTSPOT EDITOR */}
      {activeTab === 'hotspot' && (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive Page Canvas */}
          <div className="rounded-xl border border-neutral-200 bg-white p-5 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-4">
              <div className="flex items-center gap-2">
                <label htmlFor="hs-page-select" className="text-xs font-medium text-neutral-700">
                  Halaman:
                </label>
                <select
                  id="hs-page-select"
                  value={editorPage}
                  onChange={(e) => {
                    setEditorPage(Number(e.target.value));
                    setSelectedHotspotId(null);
                  }}
                  className="h-9 rounded-lg border border-neutral-300 bg-white px-2.5 font-mono text-xs tabular-nums"
                >
                  {Array.from({ length: flipbook.jumlah_halaman }, (_, idx) => idx + 1).map((p) => (
                    <option key={p} value={p}>
                      Halaman {p}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => addHotspotRect(25, 35, 30, 12)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Tambah Hotspot</span>
                </button>
                <button
                  type="button"
                  disabled={savingAll}
                  onClick={() => void handleSaveHotspots()}
                  className="inline-flex h-9 items-center rounded-lg bg-blue-700 px-4 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
                >
                  {savingAll ? 'Menyimpan...' : 'Simpan Hotspot'}
                </button>
              </div>
            </div>

            <p className="mt-3 text-xs text-neutral-500">
              Seret di atas halaman di bawah ini untuk menggambar area hotspot baru, lalu atur URL tujuan di panel kanan.
            </p>

            <div className="mt-4 flex justify-center rounded-lg bg-neutral-900 p-4">
              <div
                ref={canvasBoxRef}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('[data-hotspot-item]')) return;
                  const rect = canvasBoxRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  const px = ((e.clientX - rect.left) / rect.width) * 100;
                  const py = ((e.clientY - rect.top) / rect.height) * 100;
                  setDrawStart({ x: px, y: py });
                  setDrawCurrent({ x: px, y: py });
                }}
                onPointerMove={(e) => {
                  if (!drawStart || !canvasBoxRef.current) return;
                  const rect = canvasBoxRef.current.getBoundingClientRect();
                  const px = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
                  const py = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
                  setDrawCurrent({ x: px, y: py });
                }}
                onPointerUp={() => {
                  if (drawStart && drawCurrent) {
                    const left = Math.min(drawStart.x, drawCurrent.x);
                    const top = Math.min(drawStart.y, drawCurrent.y);
                    const w = Math.abs(drawCurrent.x - drawStart.x);
                    const h = Math.abs(drawCurrent.y - drawStart.y);
                    if (w >= 4 && h >= 3) {
                      addHotspotRect(left, top, w, h);
                    }
                  }
                  setDrawStart(null);
                  setDrawCurrent(null);
                }}
                className="relative inline-block max-w-full cursor-crosshair select-none overflow-hidden rounded bg-white shadow-xl"
              >
                {editorPageImg ? (
                  <img
                    src={editorPageImg}
                    alt={`Halaman ${editorPage}`}
                    className="max-h-[540px] w-auto pointer-events-none select-none"
                    draggable={false}
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="flex h-[460px] w-[340px] items-center justify-center text-xs text-neutral-400">
                    Merender halaman {editorPage}...
                  </div>
                )}

                {/* Existing Hotspots on this page */}
                {pageHotspots.map((hs) => {
                  const isSel = hs.id === selectedHotspotId;
                  return (
                    <button
                      key={hs.id}
                      type="button"
                      data-hotspot-item="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedHotspotId(hs.id);
                      }}
                      style={{
                        left: `${hs.x}%`,
                        top: `${hs.y}%`,
                        width: `${hs.lebar}%`,
                        height: `${hs.tinggi}%`,
                      }}
                      className={`absolute flex items-center justify-center rounded border-2 text-[11px] font-semibold transition-colors ${
                        isSel
                          ? 'border-blue-700 bg-blue-600/35 text-blue-950 ring-2 ring-white'
                          : 'border-blue-500 bg-blue-500/20 text-blue-900 hover:bg-blue-500/30'
                      }`}
                    >
                      <span className="flex items-center gap-1 truncate rounded bg-white/95 px-1.5 py-0.5 shadow-xs">
                        {hs.jenis === 'youtube' ? (
                          <Play className="h-3 w-3 text-red-600 shrink-0" />
                        ) : (
                          <ExternalLink className="h-3 w-3 text-blue-700 shrink-0" />
                        )}
                        <span className="truncate">{hs.label || (hs.jenis === 'youtube' ? 'YouTube' : 'Link')}</span>
                      </span>
                    </button>
                  );
                })}

                {/* Active drawing marquee */}
                {drawStart && drawCurrent && (
                  <div
                    style={{
                      left: `${Math.min(drawStart.x, drawCurrent.x)}%`,
                      top: `${Math.min(drawStart.y, drawCurrent.y)}%`,
                      width: `${Math.abs(drawCurrent.x - drawStart.x)}%`,
                      height: `${Math.abs(drawCurrent.y - drawStart.y)}%`,
                    }}
                    className="pointer-events-none absolute border-2 border-dashed border-blue-600 bg-blue-500/20"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Hotspot Inspector */}
          <div className="space-y-5 rounded-xl border border-neutral-200 bg-white p-5 lg:col-span-5 h-fit">
            <h2 className="text-base font-semibold text-neutral-900">
              Properti Hotspot (Halaman {editorPage})
            </h2>

            {selectedHotspot && selectedHotspot.halaman === editorPage ? (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-neutral-700">Jenis Hotspot</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'link', label: 'Link Web' },
                        { id: 'youtube', label: 'Video YouTube' },
                      ] as { id: HotspotType; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateHotspot(selectedHotspot.id, { jenis: opt.id })}
                        className={`h-9 rounded-lg border text-xs font-medium transition-colors ${
                          selectedHotspot.jenis === opt.id
                            ? 'border-blue-600 bg-blue-50 text-blue-800'
                            : 'border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="hs-url" className="block text-xs font-medium text-neutral-700">
                    URL Tujuan (hanya http:// atau https://)
                  </label>
                  <input
                    id="hs-url"
                    type="url"
                    value={selectedHotspot.url}
                    onChange={(e) => updateHotspot(selectedHotspot.id, { url: e.target.value })}
                    placeholder={
                      selectedHotspot.jenis === 'youtube'
                        ? 'https://www.youtube.com/watch?v=...'
                        : 'https://contoh.id'
                    }
                    className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 px-3 font-mono text-xs"
                  />
                </div>

                <div>
                  <label htmlFor="hs-label" className="block text-xs font-medium text-neutral-700">
                    Label Tombol (Opsional)
                  </label>
                  <input
                    id="hs-label"
                    type="text"
                    value={selectedHotspot.label || ''}
                    onChange={(e) => updateHotspot(selectedHotspot.id, { label: e.target.value })}
                    placeholder="Contoh: Tonton Penjelasan"
                    className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 px-3 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 border-t border-neutral-200 pt-4">
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600">Posisi X (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={95}
                      step={0.5}
                      value={selectedHotspot.x}
                      onChange={(e) => updateHotspot(selectedHotspot.id, { x: Number(e.target.value) })}
                      className="mt-1 h-9 w-full rounded border border-neutral-300 px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600">Posisi Y (%)</label>
                    <input
                      type="number"
                      min={0}
                      max={95}
                      step={0.5}
                      value={selectedHotspot.y}
                      onChange={(e) => updateHotspot(selectedHotspot.id, { y: Number(e.target.value) })}
                      className="mt-1 h-9 w-full rounded border border-neutral-300 px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600">Lebar (%)</label>
                    <input
                      type="number"
                      min={4}
                      max={100}
                      step={0.5}
                      value={selectedHotspot.lebar}
                      onChange={(e) => updateHotspot(selectedHotspot.id, { lebar: Number(e.target.value) })}
                      className="mt-1 h-9 w-full rounded border border-neutral-300 px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-neutral-600">Tinggi (%)</label>
                    <input
                      type="number"
                      min={3}
                      max={100}
                      step={0.5}
                      value={selectedHotspot.tinggi}
                      onChange={(e) => updateHotspot(selectedHotspot.id, { tinggi: Number(e.target.value) })}
                      className="mt-1 h-9 w-full rounded border border-neutral-300 px-2.5 font-mono text-xs tabular-nums"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between border-t border-neutral-200 pt-4">
                  <button
                    type="button"
                    onClick={() => removeHotspot(selectedHotspot.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 text-xs font-medium text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Hapus Hotspot</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingAll}
                    onClick={() => void handleSaveHotspots()}
                    className="h-9 rounded-lg bg-blue-700 px-4 text-xs font-medium text-white hover:bg-blue-800"
                  >
                    Simpan Perubahan
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-xs text-neutral-600">
                {pageHotspots.length === 0
                  ? 'Belum ada hotspot di halaman ini. Seret kursor pada pratinjau halaman di sebelah kiri atau klik "Tambah Hotspot".'
                  : 'Klik salah satu kotak hotspot di pratinjau halaman untuk mengubah tautan dan ukurannya.'}
              </div>
            )}

            {pageHotspots.length > 0 && (
              <div className="border-t border-neutral-200 pt-4">
                <h3 className="text-xs font-semibold text-neutral-700">Daftar di Halaman {editorPage}</h3>
                <ul className="mt-2 divide-y divide-neutral-100">
                  {pageHotspots.map((hs) => (
                    <li key={hs.id} className="flex items-center justify-between py-2 text-xs">
                      <button
                        type="button"
                        onClick={() => setSelectedHotspotId(hs.id)}
                        className="truncate text-left font-medium text-neutral-800 hover:text-blue-700"
                      >
                        {hs.label || hs.url}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeHotspot(hs.id)}
                        aria-label="Hapus"
                        className="text-neutral-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: PRIVASI & TAUTAN */}
      {activeTab === 'umum' && (
        <div className="mt-6 max-w-2xl rounded-xl border border-neutral-200 bg-white p-6 space-y-5">
          <div>
            <label htmlFor="edit-judul" className="block text-sm font-medium text-neutral-800">
              Judul Flipbook
            </label>
            <input
              id="edit-judul"
              type="text"
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm"
            />
          </div>

          <div>
            <label htmlFor="edit-slug" className="block text-sm font-medium text-neutral-800">
              Slug Tautan Unik
            </label>
            <div className="mt-1.5 flex items-center rounded-lg border border-neutral-300 bg-neutral-50 px-3">
              <span className="font-mono text-xs text-neutral-500">/b/</span>
              <input
                id="edit-slug"
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="h-10 w-full bg-transparent pl-1 font-mono text-xs text-neutral-900 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-neutral-800">Visibilitas Akses</label>
            <div className="mt-2 space-y-2.5">
              {(
                [
                  {
                    id: 'publik',
                    title: 'Publik',
                    desc: 'Tampil di katalog umum Lembar dan dapat dibuka siapa saja.',
                  },
                  {
                    id: 'tautan',
                    title: 'Hanya Lewat Link',
                    desc: 'Tidak tampil di beranda, hanya bisa diakses oleh pemilik tautan.',
                  },
                  {
                    id: 'password',
                    title: 'Berpassword',
                    desc: 'Pembaca wajib memasukkan kata sandi sebelum file PDF dapat diakses.',
                  },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3.5 transition-colors ${
                    visibilitas === opt.id ? 'border-blue-600 bg-blue-50/50' : 'border-neutral-200 hover:border-neutral-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="visibilitas"
                    checked={visibilitas === opt.id}
                    onChange={() => setVisibilitas(opt.id)}
                    className="mt-0.5 accent-blue-700"
                  />
                  <div>
                    <div className="text-sm font-semibold text-neutral-900">{opt.title}</div>
                    <div className="text-xs text-neutral-600">{opt.desc}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {visibilitas === 'password' && (
            <div>
              <label htmlFor="edit-password" className="block text-sm font-medium text-neutral-800">
                {flipbook.hasPassword ? 'Ganti Password Flipbook (kosongkan jika tetap)' : 'Atur Password Flipbook'}
              </label>
              <input
                id="edit-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 4 karakter"
                className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm"
              />
            </div>
          )}

          <div className="border-t border-neutral-200 pt-4">
            <button
              type="button"
              disabled={savingAll}
              onClick={() => void handleSaveSettingsAndTheme()}
              className="h-10 rounded-lg bg-blue-700 px-6 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
            >
              {savingAll ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </div>
      )}

      {/* TAB 4: STATISTIK */}
      {activeTab === 'statistik' && (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <div className="text-xs font-medium text-neutral-500">Total Halaman Dibuka</div>
              <div className="mt-2 font-mono text-3xl font-semibold text-neutral-950 tabular-nums">
                {stats.totalViews}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <div className="text-xs font-medium text-neutral-500">Sesi Pembaca Anonim</div>
              <div className="mt-2 font-mono text-3xl font-semibold text-neutral-950 tabular-nums">
                {stats.uniqueSessions}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-200 bg-white p-5">
              <div className="text-xs font-medium text-neutral-500">Total Halaman Dokumen</div>
              <div className="mt-2 font-mono text-3xl font-semibold text-neutral-950 tabular-nums">
                {flipbook.jumlah_halaman}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-6">
            <h2 className="text-base font-semibold text-neutral-900">Halaman yang Paling Sering Dilihat</h2>
            <p className="mt-1 text-xs text-neutral-500">
              Statistik dikumpulkan secara anonim tanpa melacak identitas pribadi pembaca.
            </p>

            {stats.topPages.length === 0 ? (
              <div className="mt-6 rounded-lg border border-neutral-200 bg-neutral-50 p-6 text-center text-xs text-neutral-500">
                Belum ada kunjungan tercatat untuk flipbook ini. Bagikan tautan pembaca untuk mulai mengumpulkan statistik.
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {stats.topPages.map((row) => {
                  const pct = Math.max(4, Math.round((row.jumlah / maxViews) * 100));
                  return (
                    <div key={row.halaman} className="flex items-center gap-4">
                      <span className="w-24 font-mono text-xs text-neutral-700 tabular-nums shrink-0">
                        Halaman {row.halaman}
                      </span>
                      <div className="h-6 flex-1 overflow-hidden rounded bg-neutral-100">
                        <div
                          className="h-full rounded bg-blue-700 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-16 text-right font-mono text-xs font-medium text-neutral-900 tabular-nums shrink-0">
                        {row.jumlah}x
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <ShareModal
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        slug={flipbook.slug}
        judul={flipbook.judul}
      />
    </div>
  );
}
