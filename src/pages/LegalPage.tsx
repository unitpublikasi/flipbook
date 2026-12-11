import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { navigate } from '../lib/router';

interface LegalPageProps {
  docType: 'privasi' | 'ketentuan';
}

export function LegalPage({ docType }: LegalPageProps) {
  const isPrivacy = docType === 'privasi';

  return (
    <article className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <button
        type="button"
        onClick={() => navigate('/')}
        className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-neutral-900"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        <span>Kembali ke Beranda</span>
      </button>

      <header className="mt-6 border-b border-neutral-200 pb-6">
        <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">
          Dokumen Resmi · Lembar
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-neutral-950 sm:text-4xl">
          {isPrivacy ? 'Kebijakan Privasi' : 'Ketentuan Penggunaan'}
        </h1>
        <p className="mt-2 text-xs text-neutral-500">Diperbarui Desember 2026</p>
      </header>

      {isPrivacy ? (
        <div className="mt-8 space-y-6 text-base leading-relaxed text-neutral-700">
          <section>
            <h2 className="font-display text-xl font-semibold text-neutral-900">1. Pemrosesan PDF Lokal</h2>
            <p className="mt-2">
              Saat Anda membuka file PDF melalui fitur pembaca lokal tanpa masuk ke akun, dokumen diproses
              sepenuhnya di memori browser Anda menggunakan PDF.js. File tidak dikirim maupun disimpan di server
              Lembar.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold text-neutral-900">2. Data Akun &amp; Flipbook Tersimpan</h2>
            <p className="mt-2">
              Jika Anda membuat akun dan memilih menyimpan flipbook untuk dibagikan, kami menyimpan nama, alamat
              email, hash kata sandi terenkripsi, file PDF, serta pengaturan tema dan hotspot yang Anda buat.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold text-neutral-900">3. Statistik Pembaca Anonim</h2>
            <p className="mt-2">
              Pencatatan jumlah kunjungan halaman menggunakan pengenal sesi acak sementara dan tidak mengumpulkan
              identitas pribadi, lokasi presisi, maupun cookie pelacakan iklan.
            </p>
          </section>
        </div>
      ) : (
        <div className="mt-8 space-y-6 text-base leading-relaxed text-neutral-700">
          <section>
            <h2 className="font-display text-xl font-semibold text-neutral-900">1. Penggunaan Layanan</h2>
            <p className="mt-2">
              Lembar disediakan secara gratis untuk guru, institusi pendidikan, UMKM, dan organisasi dalam
              mempublikasikan dokumen PDF sebagai buku digital interaktif.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold text-neutral-900">2. Batasan Teknis</h2>
            <p className="mt-2">
              Setiap file PDF dibatasi maksimal 20 MB dan 200 halaman, dengan kuota awal 10 flipbook per akun
              terdaftar agar layanan tetap cepat dan gratis bagi seluruh pengguna.
            </p>
          </section>

          <section>
            <h2 className="font-display text-xl font-semibold text-neutral-900">3. Konten yang Dilarang</h2>
            <p className="mt-2">
              Pengguna dilarang mengunggah dokumen yang melanggar hak cipta, memuat materi berbahaya, penipuan, atau
              tautan hotspot berbahaya. Moderator berhak menonaktifkan flipbook maupun akun berdasarkan laporan yang
              terverifikasi.
            </p>
          </section>
        </div>
      )}
    </article>
  );
}
