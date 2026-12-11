import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { UploadCloud } from 'lucide-react';
import { FlipbookViewer } from '../components/FlipbookViewer';
import { useAuth } from '../context/AuthContext';
import { destroyPdfDocument, openPdfDocumentFromBytes, validateAndInspectPdf } from '../lib/pdfEngine';
import { navigate } from '../lib/router';

export function LocalReaderPage() {
  const { localPdf, setLocalPdf, user, apiFetch } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!localPdf) {
      setPdfDoc(null);
      return;
    }

    let cancelled = false;
    let openedDoc: PDFDocumentProxy | null = null;

    openPdfDocumentFromBytes(localPdf.bytes)
      .then((doc) => {
        if (cancelled) {
          void destroyPdfDocument(doc);
          return;
        }
        openedDoc = doc;
        setPdfDoc(doc);
        setErrorMsg(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Gagal membuka PDF.');
        }
      });

    return () => {
      cancelled = true;
      if (openedDoc) {
        void destroyPdfDocument(openedDoc);
      }
    };
  }, [localPdf]);

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      const inspected = await validateAndInspectPdf(file);
      setLocalPdf({ ...inspected, fileName: file.name });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'File PDF tidak valid.');
    }
  };

  const handleSaveAndShare = async () => {
    if (!localPdf) return;
    if (!user) {
      navigate('/masuk?next=/baca');
      return;
    }

    setSaveError(null);
    setIsSaving(true);
    try {
      // 1. Request temporary upload URL
      const reqUpload = await apiFetch('/api/uploads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ size: localPdf.bytes.byteLength }),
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

      // 2. Upload PDF binary
      const putRes = await apiFetch(uploadMeta.uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/pdf',
          'X-Upload-Token': uploadMeta.uploadToken,
        },
        body: new Blob([localPdf.bytes.slice()], { type: 'application/pdf' }),
      });
      if (!putRes.ok) {
        const putErr = (await putRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(putErr.error || 'Gagal mengunggah dokumen PDF.');
      }

      // 3. Create flipbook metadata record
      const createRes = await apiFetch('/api/flipbooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          judul: localPdf.judul,
          file_key: uploadMeta.fileKey,
          jumlah_halaman: localPdf.numPages,
          visibilitas: 'publik',
        }),
      });
      const created = (await createRes.json()) as { flipbook?: { id: string }; error?: string };
      if (!createRes.ok || !created.flipbook) {
        throw new Error(created.error || 'Gagal menyimpan flipbook.');
      }

      navigate(`/edit/${created.flipbook.id}`);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Terjadi kesalahan saat menyimpan.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadOriginal = () => {
    if (!localPdf) return;
    const blob = new Blob([localPdf.bytes.slice()], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = localPdf.fileName?.toLowerCase().endsWith('.pdf')
      ? localPdf.fileName
      : `${localPdf.judul}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!localPdf) {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-2xl flex-col items-center justify-center px-4 py-12 text-center">
        <div
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
          }}
          className="w-full cursor-pointer rounded-xl border-2 border-dashed border-neutral-300 bg-white p-10 transition-colors hover:border-blue-600"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(e) => {
              void handleSelectFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
            <UploadCloud className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-display text-2xl font-semibold text-neutral-900">
            Belum Ada PDF Lokal yang Dibuka
          </h1>
          <p className="mt-2 text-sm text-neutral-600">
            Pilih file PDF dari perangkat Anda untuk langsung membacanya sebagai flipbook tanpa mengirim file ke server.
          </p>
          <span className="mt-6 inline-flex h-10 items-center rounded-lg bg-blue-700 px-5 text-sm font-medium text-white">
            Pilih File PDF
          </span>
          {errorMsg && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      {saveError && (
        <div className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-center text-xs font-medium text-red-800">
          {saveError}
        </div>
      )}
      {isSaving && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs">
          <div className="rounded-xl bg-white px-6 py-5 text-center shadow-xl">
            <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-neutral-300 border-t-blue-700" />
            <p className="mt-3 text-sm font-medium text-neutral-900">Menyimpan &amp; membuat tautan flipbook...</p>
          </div>
        </div>
      )}
      {pdfDoc ? (
        <FlipbookViewer
          pdfDoc={pdfDoc}
          judul={localPdf.judul}
          pageWidth={localPdf.pageWidth}
          pageHeight={localPdf.pageHeight}
          onBack={() => navigate('/')}
          onSaveAndShare={handleSaveAndShare}
          onDownload={handleDownloadOriginal}
        />
      ) : (
        <div className="flex h-[calc(100vh-4rem)] items-center justify-center bg-neutral-900 text-white">
          <div className="text-center">
            <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
            <p className="mt-3 text-sm text-neutral-300">Menyiapkan halaman flipbook...</p>
          </div>
        </div>
      )}
    </div>
  );
}
