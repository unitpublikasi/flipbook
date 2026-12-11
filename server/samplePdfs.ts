import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

export async function generateTeachingGuidePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontSerif = await doc.embedFont(StandardFonts.TimesRoman);
  const fontSerifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const fontSans = await doc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const width = 595;
  const height = 842; // A4 Portrait

  // Cover Page
  {
    const page = doc.addPage([width, height]);
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.08, 0.14, 0.27) });
    page.drawRectangle({ x: 48, y: height - 110, width: 72, height: 4, color: rgb(0.38, 0.65, 0.98) });

    page.drawText('EDISI PUSTAKA DIGITAL · 2026', {
      x: 48,
      y: height - 90,
      size: 10,
      font: fontSansBold,
      color: rgb(0.75, 0.85, 0.98),
    });

    page.drawText('Panduan Praktis', {
      x: 48,
      y: height - 220,
      size: 40,
      font: fontSerifBold,
      color: rgb(1, 1, 1),
    });
    page.drawText('Mengajar Interaktif', {
      x: 48,
      y: height - 270,
      size: 40,
      font: fontSerifBold,
      color: rgb(1, 1, 1),
    });
    page.drawText('dengan Flipbook', {
      x: 48,
      y: height - 320,
      size: 40,
      font: fontSerifBold,
      color: rgb(0.58, 0.77, 0.99),
    });

    page.drawText(
      'Modul ringkas untuk guru, dosen, dan fasilitator di Indonesia\ndalam menyusun bahan ajar digital yang ringan dibuka di ponsel.',
      {
        x: 48,
        y: height - 395,
        size: 13,
        lineHeight: 20,
        font: fontSans,
        color: rgb(0.84, 0.89, 0.96),
      },
    );

    page.drawRectangle({ x: 48, y: 80, width: width - 96, height: 1, color: rgb(0.25, 0.35, 0.52) });
    page.drawText('Diterbitkan oleh Lembar Studio · Contoh Dokumen Publik', {
      x: 48,
      y: 54,
      size: 10,
      font: fontSans,
      color: rgb(0.68, 0.76, 0.88),
    });
  }

  const chapters = [
    {
      num: 'BAB 01',
      title: 'Mengapa Format Flipbook Membantu Siswa Fokus',
      lead: 'Dokumen PDF panjang sering kali terasa melelahkan saat digulir tanpa henti di layar ponsel. Penyajian per lembar memberi jeda visual yang alami.',
      bullets: [
        'Struktur dua halaman di layar laptop meniru pengalaman membaca buku cetak.',
        'Satu halaman penuh di ponsel menjaga ukuran huruf tetap nyaman dibaca.',
        'Daftar thumbnail membantu siswa melompat langsung ke bab yang dibutuhkan.',
      ],
      tip: 'Gunakan ukuran huruf minimal 11pt saat mengekspor materi dari Word atau Canva ke PDF.',
    },
    {
      num: 'BAB 02',
      title: 'Menyisipkan Tautan & Video Pembelajaran',
      lead: 'Halaman statis dapat diperkaya dengan hotspot interaktif tepat di atas ilustrasi atau kotak latihan soal tanpa mengubah file PDF asli.',
      bullets: [
        'Tautkan formulir kuis daring atau lembar kerja langsung di pojok halaman.',
        'Sematkan video penjelasan YouTube agar siswa tidak perlu berpindah tab.',
        'Posisi hotspot disimpan dalam persentase sehingga tetap presisi saat dizoom.',
      ],
      tip: 'Coba klik penanda video pada halaman ini saat membuka pembaca interaktif.',
    },
    {
      num: 'BAB 03',
      title: 'Berbagi Aman untuk Kelas & Organisasi',
      lead: 'Tidak semua materi ajar ditujukan untuk publik luas. Pengajar dapat mengatur tingkat privasi sesuai kebutuhan rombongan belajar.',
      bullets: [
        'Publik: dapat ditemukan dan dibaca siapa saja lewat tautan.',
        'Hanya lewat link: tidak tampil di indeks umum, cocok untuk modul internal.',
        'Berpassword: file PDF terkunci dan hanya terbuka setelah kata sandi benar.',
      ],
      tip: 'Unduh kode QR dari menu Bagikan untuk dicetak di lembar tugas atau papan pengumuman.',
    },
    {
      num: 'BAB 04',
      title: 'Optimasi Ukuran File Sebelum Mengunggah',
      lead: 'Meskipun Lembar mendukung PDF hingga 20 MB dan 200 halaman, file yang ringkas akan terbuka jauh lebih cepat pada jaringan seluler.',
      bullets: [
        'Kompres gambar resolusi cetak (300 DPI) menjadi standar layar (150 DPI).',
        'Hindari menyematkan font berlebih apabila tidak diperlukan.',
        'Lembar hanya merender halaman aktif beserta tetangganya agar RAM ponsel tetap ringan.',
      ],
      tip: 'Rata-rata modul 30 halaman cukup berukuran 2 hingga 5 MB untuk hasil tajam.',
    },
    {
      num: 'BAB 05',
      title: 'Membaca Statistik Keterlibatan Pembaca',
      lead: 'Pantau halaman mana yang paling sering dibuka untuk mengevaluasi bagian materi yang paling menarik atau membutuhkan penjelasan tambahan.',
      bullets: [
        'Pencatatan bersifat anonim tanpa menyimpan identitas pribadi siswa.',
        'Grafik halaman terpopuler tampil langsung di menu Pengaturan & Statistik.',
        'Cocok untuk laporan kegiatan literasi sekolah maupun evaluasi pelatihan UMKM.',
      ],
      tip: 'Gunakan statistik ini untuk menentukan halaman mana yang perlu ditambah video penjelas.',
    },
  ];

  chapters.forEach((ch, idx) => {
    const page = doc.addPage([width, height]);
    // Clean gallery white background
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.99, 0.99, 0.98) });

    // Header bar
    page.drawText(`${ch.num}  ·  PANDUAN MENGAJAR DIGITAL`, {
      x: 52,
      y: height - 56,
      size: 9,
      font: fontSansBold,
      color: rgb(0.12, 0.31, 0.85),
    });
    page.drawRectangle({ x: 52, y: height - 68, width: width - 104, height: 0.75, color: rgb(0.86, 0.87, 0.89) });

    page.drawText(ch.title, {
      x: 52,
      y: height - 116,
      size: 24,
      maxWidth: width - 104,
      lineHeight: 30,
      font: fontSerifBold,
      color: rgb(0.09, 0.09, 0.11),
    });

    page.drawText(ch.lead, {
      x: 52,
      y: height - 196,
      size: 13,
      maxWidth: width - 104,
      lineHeight: 20,
      font: fontSerif,
      color: rgb(0.28, 0.29, 0.33),
    });

    let cursorY = height - 290;
    ch.bullets.forEach((b, bIdx) => {
      page.drawRectangle({
        x: 52,
        y: cursorY - 12,
        width: 24,
        height: 24,
        color: rgb(0.93, 0.95, 0.99),
      });
      page.drawText(`0${bIdx + 1}`, {
        x: 58,
        y: cursorY - 4,
        size: 10,
        font: fontSansBold,
        color: rgb(0.12, 0.31, 0.85),
      });
      page.drawText(b, {
        x: 90,
        y: cursorY,
        size: 12,
        maxWidth: width - 144,
        lineHeight: 18,
        font: fontSans,
        color: rgb(0.15, 0.16, 0.19),
      });
      cursorY -= 72;
    });

    // Editorial callout box (hairline border all-around, no left thick stripe)
    page.drawRectangle({
      x: 52,
      y: 130,
      width: width - 104,
      height: 92,
      color: rgb(0.96, 0.97, 0.99),
      borderColor: rgb(0.82, 0.86, 0.93),
      borderWidth: 1,
    });
    page.drawText('CATATAN PRAKTIK', {
      x: 70,
      y: 196,
      size: 9,
      font: fontSansBold,
      color: rgb(0.12, 0.31, 0.85),
    });
    page.drawText(ch.tip, {
      x: 70,
      y: 172,
      size: 11.5,
      maxWidth: width - 140,
      lineHeight: 17,
      font: fontSans,
      color: rgb(0.2, 0.22, 0.27),
    });

    // Footer
    page.drawRectangle({ x: 52, y: 68, width: width - 104, height: 0.5, color: rgb(0.86, 0.87, 0.89) });
    page.drawText('Lembar Studio', {
      x: 52,
      y: 48,
      size: 9,
      font: fontSans,
      color: rgb(0.45, 0.47, 0.52),
    });
    page.drawText(`Halaman ${idx + 2}`, {
      x: width - 108,
      y: 48,
      size: 9,
      font: fontSansBold,
      color: rgb(0.35, 0.37, 0.42),
    });
  });

  // Back Cover
  {
    const page = doc.addPage([width, height]);
    page.drawRectangle({ x: 0, y: 0, width, height, color: rgb(0.96, 0.96, 0.95) });
    page.drawText('Siap Membuat Flipbook Sendiri?', {
      x: 52,
      y: height / 2 + 40,
      size: 26,
      font: fontSerifBold,
      color: rgb(0.09, 0.09, 0.11),
    });
    page.drawText(
      'Unggah dokumen PDF Anda di halaman Beranda untuk langsung mencobanya di browser secara gratis.',
      {
        x: 52,
        y: height / 2 - 4,
        size: 13,
        maxWidth: width - 104,
        lineHeight: 20,
        font: fontSans,
        color: rgb(0.32, 0.34, 0.38),
      },
    );
  }

  return doc.save();
}

export async function generateUmkmCatalogPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fontSerifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const fontSans = await doc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Landscape format (16:10 / A4 Landscape) to demonstrate landscape flipbook adaptation
  const width = 842;
  const height = 595;

  const slides = [
    {
      kicker: 'KATALOG UMKM NUSANTARA · EDISI 2026',
      title: 'Anyaman & Keramik Studio Bumi',
      subtitle: 'Karya tangan perajin Jawa Tengah dan Bali untuk ruang hunian modern.',
      bg: rgb(0.09, 0.12, 0.11),
      fg: rgb(0.98, 0.98, 0.97),
      accent: rgb(0.2, 0.72, 0.55),
      price: 'Katalog Resmi · 6 Halaman',
    },
    {
      kicker: 'KOLEKSI 01 · RUANG MAKAN',
      title: 'Set Piring Batu Kasar (4 Buah)',
      subtitle: 'Dibakar pada suhu 1.240°C dengan glasir abu alami yang aman untuk makanan dan mesin pencuci piring.',
      bg: rgb(0.98, 0.98, 0.97),
      fg: rgb(0.1, 0.11, 0.12),
      accent: rgb(0.12, 0.31, 0.85),
      price: 'Rp 485.000 / set · Siap Kirim',
    },
    {
      kicker: 'KOLEKSI 02 · PENYIMPANAN',
      title: 'Keranjang Rotan Lipat Lingkar',
      subtitle: 'Dianyam rapat menggunakan rotan Kalimantan pilihan dengan finishing minyak lilin lebah tanpa pelitur sintetis.',
      bg: rgb(0.96, 0.95, 0.93),
      fg: rgb(0.12, 0.11, 0.1),
      accent: rgb(0.12, 0.31, 0.85),
      price: 'Rp 290.000 / unit · Diameter 38 cm',
    },
    {
      kicker: 'KOLEKSI 03 · PENCAHAYAAN',
      title: 'Kap Lampu Gantung Bambu Petung',
      subtitle: 'Menghasilkan bias cahaya hangat berpola geometris untuk meja makan atau sudut baca kafe.',
      bg: rgb(0.98, 0.98, 0.97),
      fg: rgb(0.1, 0.11, 0.12),
      accent: rgb(0.12, 0.31, 0.85),
      price: 'Rp 640.000 / unit · Termasuk Kabel Linen',
    },
    {
      kicker: 'PEMESANAN & KEMITRAAN',
      title: 'Pemesanan Grosir & Ekspor',
      subtitle: 'Tersedia harga khusus untuk restoran, hotel, dan peritel di seluruh Indonesia dengan pengemasan kayu aman.',
      bg: rgb(0.1, 0.15, 0.24),
      fg: rgb(0.98, 0.98, 0.99),
      accent: rgb(0.42, 0.68, 0.98),
      price: 'Minimum order 10 unit · Estimasi produksi 14 hari',
    },
  ];

  slides.forEach((s, idx) => {
    const page = doc.addPage([width, height]);
    page.drawRectangle({ x: 0, y: 0, width, height, color: s.bg });

    // Decorative geometric card inside slide
    page.drawRectangle({
      x: width - 310,
      y: 72,
      width: 248,
      height: height - 144,
      color: s.accent,
      opacity: 0.14,
      borderColor: s.accent,
      borderWidth: 1.5,
    });
    page.drawText(`0${idx + 1}`, {
      x: width - 210,
      y: height / 2 - 20,
      size: 64,
      font: fontSerifBold,
      color: s.accent,
    });

    page.drawText(s.kicker, {
      x: 64,
      y: height - 88,
      size: 10,
      font: fontSansBold,
      color: s.accent,
    });

    page.drawText(s.title, {
      x: 64,
      y: height - 160,
      size: 32,
      maxWidth: 420,
      lineHeight: 38,
      font: fontSerifBold,
      color: s.fg,
    });

    page.drawText(s.subtitle, {
      x: 64,
      y: height - 275,
      size: 14,
      maxWidth: 420,
      lineHeight: 22,
      font: fontSans,
      color: s.fg,
      opacity: 0.82,
    });

    page.drawText(s.price, {
      x: 64,
      y: 112,
      size: 13,
      font: fontSansBold,
      color: s.accent,
    });

    page.drawText(`Halaman ${idx + 1} dari ${slides.length}`, {
      x: 64,
      y: 64,
      size: 10,
      font: fontSans,
      color: s.fg,
      opacity: 0.6,
    });
  });

  return doc.save();
}
