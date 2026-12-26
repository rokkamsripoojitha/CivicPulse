import React, { useEffect, useRef, useState } from 'react';
import { ImageOff, Maximize2, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SafeImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  fallbackLabel?: string;
  compactFallback?: boolean;
  /** When true, clicking a loaded photo opens a full-size accessible preview lightbox. */
  expandable?: boolean;
  /** Optional one-shot callback to refresh an expired signed URL if loading fails. */
  onRetryExpired?: () => Promise<string | null | undefined>;
}

/**
 * Resilient image component for private Supabase signed URLs & demo images.
 * - Never renders an empty `src=""` tag (avoids browser broken-image icons).
 * - Immediately displays already-cached images (no stuck opacity-0 state).
 * - Switches cleanly to an attractive, theme-aware fallback when missing or restricted.
 * - Supports optional one-shot retry for expired signed URLs and expandable preview lightbox.
 */
export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt = '',
  className,
  fallbackLabel = 'No photo attached',
  compactFallback = false,
  expandable = false,
  onRetryExpired,
  onClick,
  ...props
}) => {
  const imgRef = useRef<HTMLImageElement>(null);
  const [activeSrc, setActiveSrc] = useState<string>(typeof src === 'string' ? src.trim() : '');
  const [failed, setFailed] = useState(false);
  const [retried, setRetried] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    const clean = typeof src === 'string' ? src.trim() : '';
    setActiveSrc(clean);
    setFailed(false);
    setRetried(false);
  }, [src]);

  // Ensure cached/instant images that failed before hydration are detected cleanly
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && activeSrc && el.naturalWidth === 0) {
      void handleError();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSrc]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setLightboxOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [lightboxOpen]);

  const handleError = async () => {
    if (!retried && onRetryExpired) {
      setRetried(true);
      try {
        const refreshed = await onRetryExpired();
        if (refreshed && refreshed.trim()) {
          setActiveSrc(refreshed.trim());
          setFailed(false);
          return;
        }
      } catch {
        // Fall through to graceful fallback state
      }
    }
    setFailed(true);
  };

  if (!activeSrc || failed) {
    return (
      <div
        role="img"
        aria-label={alt || fallbackLabel}
        className={cn(
          'flex flex-col items-center justify-center gap-1.5 bg-slate-100/90 text-slate-400 dark:bg-[#0D152B] dark:text-[#6E7FA0] select-none',
          className
        )}
      >
        <span
          className={cn(
            'flex items-center justify-center rounded-xl bg-white/80 text-slate-400 shadow-2xs dark:bg-[#16213D] dark:text-[#8495B6]',
            compactFallback ? 'h-6 w-6 rounded-lg' : 'h-9 w-9'
          )}
        >
          <ImageOff className={compactFallback ? 'w-3.5 h-3.5' : 'w-4 h-4'} aria-hidden="true" />
        </span>
        {!compactFallback && (
          <span className="text-[11px] font-medium text-center px-3 leading-tight text-slate-500 dark:text-[#8495B6]">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  if (!expandable) {
    return (
      <img
        ref={imgRef}
        src={activeSrc}
        alt={alt}
        decoding="async"
        onError={() => void handleError()}
        onClick={onClick}
        className={cn('bg-slate-100 dark:bg-[#0D152B]', className)}
        {...props}
      />
    );
  }

  return (
    <>
      <div className={cn('relative group overflow-hidden bg-slate-100 dark:bg-[#0D152B]', className)}>
        <img
          ref={imgRef}
          src={activeSrc}
          alt={alt}
          decoding="async"
          onError={() => void handleError()}
          onClick={(e) => {
            e.stopPropagation();
            setLightboxOpen(true);
            onClick?.(e);
          }}
          className="h-full w-full object-cover cursor-zoom-in transition-transform duration-200 group-hover:scale-[1.02]"
          {...props}
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxOpen(true);
          }}
          aria-label={`Expand image: ${alt || 'Photo'}`}
          className="absolute bottom-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-[#080D20]/70 text-white backdrop-blur-xs opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-[#5145F5] cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {lightboxOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Image preview: ${alt || 'Complaint photo'}`}
          onClick={(e) => {
            e.stopPropagation();
            setLightboxOpen(false);
          }}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#080D20]/88 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxOpen(false);
            }}
            aria-label="Close image preview"
            className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={activeSrc}
            alt={alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl border border-white/10"
          />
          {alt && (
            <p className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-[#111A30]/90 px-4 py-1.5 text-xs font-medium text-slate-200 border border-[#1E2B4A] max-w-[90vw] truncate">
              {alt}
            </p>
          )}
        </div>
      )}
    </>
  );
};
