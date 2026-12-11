import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Download, ExternalLink, Shield, ShieldAlert, Upload, UserX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { navigate } from '../lib/router';
import { Flipbook, ReportItem, UserProfile } from '../types';

export function AdminPage() {
  const { user, authLoading, updateUser, apiFetch } = useAuth();

  const [statusLoading, setStatusLoading] = useState(true);
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  const [reports, setReports] = useState<ReportItem[]>([]);
  const [allFlipbooks, setAllFlipbooks] = useState<Flipbook[]>([]);
  const [modError, setModError] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const loadAdminStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await apiFetch('/api/admin/status');
      const data = (await res.json()) as {
        isAdmin?: boolean;
        requiresSetup?: boolean;
      };
      setIsAdmin(Boolean(data.isAdmin));
      setRequiresSetup(Boolean(data.requiresSetup));
    } catch {
      // ignore
    } finally {
      setStatusLoading(false);
    }
  }, [apiFetch]);

  const loadReports = useCallback(async () => {
    setModError(null);
    try {
      const res = await apiFetch('/api/admin/reports');
      const data = (await res.json()) as {
        reports?: ReportItem[];
        flipbooks?: Flipbook[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Gagal memuat laporan.');
      setReports(data.reports || []);
      setAllFlipbooks(data.flipbooks || []);
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Gagal memuat data moderasi.');
    }
  }, [apiFetch]);

  useEffect(() => {
    if (!authLoading) {
      void loadAdminStatus();
    }
  }, [authLoading, loadAdminStatus]);

  useEffect(() => {
    if (isAdmin) {
      void loadReports();
    }
  }, [isAdmin, loadReports]);

  const handleClaimOrVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    setClaiming(true);
    try {
      const res = await apiFetch('/api/admin/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = (await res.json()) as { user?: UserProfile; error?: string };
      if (!res.ok || !data.user) {
        throw new Error(data.error || 'Verifikasi admin gagal.');
      }
      updateUser(data.user);
      setIsAdmin(true);
      setPasscode('');
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Gagal memverifikasi admin.');
    } finally {
      setClaiming(false);
    }
  };

  const toggleFlipbookStatus = async (id: string, nextStatus: 'aktif' | 'nonaktif') => {
    try {
      const res = await apiFetch(`/api/admin/flipbooks/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        await loadReports();
      }
    } catch {
      // ignore
    }
  };

  const toggleBlockOwner = async (ownerId: string, block: boolean) => {
    try {
      const res = await apiFetch(`/api/admin/users/${ownerId}/block`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ diblokir: block }),
      });
      if (res.ok) {
        await loadReports();
      }
    } catch {
      // ignore
    }
  };

  const resolveReport = async (reportId: string) => {
    try {
      const res = await apiFetch(`/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'selesai' }),
      });
      if (res.ok) {
        await loadReports();
      }
    } catch {
      // ignore
    }
  };

  const handleExportBackup = async () => {
    setModError(null);
    setBackupMsg(null);
    setBackingUp(true);
    try {
      const res = await apiFetch('/api/admin/backup/export');
      if (!res.ok) throw new Error('Gagal mengekspor cadangan data.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `lembar-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupMsg('File cadangan lengkap berhasil diunduh.');
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Gagal mengekspor cadangan.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleRestoreBackup = async (file: File | undefined) => {
    if (!file) return;
    setModError(null);
    setBackupMsg(null);
    setBackingUp(true);
    try {
      const text = await file.text();
      const res = await apiFetch('/api/admin/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: text,
      });
      const data = (await res.json()) as {
        restoredFlipbooks?: number;
        restoredUsers?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || 'Gagal memulihkan cadangan.');
      await loadReports();
      setBackupMsg(
        `Pemulihan berhasil: ${data.restoredFlipbooks ?? 0} flipbook dan ${data.restoredUsers ?? 0} akun digabungkan.`,
      );
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Gagal memulihkan cadangan.');
    } finally {
      setBackingUp(false);
    }
  };

  if (authLoading || statusLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="h-40 animate-pulse rounded-xl bg-neutral-200" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center px-4">
        <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center">
          <Shield className="mx-auto h-8 w-8 text-blue-700" />
          <h1 className="mt-4 font-display text-2xl font-semibold text-neutral-950">Panel Moderasi Admin</h1>
          <p className="mt-2 text-sm text-neutral-600">
            Masuk terlebih dahulu ke akun Anda untuk mengakses atau mengklaim peran moderator admin.
          </p>
          <button
            type="button"
            onClick={() => navigate('/masuk?next=/admin')}
            className="mt-6 h-10 rounded-lg bg-blue-700 px-6 text-sm font-medium text-white hover:bg-blue-800"
          >
            Masuk Terlebih Dahulu
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md flex-col justify-center px-4">
        <form
          onSubmit={handleClaimOrVerify}
          className="rounded-xl border border-neutral-200 bg-white p-6 sm:p-8 shadow-xs"
        >
          <Shield className="h-7 w-7 text-blue-700" />
          <h1 className="mt-4 font-display text-2xl font-semibold text-neutral-950">
            {requiresSetup ? 'Klaim Akses Admin Pertama' : 'Verifikasi Sandi Admin'}
          </h1>
          <p className="mt-2 text-sm text-neutral-600">
            {requiresSetup
              ? 'Belum ada moderator admin yang ditetapkan. Buat kata sandi admin pertama Anda untuk mengaktifkan panel moderasi.'
              : 'Masukkan kata sandi admin (atau nilai ADMIN_PASSCODE di server) untuk membuka panel moderasi.'}
          </p>

          <div className="mt-5">
            <label htmlFor="admin-passcode" className="block text-xs font-medium text-neutral-700">
              {requiresSetup ? 'Buat Kata Sandi Admin (min. 6 karakter)' : 'Kata Sandi Admin'}
            </label>
            <input
              id="admin-passcode"
              type="password"
              required
              minLength={requiresSetup ? 6 : 1}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="mt-1.5 h-10 w-full rounded-lg border border-neutral-300 px-3 text-sm focus:border-blue-600 focus:outline-none"
            />
          </div>

          {claimError && (
            <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {claimError}
            </div>
          )}

          <button
            type="submit"
            disabled={claiming}
            className="mt-5 h-10 w-full rounded-lg bg-blue-700 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {claiming ? 'Memproses...' : requiresSetup ? 'Tetapkan & Masuk Admin' : 'Verifikasi Akses Admin'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 space-y-10">
      <div className="flex flex-col justify-between gap-4 border-b border-neutral-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-neutral-500">Moderator: {user.nama}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-neutral-950">Panel Moderasi Konten</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(e) => {
              void handleRestoreBackup(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={backingUp}
            onClick={() => void handleExportBackup()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Unduh Cadangan</span>
          </button>
          <button
            type="button"
            disabled={backingUp}
            onClick={() => restoreInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Pulihkan Cadangan</span>
          </button>
        </div>
      </div>

      {backupMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800">
          {backupMsg}
        </div>
      )}
      {modError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {modError}
        </div>
      )}

      {/* Reports Queue */}
      <section>
        <h2 className="text-lg font-semibold text-neutral-900">Laporan Pengguna ({reports.length})</h2>
        {reports.length === 0 ? (
          <div className="mt-4 rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500">
            Tidak ada laporan masuk saat ini.
          </div>
        ) : (
          <div className="mt-4 divide-y divide-neutral-200 overflow-hidden rounded-xl border border-neutral-200 bg-white">
            {reports.map((rep) => (
              <div key={rep.id} className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                    <span className="font-semibold text-neutral-900">{rep.flipbook_judul}</span>
                    <span aria-hidden="true">·</span>
                    <span>Pemilik: {rep.pemilik_nama}</span>
                    <span aria-hidden="true">·</span>
                    <span className={rep.status === 'selesai' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
                      {rep.status === 'selesai' ? 'Selesai ditinjau' : 'Menunggu tinjauan'}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-neutral-700">{rep.alasan}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {rep.flipbook_slug && (
                    <button
                      type="button"
                      onClick={() => navigate(`/b/${rep.flipbook_slug}`)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-neutral-300 px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Tinjau</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      void toggleFlipbookStatus(
                        rep.flipbook_id,
                        rep.flipbook_status === 'aktif' ? 'nonaktif' : 'aktif',
                      )
                    }
                    className={`inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-xs font-medium ${
                      rep.flipbook_status === 'aktif'
                        ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>{rep.flipbook_status === 'aktif' ? 'Nonaktifkan Flipbook' : 'Aktifkan Kembali'}</span>
                  </button>
                  {rep.pemilik_id && rep.pemilik_id !== user.id && (
                    <button
                      type="button"
                      onClick={() => void toggleBlockOwner(rep.pemilik_id, !rep.pemilik_diblokir)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg border border-neutral-300 px-3 text-xs font-medium text-neutral-800 hover:bg-neutral-100"
                    >
                      <UserX className="h-3.5 w-3.5" />
                      <span>{rep.pemilik_diblokir ? 'Buka Blokir Akun' : 'Blokir Akun'}</span>
                    </button>
                  )}
                  {rep.status === 'menunggu' && (
                    <button
                      type="button"
                      onClick={() => void resolveReport(rep.id)}
                      className="inline-flex h-9 items-center gap-1 rounded-lg bg-blue-700 px-3 text-xs font-medium text-white hover:bg-blue-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Tandai Selesai</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* All Flipbooks Overview */}
      <section>
        <h2 className="text-lg font-semibold text-neutral-900">Semua Flipbook ({allFlipbooks.length})</h2>
        <div className="mt-4 overflow-x-auto rounded-xl border border-neutral-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-neutral-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Judul</th>
                <th className="px-4 py-3 font-semibold">Pemilik</th>
                <th className="px-4 py-3 font-semibold">Visibilitas</th>
                <th className="px-4 py-3 font-semibold text-right">Dibuka</th>
                <th className="px-4 py-3 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {allFlipbooks.map((fb) => (
                <tr key={fb.id} className="hover:bg-neutral-50/70">
                  <td className="px-4 py-3 font-medium text-neutral-900">
                    <a
                      href={`/b/${fb.slug}`}
                      onClick={(e) => {
                        e.preventDefault();
                        navigate(`/b/${fb.slug}`);
                      }}
                      className="hover:text-blue-700"
                    >
                      {fb.judul}
                    </a>
                  </td>
                  <td className="px-4 py-3 text-neutral-600">{fb.pemilik_nama}</td>
                  <td className="px-4 py-3 text-neutral-600">{fb.visibilitas}</td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums text-neutral-700">
                    {fb.total_views || 0}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        void toggleFlipbookStatus(fb.id, fb.status === 'aktif' ? 'nonaktif' : 'aktif')
                      }
                      className={`rounded px-2.5 py-1 text-xs font-medium ${
                        fb.status === 'aktif'
                          ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                          : 'bg-red-50 text-red-700 hover:bg-red-100'
                      }`}
                    >
                      {fb.status === 'aktif' ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
