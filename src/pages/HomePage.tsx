import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, BookOpen, FileUp, Lock, Palette, QrCode, UploadCloud } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { validateAndInspectPdf } from '../lib/pdfEngine';
import { navigate } from '../lib/router';
import { Flipbook } from '../types';

export function HomePage() {
  const { setLocalPdf } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [publicBooks, setPublicBooks] = useState<Flipbook[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/public/flipbooks')
      .then((res) => res.json())
      .then((data: { flipbooks?: Flipbook[] }) => {
        if (active && Array.isArray(data.flipbooks)) {
          setPublicBooks(data.flipbooks);
        }
      })
      .catch(() => {
        // ignore
      })
      .finally(() => {
        if (active) setLoadingPublic(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setIsValidating(true);
    try {
      const inspected = await validateAndInspectPdf(file);
      setLocalPdf({ ...inspected, fileName: file.name });
      navigate('/baca');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca dokumen PDF.');
    } finally {
      setIsValidating(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col bg-neutral-50 text-neutral-900">
      {/* Hero + Upload Focal Anchor */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:pt-16">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left Editorial Column */}
          <div className="flex flex-col justify-center lg:col-span-6">
            <p className="text-xs font-medium uppercase tracking-widest text-blue-700">
              Pustaka Digital Indonesia
            </p>
            <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight text-neutral-950 sm:text-5xl text-balance leading-[1.12]">
              Ubah Dokumen PDF Menjadi Flipbook Interaktif
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-neutral-600">
              Seret file PDF Anda untuk langsung membacanya dengan animasi balik halaman di browser tanpa perlu masuk.
              Simpan ke akun gratis untuk mengatur tema, menyisipkan video YouTube, dan berbagi lewat tautan atau kode QR.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-blue-700 px-5 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap"
              >
                <FileUp className="h-4 w-4" />
                <span>Pilih File PDF</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/b/panduan-mengajar-digital')}
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-neutral-300 bg-white px-5 text-sm font-medium text-neutral-800 transition-colors hover:bg-neutral-100 whitespace-nowrap"
              >
                <span>Buka Contoh Flipbook</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-neutral-200 pt-5 text-xs text-neutral-500">
              <span>Dirender langsung di browser</span>
              <span aria-hidden="true">·</span>
              <span>Maksimal 20 MB &amp; 200 halaman</span>
              <span aria-hidden="true">·</span>
              <span>Gratis untuk guru &amp; UMKM</span>
            </div>
          </div>

          {/* Right Drag & Drop Zone */}
          <div className="lg:col-span-6 flex">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const droppedFile = e.dataTransfer.files?.[0];
                void handleFile(droppedFile);
              }}
              onClick={() => {
                if (!isValidating) fileInputRef.current?.click();
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !isValidating) {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              aria-label="Area unggah seret dan lepas PDF"
              className={`flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition-colors sm:p-12 ${
                isDragging
                  ? 'border-blue-600 bg-blue-50/70'
                  : 'border-neutral-300 bg-white hover:border-blue-500 hover:bg-neutral-50/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(e) => {
                  const selected = e.target.files?.[0];
                  void handleFile(selected);
                  e.target.value = '';
                }}
              />

              <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                {isValidating ? (
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-200 border-t-blue-700" />
                ) : (
                  <UploadCloud className="h-7 w-7" />
                )}
              </div>

              <h2 className="mt-5 font-display text-xl font-semibold text-neutral-900">
                {isValidating ? 'Memeriksa Dokumen PDF...' : 'Seret & Lepas PDF di Sini'}
              </h2>
              <p className="mt-2 max-w-sm text-sm text-neutral-600">
                {isValidating
                  ? 'Membaca struktur halaman secara lokal di browser Anda.'
                  : 'Atau klik area ini untuk memilih file PDF dari perangkat Anda. File tidak dikirim ke server saat membaca lokal.'}
              </p>

              <p className="mt-5 font-mono text-xs text-neutral-400 tabular-nums">
                Format: .pdf · Maks. 20 MB · Maks. 200 halaman
              </p>

              {errorMsg && (
                <div
                  role="alert"
                  onClick={(e) => e.stopPropagation()}
                  className="mt-5 w-full rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-left text-xs font-medium text-red-800"
                >
                  {errorMsg}
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Public Sample Flipbooks Showcase */}
      <section id="contoh" className="border-t border-neutral-200 bg-white py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">
                Katalog Publik
              </p>
              <h2 className="mt-1.5 font-display text-2xl font-semibold text-neutral-950 sm:text-3xl">
                Contoh Flipbook Interaktif
              </h2>
            </div>
            <p className="max-w-md text-sm text-neutral-600">
              Coba buka dokumen potret dan lanskap di bawah ini untuk menguji animasi balik halaman, zoom, serta hotspot.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {loadingPublic ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="h-48 animate-pulse rounded-xl border border-neutral-200 bg-neutral-100 p-6" />
              ))
            ) : (
              publicBooks.map((book) => (
                <article
                  key={book.id}
                  onClick={() => navigate(`/b/${book.slug}`)}
                  className="group flex cursor-pointer flex-col justify-between rounded-xl border border-neutral-200 bg-neutral-50/70 p-6 transition-colors hover:border-blue-500 hover:bg-white"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-blue-700">
                        {book.pemilik_nama || 'Publikasi'}
                      </span>
                      <span className="font-mono text-xs text-neutral-500 tabular-nums">
                        {book.jumlah_halaman} hal · {formatBytes(book.ukuran)}
                      </span>
                    </div>
                    <h3 className="mt-3 font-display text-lg font-semibold text-neutral-900 group-hover:text-blue-700 transition-colors">
                      {book.judul}
                    </h3>
                  </div>

                  <div className="mt-6 flex items-center justify-between border-t border-neutral-200/80 pt-4 text-xs text-neutral-600">
                    <span className="tabular-nums">{book.total_views || 0} kali dibuka</span>
                    <span className="inline-flex items-center gap-1 font-medium text-neutral-900 group-hover:text-blue-700">
                      <span>Baca Flipbook</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </section>

      {/* How It Works (Mechanism-to-Outcome) */}
      <section id="cara-kerja" className="border-t border-neutral-200 bg-neutral-50 py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">
              Alur Kerja Sederhana
            </p>
            <h2 className="mt-1.5 font-display text-2xl font-semibold text-neutral-950 sm:text-3xl">
              Dirancang Ringan untuk Pembaca Ponsel &amp; Desktop
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-neutral-200 bg-white p-6">
              <BookOpen className="h-5 w-5 text-blue-700" />
              <h3 className="mt-4 text-base font-semibold text-neutral-900">01. Baca Tanpa Login</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                File PDF diproses langsung di browser dengan dua halaman di laptop dan satu halaman di ponsel.
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-6">
              <Palette className="h-5 w-5 text-blue-700" />
              <h3 className="mt-4 text-base font-semibold text-neutral-900">02. Kustomisasi Tema</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                Atur logo organisasi, warna aksen, gambar latar, serta sisipkan hotspot tautan atau video YouTube.
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-6">
              <Lock className="h-5 w-5 text-blue-700" />
              <h3 className="mt-4 text-base font-semibold text-neutral-900">03. Kontrol Privasi</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                Pilih akses publik, hanya lewat link, atau kunci dokumen dengan password terenkripsi di server.
              </p>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-6">
              <QrCode className="h-5 w-5 text-blue-700" />
              <h3 className="mt-4 text-base font-semibold text-neutral-900">04. Tautan, QR &amp; Embed</h3>
              <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                Bagikan link unik, unduh kode QR siap cetak, atau sematkan ke blog sekolah dan situs web Anda.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="mt-auto border-t border-neutral-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-xs text-neutral-500 sm:flex-row sm:items-center sm:px-6">
          <p>© {new Date().getFullYear()} Lembar · Aplikasi Flipbook PDF Gratis untuk Indonesia</p>
          <div className="flex items-center gap-6">
            <a
              href="/privasi"
              onClick={(e) => {
                e.preventDefault();
                navigate('/privasi');
              }}
              className="hover:text-neutral-900 transition-colors"
            >
              Kebijakan Privasi
            </a>
            <a
              href="/ketentuan"
              onClick={(e) => {
                e.preventDefault();
                navigate('/ketentuan');
              }}
              className="hover:text-neutral-900 transition-colors"
            >
              Ketentuan Penggunaan
            </a>
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigate('/admin');
              }}
              className="hover:text-neutral-900 transition-colors"
            >
              Moderasi
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
