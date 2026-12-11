import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { PageFlip } from 'page-flip/dist/js/page-flip.module.js';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Flag,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Save,
  Share2,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { renderPdfPageToDataUrl } from '../lib/pdfEngine';
import { playPageFlipSound } from '../lib/sound';
import { getYouTubeEmbedUrl, isSafeHttpUrl } from '../lib/youtube';
import { DEFAULT_THEME, FlipbookTheme, Hotspot, THEME_PRESETS } from '../types';

interface FlipbookViewerProps {
  pdfDoc: PDFDocumentProxy;
  judul: string;
  pageWidth: number;
  pageHeight: number;
  theme?: FlipbookTheme;
  hotspots?: Hotspot[];
  embedMode?: boolean;
  fullPage?: boolean;
  onPageChange?: (pageNumber: number) => void;
  onSaveAndShare?: () => void;
  onEdit?: () => void;
  onShare?: () => void;
  onReport?: () => void;
  onBack?: () => void;
  onDownload?: () => void | Promise<void>;
}

export function FlipbookViewer({
  pdfDoc,
  judul,
  pageWidth,
  pageHeight,
  theme = DEFAULT_THEME,
  hotspots = [],
  embedMode = false,
  fullPage = false,
  onPageChange,
  onSaveAndShare,
  onEdit,
  onShare,
  onReport,
  onBack,
  onDownload,
}: FlipbookViewerProps) {
  const isFullPage = Boolean(fullPage || embedMode);
  const numPages = pdfDoc.numPages;

  const wrapperRef = useRef<HTMLDivElement>(null);
  const stageMountRef = useRef<HTMLDivElement>(null);
  const pageFlipRef = useRef<PageFlip | null>(null);
  const renderQueueRef = useRef<Set<number>>(new Set());

  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800,
  );
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [jumpInput, setJumpInput] = useState<string>('1');
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number }>({
    x: 0,
    y: 0,
    origX: 0,
    origY: 0,
  });

  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showThumbnails, setShowThumbnails] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(theme.suaraBalik);
  const [activeYouTubeUrl, setActiveYouTubeUrl] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);

  const [renderedPages, setRenderedPages] = useState<Record<number, string>>({});
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});
  const [pageElements, setPageElements] = useState<HTMLDivElement[]>([]);

  // Sync sound setting if theme updates
  useEffect(() => {
    setSoundEnabled(theme.suaraBalik);
  }, [theme.suaraBalik]);

  // Responsive breakpoint check (1 page on mobile, 2 pages on wide screen)
  useEffect(() => {
    const checkViewport = () => {
      setIsMobile(window.innerWidth < 768);
      setViewportHeight(window.innerHeight);
    };
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Memory-efficient windowed page rendering around currentPage
  useEffect(() => {
    let cancelled = false;
    const minPage = Math.max(1, currentPage - 3);
    const maxPage = Math.min(numPages, currentPage + 4);
    const pagesToRender = new Set<number>([1]);
    for (let p = minPage; p <= maxPage; p++) {
      pagesToRender.add(p);
    }

    const renderTargetWidth = zoom > 1.3 ? 1300 : 950;

    const processPages = async () => {
      for (const p of Array.from(pagesToRender)) {
        if (cancelled) return;
        if (renderQueueRef.current.has(p)) continue;

        // Check if already rendered at sufficient quality
        setRenderedPages((prev) => {
          if (prev[p]) return prev;
          return prev;
        });

        renderQueueRef.current.add(p);
        try {
          const url = await renderPdfPageToDataUrl(pdfDoc, p, renderTargetWidth);
          if (!cancelled) {
            setRenderedPages((prev) => {
              const next: Record<number, string> = { ...prev, [p]: url };
              // Evict far-away pages to keep RAM lightweight on mobile (especially for 50–200 page PDFs)
              for (const keyStr of Object.keys(next)) {
                const key = Number(keyStr);
                if (key !== 1 && Math.abs(key - currentPage) > 8) {
                  delete next[key];
                }
              }
              return next;
            });
          }
        } catch {
          // ignore render abort
        } finally {
          renderQueueRef.current.delete(p);
        }
      }
    };

    void processPages();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, currentPage, numPages, zoom]);

  // Lazy-render thumbnails only when thumbnail drawer is open
  useEffect(() => {
    if (!showThumbnails) return;
    let cancelled = false;

    const loadThumbs = async () => {
      for (let p = 1; p <= numPages; p++) {
        if (cancelled) return;
        if (thumbnails[p]) continue;
        try {
          const url = await renderPdfPageToDataUrl(pdfDoc, p, 220);
          if (!cancelled) {
            setThumbnails((prev) => (prev[p] ? prev : { ...prev, [p]: url }));
          }
        } catch {
          // ignore
        }
      }
    };

    void loadThumbs();
    return () => {
      cancelled = true;
    };
  }, [showThumbnails, pdfDoc, numPages, thumbnails]);

  // Initialize StPageFlip instance
  useEffect(() => {
    const mountNode = stageMountRef.current;
    if (!mountNode) return;

    // Clean any previous content
    mountNode.innerHTML = '';

    const hostEl = document.createElement('div');
    hostEl.className = 'w-full h-full flex items-center justify-center';
    mountNode.appendChild(hostEl);

    const createdPages: HTMLDivElement[] = [];
    for (let i = 1; i <= numPages; i++) {
      const div = document.createElement('div');
      div.className = 'bg-white overflow-hidden relative select-none shadow-sm';
      if (i === 1 || i === numPages) {
        div.dataset.density = theme.sampulTunggal ? 'hard' : 'soft';
      } else {
        div.dataset.density = 'soft';
      }
      createdPages.push(div);
    }
    setPageElements(createdPages);

    // Calculate balanced base book page dimensions based on PDF's actual aspect ratio
    const ratio = pageWidth > 0 && pageHeight > 0 ? pageWidth / pageHeight : 0.707;
    const baseHeight = isMobile ? 600 : 760;
    const baseWidth = Math.round(baseHeight * ratio);

    const singlePageOnly = isMobile || numPages === 1;

    const flip = new PageFlip(hostEl, {
      width: Math.max(240, baseWidth),
      height: baseHeight,
      size: 'stretch',
      minWidth: 220,
      maxWidth: singlePageOnly ? 1050 : 960,
      minHeight: 280,
      maxHeight: 1300,
      drawShadow: true,
      flippingTime: 600,
      usePortrait: singlePageOnly,
      autoSize: true,
      maxShadowOpacity: 0.42,
      showCover: theme.sampulTunggal && numPages > 1,
      mobileScrollSupport: true,
      clickEventForward: true,
      useMouseEvents: true,
      showPageCorners: numPages > 1,
      disableFlipByClick: numPages === 1,
      startPage: Math.min(numPages - 1, Math.max(0, currentPage - 1)),
    });

    flip.loadFromHTML(createdPages);

    flip.on('flip', (e) => {
      const nextIndex = typeof e.data === 'number' ? e.data : 0;
      const nextPageNum = nextIndex + 1;
      setCurrentPage(nextPageNum);
      setJumpInput(String(nextPageNum));
      onPageChange?.(nextPageNum);
      if (soundEnabled) {
        playPageFlipSound();
      }
    });

    pageFlipRef.current = flip;

    return () => {
      pageFlipRef.current = null;
      setPageElements([]);
      try {
        flip.destroy();
      } catch {
        // ignore cleanup errors
      }
    };
    // Re-initialize only when document, layout mode, or cover mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfDoc, numPages, pageWidth, pageHeight, isMobile, theme.sampulTunggal]);

  const goPrev = useCallback(() => {
    if (numPages <= 1) return;
    pageFlipRef.current?.flipPrev();
  }, [numPages]);

  const goNext = useCallback(() => {
    if (numPages <= 1) return;
    pageFlipRef.current?.flipNext();
  }, [numPages]);

  const goToPage = useCallback(
    (pageNumber: number) => {
      const clamped = Math.min(numPages, Math.max(1, pageNumber));
      setCurrentPage(clamped);
      setJumpInput(String(clamped));
      onPageChange?.(clamped);
      if (numPages > 1) {
        pageFlipRef.current?.flip(clamped - 1);
      }
    },
    [numPages, onPageChange],
  );

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'Escape') {
        if (activeYouTubeUrl) setActiveYouTubeUrl(null);
        else if (showThumbnails) setShowThumbnails(false);
        else if (zoom > 1) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goPrev, goNext, activeYouTubeUrl, showThumbnails, zoom]);

  const toggleFullscreen = async () => {
    if (!wrapperRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await wrapperRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen unavailable in restricted iframe
    }
  };

  const handleZoomIn = () => setZoom((z) => Math.min(2.4, Math.round((z + 0.25) * 100) / 100));
  const handleZoomOut = () => {
    setZoom((z) => {
      const next = Math.max(1, Math.round((z - 0.25) * 100) / 100);
      if (next === 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };
  const handleZoomReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Hotspot grouping by page
  const hotspotsByPage = useMemo(() => {
    const map = new Map<number, Hotspot[]>();
    for (const hs of hotspots) {
      const list = map.get(hs.halaman) || [];
      list.push(hs);
      map.set(hs.halaman, list);
    }
    return map;
  }, [hotspots]);

  const presetMeta = THEME_PRESETS[theme.preset] || THEME_PRESETS.galeri;
  const isLightStage = presetMeta.teksKontrol === 'dark';
  const stageBgColor = theme.warnaLatar || presetMeta.warnaLatar;
  const accentColor = theme.warnaAksen || presetMeta.warnaAksen;
  const hasBgImage = Boolean(theme.gambarLatarUrl && isSafeHttpUrl(theme.gambarLatarUrl));

  const stageStyle: React.CSSProperties = {
    backgroundColor: stageBgColor,
    ...(hasBgImage
      ? {
          backgroundImage: `linear-gradient(rgba(10, 12, 16, 0.42), rgba(10, 12, 16, 0.42)), url("${theme.gambarLatarUrl}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {}),
  };

  const activeEmbedUrl = activeYouTubeUrl ? getYouTubeEmbedUrl(activeYouTubeUrl) : null;
  const pageRatio = pageWidth > 0 && pageHeight > 0 ? pageWidth / pageHeight : 0.707;
  const singlePageMode = isMobile || numPages === 1;
  const chromeHeight = isFullPage || isFullscreen ? 72 : 144;
  const availHeight = Math.max(320, viewportHeight - chromeHeight);
  const optimalStageWidth = Math.round(availHeight * pageRatio * (singlePageMode ? 1 : 2));

  return (
    <div
      ref={wrapperRef}
      style={stageStyle}
      className={`relative flex flex-col overflow-hidden ${
        isFullPage || isFullscreen ? 'h-dvh w-screen' : 'h-[calc(100vh-4rem)] min-h-[580px] w-full'
      }`}
    >
      {/* Top Reader Bar (hidden in fullPage / embed mode so book starts full-screen from page 1) */}
      {!isFullPage && (
        <div
          className={`relative z-20 flex h-14 items-center justify-between gap-4 border-b px-3 sm:px-5 ${
            isLightStage && !hasBgImage
              ? 'border-neutral-200/90 bg-white/90 text-neutral-900 backdrop-blur-sm'
              : 'border-white/10 bg-black/40 text-white backdrop-blur-md'
          }`}
        >
          <div className="flex min-w-0 items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className={`inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isLightStage && !hasBgImage ? 'hover:bg-neutral-100 text-neutral-700' : 'hover:bg-white/10 text-neutral-200'
                }`}
              >
                <ChevronLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Kembali</span>
              </button>
            )}
            {theme.logoUrl && (isSafeHttpUrl(theme.logoUrl) || theme.logoUrl.startsWith('/api/assets/')) && (
              <img
                src={theme.logoUrl}
                alt="Logo penerbit"
                className="h-7 w-auto max-w-[110px] rounded object-contain shrink-0"
                referrerPolicy="no-referrer"
              />
            )}
            <h1 className="truncate text-sm font-semibold sm:text-base">{judul}</h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {onSaveAndShare && (
              <button
                type="button"
                onClick={onSaveAndShare}
                style={{ backgroundColor: accentColor }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Simpan &amp; Bagikan</span>
              </button>
            )}
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isLightStage && !hasBgImage
                    ? 'border-neutral-300 text-neutral-800 hover:bg-neutral-100'
                    : 'border-white/20 text-white hover:bg-white/10'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sesuaikan Tema</span>
              </button>
            )}
            {onShare && (
              <button
                type="button"
                onClick={onShare}
                style={{ backgroundColor: accentColor }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-white transition-opacity hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Bagikan</span>
              </button>
            )}
            {onReport && (
              <button
                type="button"
                onClick={onReport}
                title="Laporkan konten"
                aria-label="Laporkan konten"
                className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                  isLightStage && !hasBgImage ? 'text-neutral-500 hover:bg-neutral-100' : 'text-neutral-300 hover:bg-white/10'
                }`}
              >
                <Flag className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Subtle Floating Publisher Logo in FullPage Mode */}
      {isFullPage && theme.logoUrl && (isSafeHttpUrl(theme.logoUrl) || theme.logoUrl.startsWith('/api/assets/')) && (
        <div className="pointer-events-none absolute top-3 left-3 z-20">
          <img
            src={theme.logoUrl}
            alt="Logo penerbit"
            className="h-8 w-auto max-w-[130px] rounded bg-white/80 p-1 object-contain shadow-xs backdrop-blur-xs"
            referrerPolicy="no-referrer"
          />
        </div>
      )}

      {/* Main Flipbook Stage */}
      <div
        className={`relative flex flex-1 items-center justify-center overflow-hidden ${
          isFullPage ? 'px-2 py-2 sm:px-10 sm:py-2.5' : 'px-2 py-4 sm:px-12 sm:py-6'
        }`}
      >
        {/* Left Floating Arrow */}
        {numPages > 1 && (
          <button
            type="button"
            onClick={goPrev}
            disabled={currentPage <= 1}
            aria-label="Halaman sebelumnya"
            className={`absolute left-2 sm:left-4 z-20 flex h-11 w-11 items-center justify-center rounded-full border transition-all disabled:opacity-25 ${
              isLightStage && !hasBgImage
                ? 'border-neutral-300 bg-white/90 text-neutral-900 shadow-sm hover:bg-white'
                : 'border-white/15 bg-black/45 text-white hover:bg-black/70'
            }`}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        {/* Zoomable & Pannable Container */}
        <div
          className={`relative flex h-full w-full items-center justify-center ${
            zoom > 1 ? (isPanning ? 'cursor-grabbing' : 'cursor-grab') : ''
          }`}
          onPointerDown={(e) => {
            if (zoom <= 1) return;
            if ((e.target as HTMLElement).closest('a, button')) return;
            setIsPanning(true);
            panStartRef.current = { x: e.clientX, y: e.clientY, origX: pan.x, origY: pan.y };
          }}
          onPointerMove={(e) => {
            if (!isPanning) return;
            setPan({
              x: panStartRef.current.origX + (e.clientX - panStartRef.current.x) / zoom,
              y: panStartRef.current.origY + (e.clientY - panStartRef.current.y) / zoom,
            });
          }}
          onPointerUp={() => setIsPanning(false)}
          onPointerCancel={() => setIsPanning(false)}
        >
          <div
            style={{
              maxWidth: `${optimalStageWidth}px`,
              transform: `scale(${zoom}) translate(${pan.x}px, ${pan.y}px)`,
              transition: isPanning ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            className="flex h-full w-full items-center justify-center"
          >
            <div ref={stageMountRef} className="flex h-full w-full items-center justify-center" />
          </div>
        </div>

        {/* Right Floating Arrow */}
        {numPages > 1 && (
          <button
            type="button"
            onClick={goNext}
            disabled={currentPage >= numPages}
            aria-label="Halaman berikutnya"
            className={`absolute right-2 sm:right-4 z-20 flex h-11 w-11 items-center justify-center rounded-full border transition-all disabled:opacity-25 ${
              isLightStage && !hasBgImage
                ? 'border-neutral-300 bg-white/90 text-neutral-900 shadow-sm hover:bg-white'
                : 'border-white/15 bg-black/45 text-white hover:bg-black/70'
            }`}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}

        {/* Thumbnail Drawer Overlay */}
        {showThumbnails && (
          <aside
            aria-label="Daftar thumbnail halaman"
            className="absolute inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-neutral-200 bg-white/95 text-neutral-900 shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
              <span className="text-sm font-semibold">Daftar Halaman ({numPages})</span>
              <button
                type="button"
                onClick={() => setShowThumbnails(false)}
                aria-label="Tutup daftar halaman"
                className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 overflow-y-auto p-3">
              {Array.from({ length: numPages }, (_, idx) => idx + 1).map((pageNum) => {
                const thumbUrl = thumbnails[pageNum];
                const isActive = pageNum === currentPage;
                return (
                  <button
                    key={pageNum}
                    type="button"
                    onClick={() => {
                      goToPage(pageNum);
                      if (isMobile) setShowThumbnails(false);
                    }}
                    className={`group flex flex-col items-center rounded-lg border p-1.5 text-center transition-colors ${
                      isActive
                        ? 'border-blue-600 bg-blue-50/70'
                        : 'border-neutral-200 bg-white hover:border-neutral-300'
                    }`}
                  >
                    <div className="aspect-[3/4] w-full overflow-hidden rounded bg-neutral-100">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={`Halaman ${pageNum}`}
                          className="h-full w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs text-neutral-400 tabular-nums">
                          {pageNum}
                        </div>
                      )}
                    </div>
                    <span className="mt-1.5 font-mono text-xs text-neutral-600 tabular-nums">
                      Hal. {pageNum}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Reading Controls Bar */}
      <div
        className={`relative z-20 flex h-14 items-center justify-between gap-2 border-t px-3 sm:px-6 ${
          isLightStage && !hasBgImage
            ? 'border-neutral-200/90 bg-white/90 text-neutral-900 backdrop-blur-sm'
            : 'border-white/10 bg-black/45 text-white backdrop-blur-md'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowThumbnails((v) => !v)}
            aria-label="Daftar thumbnail halaman"
            title="Daftar halaman"
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              showThumbnails
                ? 'bg-blue-700 text-white'
                : isLightStage && !hasBgImage
                  ? 'hover:bg-neutral-100 text-neutral-700'
                  : 'hover:bg-white/10 text-neutral-200'
            }`}
          >
            <LayoutGrid className="h-4 w-4" />
            <span className="hidden sm:inline">Thumbnail</span>
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            aria-label={soundEnabled ? 'Matikan suara balik halaman' : 'Nyalakan suara balik halaman'}
            title={soundEnabled ? 'Suara aktif' : 'Suara nonaktif'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
              isLightStage && !hasBgImage ? 'hover:bg-neutral-100 text-neutral-700' : 'hover:bg-white/10 text-neutral-200'
            }`}
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>

        {/* Center Page Jump */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = parseInt(jumpInput, 10);
            if (!Number.isNaN(parsed)) goToPage(parsed);
          }}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={goPrev}
            disabled={currentPage <= 1 || numPages <= 1}
            aria-label="Sebelumnya"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors disabled:opacity-30 ${
              isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
            }`}
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums">
            <input
              type="text"
              inputMode="numeric"
              aria-label="Lompat ke halaman"
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              onBlur={() => setJumpInput(String(currentPage))}
              className={`h-8 w-12 rounded border text-center text-xs font-mono tabular-nums focus:outline-none ${
                isLightStage && !hasBgImage
                  ? 'border-neutral-300 bg-white text-neutral-900 focus:border-blue-600'
                  : 'border-white/20 bg-white/10 text-white focus:border-blue-400'
              }`}
            />
            <span className="opacity-70">/ {numPages}</span>
          </div>

          <button
            type="button"
            onClick={goNext}
            disabled={currentPage >= numPages || numPages <= 1}
            aria-label="Berikutnya"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors disabled:opacity-30 ${
              isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
            }`}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </form>

        {/* Zoom & Fullscreen */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoom <= 1}
            aria-label="Perkecil"
            title="Perkecil"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors disabled:opacity-30 ${
              isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
            }`}
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="hidden sm:inline-block w-12 text-center font-mono text-xs tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoom >= 2.4}
            aria-label="Perbesar"
            title="Perbesar"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors disabled:opacity-30 ${
              isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
            }`}
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          {zoom > 1 && (
            <button
              type="button"
              onClick={handleZoomReset}
              aria-label="Reset zoom"
              title="Reset zoom"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
          {onDownload && (
            <button
              type="button"
              disabled={isDownloading}
              onClick={async () => {
                if (isDownloading) return;
                setIsDownloading(true);
                try {
                  await onDownload();
                } finally {
                  setIsDownloading(false);
                }
              }}
              aria-label="Unduh PDF asli"
              title="Unduh file PDF asli"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors disabled:opacity-40 ${
                isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
              }`}
            >
              <Download className="h-4 w-4" />
            </button>
          )}
          {isFullPage && onShare && !embedMode && (
            <button
              type="button"
              onClick={onShare}
              aria-label="Bagikan flipbook"
              title="Bagikan flipbook"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
              }`}
            >
              <Share2 className="h-4 w-4" />
            </button>
          )}
          {isFullPage && onReport && !embedMode && (
            <button
              type="button"
              onClick={onReport}
              aria-label="Laporkan konten"
              title="Laporkan konten"
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
              }`}
            >
              <Flag className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            title={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
              isLightStage && !hasBgImage ? 'hover:bg-neutral-100' : 'hover:bg-white/10'
            }`}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Portal rendered PDF pages & percentage-based hotspots inside StPageFlip page elements */}
      {pageElements.map((el, idx) => {
        const pageNum = idx + 1;
        const pageImg = renderedPages[pageNum];
        const pageHotspots = hotspotsByPage.get(pageNum) || [];

        return createPortal(
          <div className="relative h-full w-full bg-white overflow-hidden">
            {pageImg ? (
              <img
                src={pageImg}
                alt={`Halaman ${pageNum}`}
                className="h-full w-full object-contain pointer-events-none select-none"
                draggable={false}
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-neutral-50 text-neutral-400">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-neutral-300 border-t-blue-600" />
                <span className="mt-2 font-mono text-xs tabular-nums">Halaman {pageNum}</span>
              </div>
            )}

            {/* Percentage-positioned Hotspots */}
            {pageHotspots.map((hs) => {
              const safeUrl = isSafeHttpUrl(hs.url) ? hs.url : '';
              if (!safeUrl) return null;

              const style: React.CSSProperties = {
                left: `${hs.x}%`,
                top: `${hs.y}%`,
                width: `${hs.lebar}%`,
                height: `${hs.tinggi}%`,
              };

              if (hs.jenis === 'youtube') {
                return (
                  <button
                    key={hs.id}
                    type="button"
                    style={style}
                    title={hs.label || 'Putar video YouTube'}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveYouTubeUrl(safeUrl);
                    }}
                    className="group absolute z-10 flex items-center justify-center gap-1.5 rounded-md border border-blue-600/80 bg-blue-600/20 px-2 text-xs font-medium text-blue-950 backdrop-blur-[1px] transition-colors hover:bg-blue-600/35"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-white shrink-0 shadow-sm">
                      <Play className="h-3 w-3 fill-current ml-0.5" />
                    </span>
                    {hs.label && (
                      <span className="hidden sm:inline truncate rounded bg-white/95 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-900 shadow-xs">
                        {hs.label}
                      </span>
                    )}
                  </button>
                );
              }

              return (
                <a
                  key={hs.id}
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={style}
                  title={hs.label || safeUrl}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="group absolute z-10 flex items-center justify-center gap-1.5 rounded-md border border-blue-600/80 bg-blue-600/15 px-2 text-xs font-medium text-blue-950 backdrop-blur-[1px] transition-colors hover:bg-blue-600/30"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-700 text-white shrink-0 shadow-sm">
                    <ExternalLink className="h-3 w-3" />
                  </span>
                  {hs.label && (
                    <span className="hidden sm:inline truncate rounded bg-white/95 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-900 shadow-xs">
                      {hs.label}
                    </span>
                  )}
                </a>
              );
            })}

            {/* Subtle Page Number Footer */}
            {theme.tampilkanNomorHalaman && (
              <div className="pointer-events-none absolute bottom-1.5 inset-x-0 flex justify-center">
                <span className="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[10px] text-neutral-500 tabular-nums">
                  {pageNum}
                </span>
              </div>
            )}
          </div>,
          el,
          `page-${pageNum}`,
        );
      })}

      {/* YouTube Player Modal */}
      {activeYouTubeUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pemutar video YouTube"
        >
          <div className="w-full max-w-3xl overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-3 text-white">
              <span className="text-sm font-medium">Video Tersemat</span>
              <button
                type="button"
                onClick={() => setActiveYouTubeUrl(null)}
                aria-label="Tutup pemutar video"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-neutral-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="aspect-video w-full bg-black">
              {activeEmbedUrl ? (
                <iframe
                  src={activeEmbedUrl}
                  title="Video YouTube"
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-neutral-300">
                  <p className="text-sm">Tautan video ini tidak dapat disematkan langsung.</p>
                  <a
                    href={activeYouTubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800"
                  >
                    Buka di YouTube
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
