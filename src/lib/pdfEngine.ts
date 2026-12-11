import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_PAGES = 200;

export interface InspectedPdf {
  bytes: Uint8Array;
  numPages: number;
  pageWidth: number;
  pageHeight: number;
  isLandscape: boolean;
  judul: string;
  size: number;
}

export function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  return (
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

export async function validateAndInspectPdf(file: File): Promise<InspectedPdf> {
  if (!file) {
    throw new Error('Tidak ada file yang dipilih.');
  }
  if (file.size === 0) {
    throw new Error('File kosong dan tidak dapat dibaca.');
  }
  if (file.size > MAX_PDF_BYTES) {
    throw new Error('Ukuran file melebihi batas maksimum 20 MB.');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!hasPdfMagicBytes(bytes)) {
    throw new Error('File ini bukan dokumen PDF yang valid. Pastikan Anda memilih file berformat .pdf.');
  }

  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: bytes.slice(),
      cMapPacked: true,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err: unknown) {
    const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: string }).name) : '';
    const msg = err && typeof err === 'object' && 'message' in err ? String((err as { message: string }).message) : '';
    if (name === 'PasswordException' || msg.toLowerCase().includes('password')) {
      throw new Error(
        'PDF ini dilindungi password. Hapus password dari dokumen terlebih dahulu sebelum membukanya.',
      );
    }
    throw new Error('Dokumen PDF rusak atau tidak dapat diproses oleh browser.');
  }

  try {
    const numPages = pdfDoc.numPages;
    if (numPages < 1) {
      throw new Error('Dokumen PDF tidak memiliki halaman.');
    }
    if (numPages > MAX_PDF_PAGES) {
      throw new Error(
        `Dokumen memiliki ${numPages} halaman. Batas maksimum saat ini adalah ${MAX_PDF_PAGES} halaman.`,
      );
    }

    const firstPage = await pdfDoc.getPage(1);
    const viewport = firstPage.getViewport({ scale: 1 });
    const cleanTitle = file.name.replace(/\.pdf$/i, '').trim() || 'Dokumen Tanpa Judul';

    return {
      bytes,
      numPages,
      pageWidth: viewport.width,
      pageHeight: viewport.height,
      isLandscape: viewport.width > viewport.height,
      judul: cleanTitle,
      size: file.size,
    };
  } finally {
    await pdfDoc.loadingTask.destroy();
  }
}

export async function destroyPdfDocument(pdfDoc: pdfjsLib.PDFDocumentProxy | null): Promise<void> {
  if (!pdfDoc) return;
  try {
    await pdfDoc.loadingTask.destroy();
  } catch {
    // ignore cleanup errors
  }
}

export async function openPdfDocumentFromBytes(bytes: Uint8Array): Promise<pdfjsLib.PDFDocumentProxy> {
  const loadingTask = pdfjsLib.getDocument({
    data: bytes.slice(),
    cMapPacked: true,
  });
  return loadingTask.promise;
}

export async function openPdfDocumentFromUrl(
  url: string,
  headers?: Record<string, string>,
): Promise<pdfjsLib.PDFDocumentProxy> {
  const res = await fetch(url, { headers, credentials: 'include' });
  if (!res.ok) {
    let message = 'Gagal memuat file PDF.';
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }
  const buffer = await res.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (!hasPdfMagicBytes(bytes)) {
    throw new Error('Berkas yang diterima bukan dokumen PDF yang valid.');
  }
  return openPdfDocumentFromBytes(bytes);
}

export async function renderPdfPageToDataUrl(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  targetWidth = 900,
): Promise<string> {
  const page = await pdfDoc.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(2.5, Math.max(0.5, targetWidth / baseViewport.width));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Canvas 2D tidak tersedia.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport,
    canvas,
  }).promise;

  const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  // Release canvas backing memory immediately
  canvas.width = 0;
  canvas.height = 0;
  return dataUrl;
}
