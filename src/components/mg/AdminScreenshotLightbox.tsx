import React, { useState, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, RotateCcw, Maximize2 } from 'lucide-react';

interface AdminScreenshotLightboxProps {
  imageUrl: string | null;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}

export const AdminScreenshotLightbox: React.FC<AdminScreenshotLightboxProps> = ({
  imageUrl,
  title = 'Payment Screenshot Verification',
  subtitle = '',
  onClose,
}) => {
  const [zoom, setZoom] = useState<number>(1);

  useEffect(() => {
    setZoom(1);
  }, [imageUrl]);

  useEffect(() => {
    if (!imageUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(3.5, Math.round((z + 0.25) * 100) / 100));
      if (e.key === '-') setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [imageUrl, onClose]);

  if (!imageUrl) return null;

  const zoomIn = () => setZoom((z) => Math.min(3.5, Math.round((z + 0.25) * 100) / 100));
  const zoomOut = () => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100));
  const resetZoom = () => setZoom(1);

  return (
    <div
      data-testid="admin-fullscreen-screenshot-viewer"
      className="fixed inset-0 z-[100] bg-black/92 backdrop-blur-sm flex flex-col"
      role="dialog"
      aria-modal="true"
    >
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-3 bg-darkbrown-950/90 border-b border-white/15 text-white shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Maximize2 className="w-4 h-4 text-amber-400 shrink-0" />
            <h4 className="text-xs sm:text-sm font-black truncate">{title}</h4>
          </div>
          {subtitle && <p className="text-[11px] text-cream-200 truncate">{subtitle}</p>}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            data-testid="lightbox-zoom-out"
            onClick={zoomOut}
            disabled={zoom <= 0.5}
            className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white text-xs font-black flex items-center gap-1"
            title="Zoom Out"
          >
            <ZoomOut className="w-4 h-4" />
            <span className="hidden sm:inline">Zoom Out</span>
          </button>

          <span
            data-testid="lightbox-zoom-level"
            className="px-2.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-200 font-mono text-xs font-black min-w-[54px] text-center"
          >
            {Math.round(zoom * 100)}%
          </span>

          <button
            type="button"
            data-testid="lightbox-zoom-in"
            onClick={zoomIn}
            disabled={zoom >= 3.5}
            className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-40 text-white text-xs font-black flex items-center gap-1"
            title="Zoom In"
          >
            <ZoomIn className="w-4 h-4" />
            <span className="hidden sm:inline">Zoom In</span>
          </button>

          <button
            type="button"
            onClick={resetZoom}
            className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold flex items-center gap-1"
            title="Reset Zoom (100%)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Reset</span>
          </button>

          <button
            type="button"
            data-testid="lightbox-close-btn"
            onClick={onClose}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black flex items-center gap-1 ml-1"
            title="Close Viewer"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Scrollable Full-Resolution Image Canvas */}
      <div
        className="flex-1 overflow-auto flex items-center justify-center p-3 sm:p-6 cursor-zoom-out"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={imageUrl}
          alt={title}
          onClick={(e) => e.stopPropagation()}
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'center center',
            transition: 'transform 150ms ease-out',
          }}
          className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl border border-white/20 bg-white select-none"
        />
      </div>
    </div>
  );
};
