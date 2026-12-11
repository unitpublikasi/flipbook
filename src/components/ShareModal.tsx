import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Code2, Copy, Download, ExternalLink, X } from 'lucide-react';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  slug: string;
  judul: string;
}

export function ShareModal({ isOpen, onClose, slug, judul }: ShareModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedType, setCopiedType] = useState<'link' | 'embed' | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const publicUrl = `${origin}/b/${slug}`;
  const embedUrl = `${origin}/embed/${slug}`;
  const embedSnippet = `<iframe src="${embedUrl}" title="${judul.replace(/"/g, '&quot;')}" width="100%" height="600" style="border:0;border-radius:8px;" allowfullscreen loading="lazy"></iframe>`;

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    QRCode.toDataURL(publicUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, publicUrl]);

  if (!isOpen) return null;

  const copyText = async (text: string, type: 'link' | 'embed') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-6 text-neutral-900 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-neutral-100 pb-4">
          <div className="min-w-0">
            <h2 id="share-modal-title" className="font-display text-xl font-semibold text-neutral-900">
              Bagikan Flipbook
            </h2>
            <p className="mt-1 truncate text-sm text-neutral-500">{judul}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup jendela bagikan"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Direct Link */}
          <div>
            <label htmlFor="share-link-input" className="block text-sm font-medium text-neutral-800">
              Tautan Pembaca Publik
            </label>
            <div className="mt-2 flex items-center gap-2">
              <input
                id="share-link-input"
                type="text"
                readOnly
                value={publicUrl}
                className="w-full rounded-lg border border-neutral-300 bg-neutral-50 px-3 py-2 font-mono text-xs text-neutral-800 focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => copyText(publicUrl, 'link')}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-700 px-4 text-sm font-medium text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0"
              >
                {copiedType === 'link' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copiedType === 'link' ? 'Disalin' : 'Salin'}</span>
              </button>
              <a
                href={publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Buka di tab baru"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-neutral-300 text-neutral-700 transition-colors hover:bg-neutral-50 shrink-0"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>
          </div>

          {/* QR Code */}
          <div className="flex flex-col sm:flex-row items-center gap-5 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
            <div className="flex h-28 w-28 items-center justify-center rounded-lg border border-neutral-200 bg-white p-2 shrink-0">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR Code untuk ${judul}`}
                  className="h-full w-full object-contain"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="text-xs text-neutral-400">Memuat QR...</span>
              )}
            </div>
            <div className="flex-1 text-center sm:text-left">
              <h3 className="text-sm font-semibold text-neutral-900">Kode QR Pembaca</h3>
              <p className="mt-1 text-xs leading-relaxed text-neutral-600">
                Cetak pada lembar tugas, poster, atau kartu nama agar pembaca langsung membuka flipbook di ponsel.
              </p>
              {qrDataUrl && (
                <a
                  href={qrDataUrl}
                  download={`qr-${slug}.png`}
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-800 transition-colors hover:bg-neutral-100 whitespace-nowrap"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh QR (PNG)</span>
                </a>
              )}
            </div>
          </div>

          {/* Embed Iframe */}
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="share-embed-input" className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-800">
                <Code2 className="h-4 w-4 text-neutral-500" />
                <span>Kode Semat (Embed HTML)</span>
              </label>
              <button
                type="button"
                onClick={() => copyText(embedSnippet, 'embed')}
                className="text-xs font-medium text-blue-700 hover:text-blue-800"
              >
                {copiedType === 'embed' ? 'Kode Disalin' : 'Salin Kode Embed'}
              </button>
            </div>
            <textarea
              id="share-embed-input"
              readOnly
              rows={3}
              value={embedSnippet}
              className="mt-2 w-full rounded-lg border border-neutral-300 bg-neutral-50 p-3 font-mono text-xs text-neutral-700 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
