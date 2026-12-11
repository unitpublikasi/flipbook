import crypto from 'crypto';
import dotenv from 'dotenv';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_THEME,
  Flipbook,
  FlipbookStatus,
  FlipbookTheme,
  FlipbookVisibility,
  Hotspot,
  ReportItem,
  UserProfile,
} from './src/types';
import { generateTeachingGuidePdf, generateUmkmCatalogPdf } from './server/samplePdfs';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR =
  process.env.DATA_DIR && process.env.DATA_DIR.trim().length > 0
    ? path.resolve(process.env.DATA_DIR.trim())
    : path.resolve(ROOT_DIR, 'data');
const PDF_DIR = path.resolve(DATA_DIR, 'pdfs');
const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');
const ASSET_DIR = path.resolve(DATA_DIR, 'assets');
const DB_FILE = path.resolve(DATA_DIR, 'db.json');
const DB_BACKUP_FILE = path.resolve(DATA_DIR, 'db.backup.json');

const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_ASSET_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_FLIPBOOKS_PER_USER = 10;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_COOKIE_NAME = 'lembar_session';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

interface StoredUser extends UserProfile {
  passwordHash: string;
}

interface StoredFlipbook extends Omit<Flipbook, 'hasPassword' | 'pemilik_nama' | 'total_views'> {
  file_key: string;
  password_hash: string | null;
}

interface StoredView {
  id: string;
  flipbook_id: string;
  halaman: number;
  sesi_anonim: string;
  waktu: string;
}

interface StoredReport {
  id: string;
  flipbook_id: string;
  alasan: string;
  status: 'menunggu' | 'selesai';
  waktu: string;
}

interface DatabaseSchema {
  users: StoredUser[];
  flipbooks: StoredFlipbook[];
  hotspots: Hotspot[];
  views: StoredView[];
  reports: StoredReport[];
  adminPasscodeHash: string | null;
}

function ensureDirectories() {
  for (const dir of [DATA_DIR, PDF_DIR, UPLOAD_DIR, ASSET_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(secret, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function signToken(payload: Record<string, unknown>, ttlSeconds: number): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const body = Buffer.from(JSON.stringify({ ...payload, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken<T extends Record<string, unknown>>(token: string): T | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [body, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & { exp?: number };
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function safeResolveInDir(baseDir: string, fileName: string): string | null {
  const cleanName = path.basename(fileName);
  if (!cleanName || cleanName !== fileName) return null;
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function isValidHttpUrl(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  if (value.startsWith('/api/assets/')) return true;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isValidExternalHttpUrl(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function sanitizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

// In-memory rate limiter
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
  if (timestamps.length >= maxRequests) {
    rateBuckets.set(key, timestamps);
    return false;
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return true;
}

function rateLimitMiddleware(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit(`${bucketName}:${ip}`, maxRequests, windowMs)) {
      res.status(429).json({ error: 'Terlalu banyak permintaan. Silakan tunggu sebentar sebelum mencoba lagi.' });
      return;
    }
    next();
  };
}

let db: DatabaseSchema = {
  users: [],
  flipbooks: [],
  hotspots: [],
  views: [],
  reports: [],
  adminPasscodeHash: null,
};

function migrateDbSchema(parsed: Partial<DatabaseSchema>): DatabaseSchema {
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    flipbooks: Array.isArray(parsed.flipbooks)
      ? parsed.flipbooks.map((fb) => ({
          ...fb,
          tema: { ...DEFAULT_THEME, ...(fb.tema || {}) },
          status: fb.status === 'nonaktif' ? 'nonaktif' : 'aktif',
        }))
      : [],
    hotspots: Array.isArray(parsed.hotspots) ? parsed.hotspots : [],
    views: Array.isArray(parsed.views) ? parsed.views : [],
    reports: Array.isArray(parsed.reports) ? parsed.reports : [],
    adminPasscodeHash: typeof parsed.adminPasscodeHash === 'string' ? parsed.adminPasscodeHash : null,
  };
}

function saveDb() {
  if (fs.existsSync(DB_FILE)) {
    try {
      fs.copyFileSync(DB_FILE, DB_BACKUP_FILE);
    } catch {
      // ignore backup copy error
    }
  }
  const tempPath = `${DB_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempPath, DB_FILE);
}

async function initDb() {
  ensureDirectories();
  const hadExistingDb = fs.existsSync(DB_FILE);

  if (hadExistingDb) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      db = migrateDbSchema(JSON.parse(raw) as Partial<DatabaseSchema>);
    } catch (err) {
      console.error('Gagal membaca db.json utama, mencoba memulihkan dari cadangan:', err);
      try {
        const corruptCopy = path.resolve(DATA_DIR, `db.corrupt.${Date.now()}.json`);
        fs.copyFileSync(DB_FILE, corruptCopy);
      } catch {
        // ignore
      }
      if (fs.existsSync(DB_BACKUP_FILE)) {
        const backupRaw = fs.readFileSync(DB_BACKUP_FILE, 'utf8');
        db = migrateDbSchema(JSON.parse(backupRaw) as Partial<DatabaseSchema>);
        saveDb();
      } else {
        throw err;
      }
    }
  } else if (fs.existsSync(DB_BACKUP_FILE)) {
    try {
      const backupRaw = fs.readFileSync(DB_BACKUP_FILE, 'utf8');
      db = migrateDbSchema(JSON.parse(backupRaw) as Partial<DatabaseSchema>);
      saveDb();
    } catch {
      // ignore
    }
  }

  // Ensure sample PDFs exist on disk
  const guidePath = safeResolveInDir(PDF_DIR, 'sample-panduan-mengajar.pdf');
  const catalogPath = safeResolveInDir(PDF_DIR, 'sample-katalog-umkm.pdf');
  if (guidePath && !fs.existsSync(guidePath)) {
    fs.writeFileSync(guidePath, await generateTeachingGuidePdf());
  }
  if (catalogPath && !fs.existsSync(catalogPath)) {
    fs.writeFileSync(catalogPath, await generateUmkmCatalogPdf());
  }

  // Seed initial sample flipbooks ONLY on fresh install (never overwrite or re-seed after updates)
  if (!hadExistingDb && db.flipbooks.length === 0) {
    const sampleOwnerId = 'user-lembar-studio';
    if (!db.users.some((u) => u.id === sampleOwnerId)) {
      db.users.push({
        id: sampleOwnerId,
        nama: 'Redaksi Lembar',
        email: 'redaksi@lembar.id',
        peran: 'pengguna',
        diblokir: false,
        dibuat_pada: new Date().toISOString(),
        passwordHash: hashSecret(crypto.randomBytes(24).toString('hex')),
      });
    }

    const guideStat = guidePath ? fs.statSync(guidePath).size : 18000;
    const catalogStat = catalogPath ? fs.statSync(catalogPath).size : 14000;

    const fb1Id = 'fb-sample-panduan';
    const fb2Id = 'fb-sample-katalog';

    db.flipbooks.push(
      {
        id: fb1Id,
        pemilik_id: sampleOwnerId,
        slug: 'panduan-mengajar-digital',
        judul: 'Panduan Praktis Mengajar Interaktif dengan Flipbook',
        file_key: 'pdfs/sample-panduan-mengajar.pdf',
        ukuran: guideStat,
        jumlah_halaman: 7,
        visibilitas: 'publik',
        password_hash: null,
        tema: {
          ...DEFAULT_THEME,
          preset: 'galeri',
          warnaAksen: '#2563EB',
          warnaLatar: '#141619',
          suaraBalik: true,
          sampulTunggal: true,
        },
        status: 'aktif',
        dibuat_pada: new Date().toISOString(),
      },
      {
        id: fb2Id,
        pemilik_id: sampleOwnerId,
        slug: 'katalog-kerajinan-nusantara',
        judul: 'Katalog Anyaman & Keramik Studio Bumi 2026',
        file_key: 'pdfs/sample-katalog-umkm.pdf',
        ukuran: catalogStat,
        jumlah_halaman: 5,
        visibilitas: 'publik',
        password_hash: null,
        tema: {
          ...DEFAULT_THEME,
          preset: 'hangat',
          warnaAksen: '#1E3A8A',
          warnaLatar: '#EAE6DF',
          suaraBalik: true,
          sampulTunggal: true,
        },
        status: 'aktif',
        dibuat_pada: new Date().toISOString(),
      },
    );

    // Sample interactive hotspots so visitors immediately experience interactive hotspots
    db.hotspots.push(
      {
        id: 'hs-sample-1',
        flipbook_id: fb1Id,
        halaman: 3,
        x: 62,
        y: 72,
        lebar: 28,
        tinggi: 10,
        jenis: 'youtube',
        url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
        label: 'Tonton Contoh Video Penjelasan',
      },
      {
        id: 'hs-sample-2',
        flipbook_id: fb1Id,
        halaman: 4,
        x: 10,
        y: 74,
        lebar: 32,
        tinggi: 9,
        jenis: 'link',
        url: 'https://www.kemdikbud.go.id',
        label: 'Buka Tautan Referensi Eksternal',
      },
    );

    saveDb();
  }
}

interface AuthedRequest extends Request {
  user?: StoredUser;
}

function parseCookies(req: Request): Record<string, string> {
  const raw = req.headers.cookie;
  if (!raw || typeof raw !== 'string') return {};
  const result: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function setSessionCookie(res: Response, token: string) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

function clearSessionCookie(res: Response) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`,
  );
}

function verifyCookieMutationOrigin(req: Request): boolean {
  if (req.headers['x-requested-with']) {
    return true;
  }
  const originHeader = req.headers.origin;
  if (!originHeader || typeof originHeader !== 'string') {
    return false;
  }
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!hostHeader) return false;
  try {
    const parsedOrigin = new URL(originHeader);
    return parsedOrigin.host === hostHeader;
  } catch {
    return false;
  }
}

function getSessionAuth(req: Request): { user?: StoredUser; viaCookie: boolean } {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    const payload = verifyToken<{ uid: string }>(token);
    if (payload && payload.uid) {
      const user = db.users.find((u) => u.id === payload.uid);
      if (user) return { user, viaCookie: false };
    }
  }

  const cookies = parseCookies(req);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken) {
    const payload = verifyToken<{ uid: string }>(cookieToken);
    if (payload && payload.uid) {
      const user = db.users.find((u) => u.id === payload.uid);
      if (user) return { user, viaCookie: true };
    }
  }

  return { viaCookie: false };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const { user, viaCookie } = getSessionAuth(req);
  if (!user) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu untuk melanjutkan.' });
    return;
  }
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !verifyCookieMutationOrigin(req)) {
    res.status(403).json({ error: 'Permintaan tidak valid atau asal tidak diizinkan.' });
    return;
  }
  if (user.diblokir) {
    res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan oleh moderator.' });
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  const { user, viaCookie } = getSessionAuth(req);
  if (!user) {
    res.status(401).json({ error: 'Silakan masuk sebagai admin terlebih dahulu.' });
    return;
  }
  if (viaCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !verifyCookieMutationOrigin(req)) {
    res.status(403).json({ error: 'Permintaan tidak valid atau asal tidak diizinkan.' });
    return;
  }
  if (user.diblokir) {
    res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan.' });
    return;
  }
  if (user.peran !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak. Halaman ini khusus moderator admin.' });
    return;
  }
  req.user = user;
  next();
}

function toPublicUser(u: StoredUser): UserProfile {
  return {
    id: u.id,
    nama: u.nama,
    email: u.email,
    peran: u.peran,
    diblokir: u.diblokir,
    dibuat_pada: u.dibuat_pada,
  };
}

function toPublicFlipbook(fb: StoredFlipbook): Flipbook {
  const owner = db.users.find((u) => u.id === fb.pemilik_id);
  const totalViews = db.views.filter((v) => v.flipbook_id === fb.id).length;
  return {
    id: fb.id,
    pemilik_id: fb.pemilik_id,
    pemilik_nama: owner?.nama || 'Pengguna Lembar',
    slug: fb.slug,
    judul: fb.judul,
    ukuran: fb.ukuran,
    jumlah_halaman: fb.jumlah_halaman,
    visibilitas: fb.visibilitas,
    hasPassword: Boolean(fb.password_hash),
    tema: fb.tema,
    status: fb.status,
    dibuat_pada: fb.dibuat_pada,
    total_views: totalViews,
  };
}

function resolveFileKeyPath(fileKey: string): string | null {
  if (fileKey.startsWith('pdfs/')) {
    return safeResolveInDir(PDF_DIR, fileKey.slice('pdfs/'.length));
  }
  if (fileKey.startsWith('uploads/')) {
    return safeResolveInDir(UPLOAD_DIR, fileKey.slice('uploads/'.length));
  }
  return null;
}

async function startServer() {
  await initDb();

  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // Public gallery of featured sample / public flipbooks
  app.get('/api/public/flipbooks', (_req, res) => {
    const publicBooks = db.flipbooks
      .filter((fb) => fb.visibilitas === 'publik' && fb.status === 'aktif')
      .slice(0, 12)
      .map(toPublicFlipbook);
    res.json({ flipbooks: publicBooks });
  });

  // Auth: Register
  app.post('/api/auth/register', rateLimitMiddleware('auth-reg', 10, 60_000), (req, res) => {
    const { nama, email, password } = req.body as { nama?: string; email?: string; password?: string };
    const cleanName = String(nama || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    if (cleanName.length < 2 || cleanName.length > 80) {
      res.status(400).json({ error: 'Nama harus antara 2 hingga 80 karakter.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Format alamat email tidak valid.' });
      return;
    }
    if (cleanPass.length < 6 || cleanPass.length > 128) {
      res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
      return;
    }
    if (db.users.some((u) => u.email === cleanEmail)) {
      res.status(409).json({ error: 'Email tersebut sudah terdaftar. Silakan masuk.' });
      return;
    }

    const newUser: StoredUser = {
      id: `usr-${crypto.randomUUID()}`,
      nama: cleanName,
      email: cleanEmail,
      peran: 'pengguna',
      diblokir: false,
      dibuat_pada: new Date().toISOString(),
      passwordHash: hashSecret(cleanPass),
    };
    db.users.push(newUser);
    saveDb();

    const token = signToken({ uid: newUser.id }, SESSION_TTL_SECONDS);
    setSessionCookie(res, token);
    res.status(201).json({ user: toPublicUser(newUser), token });
  });

  // Auth: Login
  app.post('/api/auth/login', rateLimitMiddleware('auth-login', 15, 60_000), (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    const user = db.users.find((u) => u.email === cleanEmail);
    if (!user || !verifySecret(cleanPass, user.passwordHash)) {
      res.status(401).json({ error: 'Email atau kata sandi salah.' });
      return;
    }
    if (user.diblokir) {
      res.status(403).json({ error: 'Akun Anda telah diblokir oleh moderator.' });
      return;
    }

    const token = signToken({ uid: user.id }, SESSION_TTL_SECONDS);
    setSessionCookie(res, token);
    res.json({ user: toPublicUser(user), token });
  });

  // Auth: Logout
  app.post('/api/auth/logout', (req, res) => {
    const cookies = parseCookies(req);
    if (cookies[SESSION_COOKIE_NAME] && !verifyCookieMutationOrigin(req)) {
      res.status(403).json({ error: 'Permintaan tidak valid.' });
      return;
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  // Auth: Me
  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  // POST /api/uploads -> Request temporary upload URL (matches spec!)
  app.post('/api/uploads', requireAuth, rateLimitMiddleware('upload-req', 20, 60_000), (req: AuthedRequest, res) => {
    const userCount = db.flipbooks.filter((f) => f.pemilik_id === req.user!.id).length;
    if (userCount >= MAX_FLIPBOOKS_PER_USER) {
      res.status(400).json({
        error: `Anda sudah mencapai batas ${MAX_FLIPBOOKS_PER_USER} flipbook per akun. Hapus flipbook lama terlebih dahulu.`,
      });
      return;
    }

    const { size } = req.body as { size?: number };
    if (typeof size === 'number' && size > MAX_PDF_BYTES) {
      res.status(400).json({ error: 'Ukuran file melebihi batas maksimum 20 MB.' });
      return;
    }

    const fileId = `${crypto.randomUUID()}.pdf`;
    const uploadToken = signToken({ uid: req.user!.id, fileId }, 600);
    res.json({
      fileKey: `uploads/${fileId}`,
      uploadUrl: `/api/uploads/${encodeURIComponent(fileId)}`,
      uploadToken,
    });
  });

  // PUT /api/uploads/:fileId -> Receive PDF binary & validate %PDF- magic bytes
  app.put(
    '/api/uploads/:fileId',
    requireAuth,
    express.raw({ type: ['application/pdf', 'application/octet-stream'], limit: '21mb' }),
    (req: AuthedRequest, res) => {
      const uploadToken = String(req.headers['x-upload-token'] || '');
      const payload = verifyToken<{ uid: string; fileId: string }>(uploadToken);
      if (!payload || payload.uid !== req.user!.id || payload.fileId !== req.params.fileId) {
        res.status(403).json({ error: 'Token unggah tidak valid atau telah kedaluwarsa.' });
        return;
      }

      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        res.status(400).json({ error: 'File PDF kosong.' });
        return;
      }
      if (buf.length > MAX_PDF_BYTES) {
        res.status(400).json({ error: 'Ukuran file melebihi batas 20 MB.' });
        return;
      }
      // Verify %PDF- magic bytes (not just extension)
      const header = buf.subarray(0, 5).toString('ascii');
      if (header !== '%PDF-') {
        res.status(400).json({ error: 'Isi file bukan dokumen PDF yang valid.' });
        return;
      }

      const destPath = safeResolveInDir(UPLOAD_DIR, payload.fileId);
      if (!destPath) {
        res.status(400).json({ error: 'Nama file tidak valid.' });
        return;
      }
      fs.writeFileSync(destPath, buf);
      res.json({ ok: true, size: buf.length, fileKey: `uploads/${payload.fileId}` });
    },
  );

  // Asset upload (logo / background image)
  app.post(
    '/api/assets',
    requireAuth,
    rateLimitMiddleware('asset-upload', 20, 60_000),
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp', 'application/octet-stream'], limit: '3.5mb' }),
    (req: AuthedRequest, res) => {
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length === 0 || buf.length > MAX_ASSET_BYTES) {
        res.status(400).json({ error: 'Ukuran gambar harus di bawah 3 MB.' });
        return;
      }

      // Check PNG/JPEG/WebP magic bytes
      let ext = '';
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        ext = 'png';
      } else if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        ext = 'jpg';
      } else if (
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP'
      ) {
        ext = 'webp';
      } else {
        res.status(400).json({ error: 'Format gambar harus PNG, JPG, atau WebP yang valid.' });
        return;
      }

      const fileName = `${crypto.randomUUID()}.${ext}`;
      const destPath = safeResolveInDir(ASSET_DIR, fileName);
      if (!destPath) {
        res.status(400).json({ error: 'Gagal menyimpan aset.' });
        return;
      }
      fs.writeFileSync(destPath, buf);
      res.json({ url: `/api/assets/${fileName}` });
    },
  );

  app.get('/api/assets/:fileName', (req, res) => {
    const filePath = safeResolveInDir(ASSET_DIR, String(req.params.fileName || ''));
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    res.sendFile(filePath);
  });

  // POST /api/flipbooks -> Create flipbook record
  app.post('/api/flipbooks', requireAuth, (req: AuthedRequest, res) => {
    const userCount = db.flipbooks.filter((f) => f.pemilik_id === req.user!.id).length;
    if (userCount >= MAX_FLIPBOOKS_PER_USER) {
      res.status(400).json({ error: `Batas maksimum ${MAX_FLIPBOOKS_PER_USER} flipbook per akun tercapai.` });
      return;
    }

    const { judul, file_key, jumlah_halaman, visibilitas, password } = req.body as {
      judul?: string;
      file_key?: string;
      jumlah_halaman?: number;
      visibilitas?: FlipbookVisibility;
      password?: string;
    };

    const cleanTitle = String(judul || '').trim().slice(0, 140);
    if (!cleanTitle) {
      res.status(400).json({ error: 'Judul flipbook wajib diisi.' });
      return;
    }

    const pages = Number(jumlah_halaman);
    if (!Number.isInteger(pages) || pages < 1 || pages > 200) {
      res.status(400).json({ error: 'Jumlah halaman harus antara 1 hingga 200.' });
      return;
    }

    if (typeof file_key !== 'string' || !file_key.startsWith('uploads/')) {
      res.status(400).json({ error: 'Referensi file PDF tidak valid.' });
      return;
    }
    const resolvedFile = resolveFileKeyPath(file_key);
    if (!resolvedFile || !fs.existsSync(resolvedFile)) {
      res.status(400).json({ error: 'File PDF belum diunggah atau tidak ditemukan.' });
      return;
    }

    const vis: FlipbookVisibility =
      visibilitas === 'tautan' || visibilitas === 'password' ? visibilitas : 'publik';
    let password_hash: string | null = null;
    if (vis === 'password') {
      const cleanPass = String(password || '');
      if (cleanPass.length < 4) {
        res.status(400).json({ error: 'Password flipbook minimal 4 karakter.' });
        return;
      }
      password_hash = hashSecret(cleanPass);
    }

    const baseSlug = sanitizeSlug(cleanTitle) || 'flipbook';
    let slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
    while (db.flipbooks.some((f) => f.slug === slug)) {
      slug = `${baseSlug}-${crypto.randomBytes(3).toString('hex')}`;
    }

    const fileStat = fs.statSync(resolvedFile);
    const created: StoredFlipbook = {
      id: `fb-${crypto.randomUUID()}`,
      pemilik_id: req.user!.id,
      slug,
      judul: cleanTitle,
      file_key,
      ukuran: fileStat.size,
      jumlah_halaman: pages,
      visibilitas: vis,
      password_hash,
      tema: { ...DEFAULT_THEME },
      status: 'aktif',
      dibuat_pada: new Date().toISOString(),
    };

    db.flipbooks.unshift(created);
    saveDb();
    res.status(201).json({ flipbook: toPublicFlipbook(created) });
  });

  // GET /api/flipbooks -> User's own flipbooks
  app.get('/api/flipbooks', requireAuth, (req: AuthedRequest, res) => {
    const items = db.flipbooks
      .filter((f) => f.pemilik_id === req.user!.id)
      .map(toPublicFlipbook);
    res.json({ flipbooks: items });
  });

  // GET /api/flipbooks/:id -> Single flipbook details + hotspots + stats (owner or admin only)
  app.get('/api/flipbooks/:id', requireAuth, (req: AuthedRequest, res) => {
    const fb = db.flipbooks.find((f) => f.id === req.params.id);
    if (!fb) {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }
    if (fb.pemilik_id !== req.user!.id && req.user!.peran !== 'admin') {
      res.status(403).json({ error: 'Anda tidak memiliki akses ke flipbook ini.' });
      return;
    }

    const hotspots = db.hotspots.filter((h) => h.flipbook_id === fb.id);
    const fbViews = db.views.filter((v) => v.flipbook_id === fb.id);
    const uniqueSessions = new Set(fbViews.map((v) => v.sesi_anonim)).size;
    const pageCounts = new Map<number, number>();
    for (const v of fbViews) {
      pageCounts.set(v.halaman, (pageCounts.get(v.halaman) || 0) + 1);
    }
    const topPages = Array.from(pageCounts.entries())
      .map(([halaman, jumlah]) => ({ halaman, jumlah }))
      .sort((a, b) => b.jumlah - a.jumlah)
      .slice(0, 12);

    res.json({
      flipbook: toPublicFlipbook(fb),
      hotspots,
      stats: {
        totalViews: fbViews.length,
        uniqueSessions,
        topPages,
      },
    });
  });

  // PATCH /api/flipbooks/:id -> Update title, slug, visibility, password, theme
  app.patch('/api/flipbooks/:id', requireAuth, (req: AuthedRequest, res) => {
    const fb = db.flipbooks.find((f) => f.id === req.params.id);
    if (!fb) {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }
    if (fb.pemilik_id !== req.user!.id) {
      res.status(403).json({ error: 'Hanya pemilik flipbook yang dapat mengubah pengaturan.' });
      return;
    }

    const { judul, slug, visibilitas, password, tema } = req.body as {
      judul?: string;
      slug?: string;
      visibilitas?: FlipbookVisibility;
      password?: string;
      tema?: Partial<FlipbookTheme>;
    };

    if (typeof judul === 'string') {
      const cleanTitle = judul.trim().slice(0, 140);
      if (!cleanTitle) {
        res.status(400).json({ error: 'Judul tidak boleh kosong.' });
        return;
      }
      fb.judul = cleanTitle;
    }

    if (typeof slug === 'string') {
      const cleanSlug = sanitizeSlug(slug);
      if (cleanSlug.length < 3) {
        res.status(400).json({ error: 'Slug tautan minimal 3 karakter (huruf, angka, atau tanda hubung).' });
        return;
      }
      if (db.flipbooks.some((other) => other.id !== fb.id && other.slug === cleanSlug)) {
        res.status(409).json({ error: 'Slug tautan tersebut sudah digunakan flipbook lain.' });
        return;
      }
      fb.slug = cleanSlug;
    }

    if (visibilitas === 'publik' || visibilitas === 'tautan' || visibilitas === 'password') {
      fb.visibilitas = visibilitas;
      if (visibilitas !== 'password') {
        fb.password_hash = null;
      }
    }

    if (fb.visibilitas === 'password') {
      if (typeof password === 'string' && password.length > 0) {
        if (password.length < 4) {
          res.status(400).json({ error: 'Password minimal 4 karakter.' });
          return;
        }
        fb.password_hash = hashSecret(password);
      } else if (!fb.password_hash) {
        res.status(400).json({ error: 'Silakan atur password minimal 4 karakter untuk mode berpassword.' });
        return;
      }
    }

    if (tema && typeof tema === 'object') {
      const nextTheme: FlipbookTheme = { ...fb.tema };
      if (
        tema.preset === 'galeri' ||
        tema.preset === 'gelap' ||
        tema.preset === 'hangat' ||
        tema.preset === 'minimalis' ||
        tema.preset === 'lapis'
      ) {
        nextTheme.preset = tema.preset;
      }
      if (typeof tema.warnaAksen === 'string' && /^#[0-9a-fA-F]{6}$/.test(tema.warnaAksen)) {
        nextTheme.warnaAksen = tema.warnaAksen;
      }
      if (typeof tema.warnaLatar === 'string' && /^#[0-9a-fA-F]{6}$/.test(tema.warnaLatar)) {
        nextTheme.warnaLatar = tema.warnaLatar;
      }
      if (typeof tema.gambarLatarUrl === 'string') {
        if (tema.gambarLatarUrl === '' || isValidHttpUrl(tema.gambarLatarUrl)) {
          nextTheme.gambarLatarUrl = tema.gambarLatarUrl;
        } else {
          res.status(400).json({ error: 'URL gambar latar harus menggunakan http:// atau https://.' });
          return;
        }
      }
      if (typeof tema.logoUrl === 'string') {
        if (tema.logoUrl === '' || isValidHttpUrl(tema.logoUrl)) {
          nextTheme.logoUrl = tema.logoUrl;
        } else {
          res.status(400).json({ error: 'URL logo harus menggunakan http:// atau https://.' });
          return;
        }
      }
      if (typeof tema.suaraBalik === 'boolean') nextTheme.suaraBalik = tema.suaraBalik;
      if (typeof tema.sampulTunggal === 'boolean') nextTheme.sampulTunggal = tema.sampulTunggal;
      if (typeof tema.tampilkanNomorHalaman === 'boolean') {
        nextTheme.tampilkanNomorHalaman = tema.tampilkanNomorHalaman;
      }
      fb.tema = nextTheme;
    }

    saveDb();
    res.json({ flipbook: toPublicFlipbook(fb) });
  });

  // DELETE /api/flipbooks/:id -> Delete metadata, hotspots, views, reports, and PDF file
  app.delete('/api/flipbooks/:id', requireAuth, (req: AuthedRequest, res) => {
    const idx = db.flipbooks.findIndex((f) => f.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }
    const fb = db.flipbooks[idx];
    if (fb.pemilik_id !== req.user!.id && req.user!.peran !== 'admin') {
      res.status(403).json({ error: 'Anda tidak berhak menghapus flipbook ini.' });
      return;
    }

    // Remove uploaded file if it lives in uploads/
    if (fb.file_key.startsWith('uploads/')) {
      const filePath = resolveFileKeyPath(fb.file_key);
      if (filePath && fs.existsSync(filePath)) {
        try {
          fs.unlinkSync(filePath);
        } catch {
          // ignore
        }
      }
    }

    db.flipbooks.splice(idx, 1);
    db.hotspots = db.hotspots.filter((h) => h.flipbook_id !== fb.id);
    db.views = db.views.filter((v) => v.flipbook_id !== fb.id);
    db.reports = db.reports.filter((r) => r.flipbook_id !== fb.id);
    saveDb();
    res.json({ ok: true });
  });

  // PUT /api/flipbooks/:id/hotspots -> Save hotspots (positions in %, URLs strictly http/https)
  app.put('/api/flipbooks/:id/hotspots', requireAuth, (req: AuthedRequest, res) => {
    const fb = db.flipbooks.find((f) => f.id === req.params.id);
    if (!fb) {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }
    if (fb.pemilik_id !== req.user!.id) {
      res.status(403).json({ error: 'Hanya pemilik yang dapat mengatur hotspot.' });
      return;
    }

    const incoming = (req.body as { hotspots?: Partial<Hotspot>[] }).hotspots;
    if (!Array.isArray(incoming) || incoming.length > 200) {
      res.status(400).json({ error: 'Daftar hotspot tidak valid atau melebihi batas.' });
      return;
    }

    const validated: Hotspot[] = [];
    for (const item of incoming) {
      const halaman = Number(item.halaman);
      const x = Number(item.x);
      const y = Number(item.y);
      const lebar = Number(item.lebar);
      const tinggi = Number(item.tinggi);
      const jenis = item.jenis === 'youtube' ? 'youtube' : 'link';
      const url = String(item.url || '').trim();
      const label = String(item.label || '').trim().slice(0, 100);

      if (
        !Number.isInteger(halaman) ||
        halaman < 1 ||
        halaman > fb.jumlah_halaman ||
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        !Number.isFinite(lebar) ||
        !Number.isFinite(tinggi) ||
        x < 0 ||
        x > 98 ||
        y < 0 ||
        y > 98 ||
        lebar < 2 ||
        lebar > 100 ||
        tinggi < 2 ||
        tinggi > 100
      ) {
        res.status(400).json({ error: 'Koordinat atau halaman hotspot tidak valid.' });
        return;
      }

      if (!isValidExternalHttpUrl(url)) {
        res.status(400).json({
          error: `URL hotspot "${url || '(kosong)'}" harus diawali dengan http:// atau https://.`,
        });
        return;
      }

      validated.push({
        id: item.id && typeof item.id === 'string' ? item.id : `hs-${crypto.randomUUID()}`,
        flipbook_id: fb.id,
        halaman,
        x: Math.round(x * 100) / 100,
        y: Math.round(y * 100) / 100,
        lebar: Math.round(lebar * 100) / 100,
        tinggi: Math.round(tinggi * 100) / 100,
        jenis,
        url,
        label: label || undefined,
      });
    }

    db.hotspots = db.hotspots.filter((h) => h.flipbook_id !== fb.id).concat(validated);
    saveDb();
    res.json({ hotspots: validated });
  });

  // GET /api/b/:slug -> Public reader metadata (without exposing PDF if password locked)
  app.get('/api/b/:slug', (req, res) => {
    const fb = db.flipbooks.find((f) => f.slug === req.params.slug);
    if (!fb) {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }
    const requester = getSessionAuth(req).user;
    const isOwnerOrAdmin = Boolean(requester && (requester.id === fb.pemilik_id || requester.peran === 'admin'));

    if (fb.status !== 'aktif' && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Flipbook ini telah dinonaktifkan karena melanggar ketentuan.' });
      return;
    }

    const owner = db.users.find((u) => u.id === fb.pemilik_id);
    if (owner?.diblokir && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Flipbook ini tidak tersedia.' });
      return;
    }

    const unlockToken = String(req.headers['x-unlock-token'] || '');
    const unlocked =
      fb.visibilitas !== 'password' ||
      isOwnerOrAdmin ||
      Boolean(unlockToken && verifyToken<{ slug: string }>(unlockToken)?.slug === fb.slug);

    if (!unlocked) {
      res.json({
        locked: true,
        flipbook: {
          id: fb.id,
          slug: fb.slug,
          judul: fb.judul,
          visibilitas: fb.visibilitas,
          tema: fb.tema,
          jumlah_halaman: fb.jumlah_halaman,
        },
        hotspots: [],
      });
      return;
    }

    const hotspots = db.hotspots.filter((h) => h.flipbook_id === fb.id);
    res.json({
      locked: false,
      flipbook: toPublicFlipbook(fb),
      hotspots,
    });
  });

  // POST /api/b/:slug/unlock -> Verify password & return signed unlockToken
  app.post('/api/b/:slug/unlock', rateLimitMiddleware('unlock', 10, 60_000), (req, res) => {
    const fb = db.flipbooks.find((f) => f.slug === req.params.slug);
    if (!fb || fb.status !== 'aktif') {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }
    if (fb.visibilitas !== 'password' || !fb.password_hash) {
      const unlockToken = signToken({ slug: fb.slug }, 60 * 60 * 2);
      res.json({ unlockToken });
      return;
    }

    const { password } = req.body as { password?: string };
    if (!verifySecret(String(password || ''), fb.password_hash)) {
      res.status(401).json({ error: 'Password yang Anda masukkan salah.' });
      return;
    }

    const unlockToken = signToken({ slug: fb.slug }, 60 * 60 * 2);
    const hotspots = db.hotspots.filter((h) => h.flipbook_id === fb.id);
    res.json({
      unlockToken,
      flipbook: toPublicFlipbook(fb),
      hotspots,
    });
  });

  // GET /api/b/:slug/pdf -> Stream PDF binary ONLY if unlocked / authorized
  app.get('/api/b/:slug/pdf', (req, res) => {
    const fb = db.flipbooks.find((f) => f.slug === req.params.slug);
    if (!fb) {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }

    const requester = getSessionAuth(req).user;
    const isOwnerOrAdmin = Boolean(requester && (requester.id === fb.pemilik_id || requester.peran === 'admin'));

    if (fb.status !== 'aktif' && !isOwnerOrAdmin) {
      res.status(403).json({ error: 'Flipbook dinonaktifkan.' });
      return;
    }

    if (fb.visibilitas === 'password' && !isOwnerOrAdmin) {
      const unlockToken = String(req.headers['x-unlock-token'] || '');
      const decoded = verifyToken<{ slug: string }>(unlockToken);
      if (!decoded || decoded.slug !== fb.slug) {
        res.status(401).json({ error: 'Diperlukan password untuk mengakses file PDF ini.' });
        return;
      }
    }

    const filePath = resolveFileKeyPath(fb.file_key);
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'File PDF tidak ditemukan di penyimpanan.' });
      return;
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', fb.visibilitas === 'password' ? 'no-store' : 'private, max-age=300');
    res.sendFile(filePath);
  });

  // POST /api/b/:slug/view -> Record anonymous page view
  app.post('/api/b/:slug/view', rateLimitMiddleware('view', 120, 60_000), (req, res) => {
    const fb = db.flipbooks.find((f) => f.slug === req.params.slug);
    if (!fb || fb.status !== 'aktif') {
      res.status(404).end();
      return;
    }
    const { halaman, sesi_anonim } = req.body as { halaman?: number; sesi_anonim?: string };
    const pageNum = Number(halaman);
    const session = String(sesi_anonim || '').slice(0, 64);
    if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > fb.jumlah_halaman || !session) {
      res.status(400).end();
      return;
    }

    // Deduplicate same session + page within 30 seconds
    const now = Date.now();
    const recent = db.views.find(
      (v) =>
        v.flipbook_id === fb.id &&
        v.sesi_anonim === session &&
        v.halaman === pageNum &&
        now - new Date(v.waktu).getTime() < 30_000,
    );
    if (!recent) {
      db.views.push({
        id: `vw-${crypto.randomUUID()}`,
        flipbook_id: fb.id,
        halaman: pageNum,
        sesi_anonim: session,
        waktu: new Date().toISOString(),
      });
      // Keep last 5000 views bounded
      if (db.views.length > 5000) {
        db.views = db.views.slice(-5000);
      }
      saveDb();
    }
    res.json({ ok: true });
  });

  // POST /api/b/:slug/report -> Submit abuse report
  app.post('/api/b/:slug/report', rateLimitMiddleware('report', 5, 60_000), (req, res) => {
    const fb = db.flipbooks.find((f) => f.slug === req.params.slug);
    if (!fb) {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }
    const alasan = String((req.body as { alasan?: string }).alasan || '').trim().slice(0, 500);
    if (alasan.length < 8) {
      res.status(400).json({ error: 'Mohon jelaskan alasan laporan minimal 8 karakter.' });
      return;
    }

    db.reports.unshift({
      id: `rep-${crypto.randomUUID()}`,
      flipbook_id: fb.id,
      alasan,
      status: 'menunggu',
      waktu: new Date().toISOString(),
    });
    saveDb();
    res.status(201).json({ ok: true });
  });

  // Admin status & first-run claim / passcode verification
  app.get('/api/admin/status', (req, res) => {
    const envPassConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0);
    const hasClaimedAdmin = Boolean(db.adminPasscodeHash) || db.users.some((u) => u.peran === 'admin');
    const user = getSessionAuth(req).user;
    res.json({
      isAdmin: user?.peran === 'admin',
      requiresSetup: !envPassConfigured && !hasClaimedAdmin,
      envPassConfigured,
    });
  });

  app.post('/api/admin/claim', requireAuth, rateLimitMiddleware('admin-claim', 10, 60_000), (req: AuthedRequest, res) => {
    const { passcode } = req.body as { passcode?: string };
    const cleanPass = String(passcode || '').trim();
    if (!cleanPass) {
      res.status(400).json({ error: 'Kata sandi admin wajib diisi.' });
      return;
    }

    const envPass = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPass.length > 0) {
      const a = Buffer.from(cleanPass);
      const b = Buffer.from(envPass);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ error: 'Kata sandi admin tidak sesuai.' });
        return;
      }
      req.user!.peran = 'admin';
      saveDb();
      res.json({ user: toPublicUser(req.user!) });
      return;
    }

    if (!db.adminPasscodeHash && cleanPass.length < 6) {
      res.status(400).json({ error: 'Kata sandi admin minimal 6 karakter.' });
      return;
    }

    // No env passcode configured: verify against existing claimed hash or atomically claim first-run admin
    if (db.adminPasscodeHash) {
      if (!verifySecret(cleanPass, db.adminPasscodeHash)) {
        res.status(401).json({ error: 'Kata sandi admin salah.' });
        return;
      }
      req.user!.peran = 'admin';
      saveDb();
      res.json({ user: toPublicUser(req.user!) });
      return;
    }

    // First-run atomic bootstrap
    db.adminPasscodeHash = hashSecret(cleanPass);
    req.user!.peran = 'admin';
    saveDb();
    res.json({ user: toPublicUser(req.user!) });
  });

  // Admin moderation endpoints
  app.get('/api/admin/reports', requireAdmin, (_req, res) => {
    const items: ReportItem[] = db.reports.map((r) => {
      const fb = db.flipbooks.find((f) => f.id === r.flipbook_id);
      const owner = fb ? db.users.find((u) => u.id === fb.pemilik_id) : undefined;
      return {
        id: r.id,
        flipbook_id: r.flipbook_id,
        flipbook_judul: fb?.judul || '(Flipbook telah dihapus)',
        flipbook_slug: fb?.slug || '',
        flipbook_status: fb?.status || 'nonaktif',
        pemilik_id: owner?.id || '',
        pemilik_nama: owner?.nama || 'Tidak diketahui',
        pemilik_diblokir: Boolean(owner?.diblokir),
        alasan: r.alasan,
        status: r.status,
        waktu: r.waktu,
      };
    });

    const allFlipbooks = db.flipbooks.map(toPublicFlipbook);
    res.json({ reports: items, flipbooks: allFlipbooks });
  });

  app.patch('/api/admin/flipbooks/:id/status', requireAdmin, (req, res) => {
    const fb = db.flipbooks.find((f) => f.id === req.params.id);
    if (!fb) {
      res.status(404).json({ error: 'Flipbook tidak ditemukan.' });
      return;
    }
    const status: FlipbookStatus = req.body.status === 'nonaktif' ? 'nonaktif' : 'aktif';
    fb.status = status;
    saveDb();
    res.json({ flipbook: toPublicFlipbook(fb) });
  });

  app.patch('/api/admin/users/:id/block', requireAdmin, (req: AuthedRequest, res) => {
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (target.id === req.user!.id) {
      res.status(400).json({ error: 'Anda tidak dapat memblokir akun sendiri.' });
      return;
    }
    target.diblokir = Boolean(req.body.diblokir);
    saveDb();
    res.json({ user: toPublicUser(target) });
  });

  app.patch('/api/admin/reports/:id', requireAdmin, (req, res) => {
    const rep = db.reports.find((r) => r.id === req.params.id);
    if (!rep) {
      res.status(404).json({ error: 'Laporan tidak ditemukan.' });
      return;
    }
    rep.status = req.body.status === 'selesai' ? 'selesai' : 'menunggu';
    saveDb();
    res.json({ ok: true });
  });

  // Admin Backup Export & Restore (protects data across container/version updates)
  app.get('/api/admin/backup/export', requireAdmin, (_req, res) => {
    const uploads: Record<string, string> = {};
    if (fs.existsSync(UPLOAD_DIR)) {
      for (const fileName of fs.readdirSync(UPLOAD_DIR)) {
        const resolved = safeResolveInDir(UPLOAD_DIR, fileName);
        if (resolved && fs.statSync(resolved).isFile()) {
          uploads[fileName] = fs.readFileSync(resolved).toString('base64');
        }
      }
    }

    const assets: Record<string, string> = {};
    if (fs.existsSync(ASSET_DIR)) {
      for (const fileName of fs.readdirSync(ASSET_DIR)) {
        const resolved = safeResolveInDir(ASSET_DIR, fileName);
        if (resolved && fs.statSync(resolved).isFile()) {
          assets[fileName] = fs.readFileSync(resolved).toString('base64');
        }
      }
    }

    res.setHeader('Content-Disposition', `attachment; filename="lembar-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json({
      version: 1,
      exportedAt: new Date().toISOString(),
      db,
      files: { uploads, assets },
    });
  });

  app.post(
    '/api/admin/backup/restore',
    requireAdmin,
    express.json({ limit: '80mb' }),
    (req: AuthedRequest, res) => {
      const payload = req.body as {
        version?: number;
        db?: Partial<DatabaseSchema>;
        files?: { uploads?: Record<string, string>; assets?: Record<string, string> };
      };

      if (!payload || typeof payload !== 'object' || !payload.db) {
        res.status(400).json({ error: 'Format file cadangan tidak valid.' });
        return;
      }

      const incomingDb = migrateDbSchema(payload.db);
      const uploads = payload.files?.uploads || {};
      const assets = payload.files?.assets || {};

      // Restore PDF upload files safely
      for (const [fileName, b64] of Object.entries(uploads)) {
        if (typeof b64 !== 'string') continue;
        const resolved = safeResolveInDir(UPLOAD_DIR, fileName);
        if (!resolved) continue;
        const buf = Buffer.from(b64, 'base64');
        if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') continue;
        fs.writeFileSync(resolved, buf);
      }

      // Restore theme assets safely
      for (const [fileName, b64] of Object.entries(assets)) {
        if (typeof b64 !== 'string') continue;
        const resolved = safeResolveInDir(ASSET_DIR, fileName);
        if (!resolved) continue;
        const buf = Buffer.from(b64, 'base64');
        const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
        const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
        const isWebp =
          buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
          buf.subarray(8, 12).toString('ascii') === 'WEBP';
        if (!isPng && !isJpg && !isWebp) continue;
        fs.writeFileSync(resolved, buf);
      }

      // Merge non-destructively by ID so existing records aren't lost
      const userMap = new Map(db.users.map((u) => [u.id, u]));
      for (const u of incomingDb.users) userMap.set(u.id, u);

      const fbMap = new Map(db.flipbooks.map((f) => [f.id, f]));
      for (const f of incomingDb.flipbooks) fbMap.set(f.id, f);

      const hsMap = new Map(db.hotspots.map((h) => [h.id, h]));
      for (const h of incomingDb.hotspots) hsMap.set(h.id, h);

      const vwMap = new Map(db.views.map((v) => [v.id, v]));
      for (const v of incomingDb.views) vwMap.set(v.id, v);

      const repMap = new Map(db.reports.map((r) => [r.id, r]));
      for (const r of incomingDb.reports) repMap.set(r.id, r);

      db = {
        users: Array.from(userMap.values()),
        flipbooks: Array.from(fbMap.values()),
        hotspots: Array.from(hsMap.values()),
        views: Array.from(vwMap.values()).slice(-5000),
        reports: Array.from(repMap.values()),
        adminPasscodeHash: db.adminPasscodeHash || incomingDb.adminPasscodeHash,
      };
      // Keep current caller as admin
      const currentAdmin = db.users.find((u) => u.id === req.user!.id);
      if (currentAdmin) currentAdmin.peran = 'admin';

      saveDb();
      res.json({
        ok: true,
        restoredFlipbooks: incomingDb.flipbooks.length,
        restoredUsers: incomingDb.users.length,
      });
    },
  );

  // Vite middleware in dev / static files in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lembar berjalan di http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Gagal menjalankan server Lembar:', err);
  process.exit(1);
});
