export type UserRole = 'pengguna' | 'admin';

export interface UserProfile {
  id: string;
  nama: string;
  email: string;
  peran: UserRole;
  diblokir: boolean;
  dibuat_pada: string;
}

export type FlipbookVisibility = 'publik' | 'tautan' | 'password';
export type FlipbookStatus = 'aktif' | 'nonaktif';
export type FlipbookThemePreset = 'galeri' | 'gelap' | 'hangat' | 'minimalis' | 'lapis';

export interface FlipbookTheme {
  preset: FlipbookThemePreset;
  warnaAksen: string;
  warnaLatar: string;
  gambarLatarUrl: string;
  logoUrl: string;
  suaraBalik: boolean;
  sampulTunggal: boolean;
  tampilkanNomorHalaman: boolean;
}

export type HotspotType = 'link' | 'youtube';

export interface Hotspot {
  id: string;
  flipbook_id: string;
  halaman: number;
  x: number;
  y: number;
  lebar: number;
  tinggi: number;
  jenis: HotspotType;
  url: string;
  label?: string;
}

export interface Flipbook {
  id: string;
  pemilik_id: string;
  pemilik_nama?: string;
  slug: string;
  judul: string;
  ukuran: number;
  jumlah_halaman: number;
  visibilitas: FlipbookVisibility;
  hasPassword: boolean;
  tema: FlipbookTheme;
  status: FlipbookStatus;
  dibuat_pada: string;
  total_views?: number;
}

export interface FlipbookStats {
  totalViews: number;
  uniqueSessions: number;
  topPages: Array<{ halaman: number; jumlah: number }>;
}

export interface ReportItem {
  id: string;
  flipbook_id: string;
  flipbook_judul: string;
  flipbook_slug: string;
  flipbook_status: FlipbookStatus;
  pemilik_id: string;
  pemilik_nama: string;
  pemilik_diblokir: boolean;
  alasan: string;
  status: 'menunggu' | 'selesai';
  waktu: string;
}

export const DEFAULT_THEME: FlipbookTheme = {
  preset: 'galeri',
  warnaAksen: '#1D4ED8',
  warnaLatar: '#141619',
  gambarLatarUrl: '',
  logoUrl: '',
  suaraBalik: true,
  sampulTunggal: true,
  tampilkanNomorHalaman: true,
};

export const THEME_PRESETS: Record<
  FlipbookThemePreset,
  {
    nama: string;
    deskripsi: string;
    warnaAksen: string;
    warnaLatar: string;
    teksKontrol: 'light' | 'dark';
  }
> = {
  galeri: {
    nama: 'Studio Gelap',
    deskripsi: 'Latar arsip gelap yang menonjolkan kontras kertas',
    warnaAksen: '#2563EB',
    warnaLatar: '#141619',
    teksKontrol: 'light',
  },
  minimalis: {
    nama: 'Galeri Terang',
    deskripsi: 'Kertas putih bersih dengan bingkai minimalis',
    warnaAksen: '#1D4ED8',
    warnaLatar: '#F3F4F6',
    teksKontrol: 'dark',
  },
  hangat: {
    nama: 'Kertas Arsip',
    deskripsi: 'Nuansa batu kapur lembut untuk bacaan panjang',
    warnaAksen: '#1E3A8A',
    warnaLatar: '#EAE6DF',
    teksKontrol: 'dark',
  },
  lapis: {
    nama: 'Biru Lapis',
    deskripsi: 'Meja baca biru tua berwibawa untuk publikasi resmi',
    warnaAksen: '#3B82F6',
    warnaLatar: '#0F172A',
    teksKontrol: 'light',
  },
  gelap: {
    nama: 'Hutan Malam',
    deskripsi: 'Latar hijau pinus gelap yang teduh di mata',
    warnaAksen: '#10B981',
    warnaLatar: '#0D1B17',
    teksKontrol: 'light',
  },
};
