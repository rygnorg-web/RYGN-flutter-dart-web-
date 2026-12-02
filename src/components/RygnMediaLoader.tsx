import React, { useEffect, useId, useRef, useState } from 'react';
import rygnLogo from '../assets/rygn-logo.jpg';
import { useCms } from '../contexts/CmsContext';

const LOADER_SHOW_DELAY_MS = 45;
const VIDEO_BUFFER_DELAY_MS = 140;
const IMAGE_LOADER_TIMEOUT_MS = 12000;
const VIDEO_LOADER_TIMEOUT_MS = 14000;

export type RygnLoaderSize = 'sm' | 'md' | 'lg';

interface RygnLoadingRingProps {
  size?: RygnLoaderSize;
  overlayClassName?: string;
  statusText?: string;
  progressPercent?: number;
}

export const RygnLoadingRing: React.FC<RygnLoadingRingProps> = ({
  size = 'md',
  overlayClassName = '',
  statusText,
  progressPercent,
}) => {
  const { getEffectiveValue } = useCms();
  const gradId = useId();
  const innerGradId = useId();

  const logoSrc = getEffectiveValue('global_app_logo', false) || rygnLogo;

  const dimensions =
    size === 'sm'
      ? { ring: 'w-11 h-11', medallion: 'w-6 h-6 p-0.5' }
      : size === 'lg'
        ? { ring: 'w-20 h-20 sm:w-24 sm:h-24', medallion: 'w-11 h-11 sm:w-14 sm:h-14 p-1' }
        : { ring: 'w-16 h-16', medallion: 'w-9 h-9 p-1' };

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={statusText || 'Loading media'}
      className={`pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-slate-950/38 backdrop-blur-[2px] px-3 text-center rygn-media-fade-in ${overlayClassName}`}
    >
      <div className={`relative flex items-center justify-center ${dimensions.ring}`}>
        {/* Soft RYGN Emerald + Gold ambient halo */}
        <span
          aria-hidden="true"
          className="absolute inset-0.5 rounded-full bg-[#0D5B36]/25 ring-1 ring-white/25 rygn-media-ring-halo"
        />

        {/* Primary rotating RYGN Gold arc */}
        <svg
          viewBox="0 0 64 64"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full rygn-media-ring-spin"
        >
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#FFD600" />
              <stop offset="65%" stopColor="#FFD600" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#0D5B36" stopOpacity="0.9" />
            </linearGradient>
          </defs>
          <circle
            cx="32"
            cy="32"
            r="28"
            fill="none"
            stroke="rgba(255, 255, 255, 0.22)"
            strokeWidth="2.5"
          />
          <circle
            cx="32"
            cy="32"
            r="28"
            fill="none"
            stroke={`url(#${gradId})`}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeDasharray="114 66"
          />
        </svg>

        {/* Secondary counter-rotating RYGN Emerald inner accent arc */}
        <svg
          viewBox="0 0 64 64"
          aria-hidden="true"
          className="absolute inset-1.5 w-[calc(100%-0.75rem)] h-[calc(100%-0.75rem)] rygn-media-ring-spin-reverse"
        >
          <defs>
            <linearGradient id={innerGradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0D5B36" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#FFD600" stopOpacity="0.7" />
            </linearGradient>
          </defs>
          <circle
            cx="32"
            cy="32"
            r="28"
            fill="none"
            stroke={`url(#${innerGradId})`}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray="48 130"
          />
        </svg>

        {/* Official RYGN logo medallion centered inside ring */}
        <div
          className={`relative rounded-full bg-[#F2F2F0] shadow-lg ring-2 ring-white/95 flex items-center justify-center overflow-hidden ${dimensions.medallion}`}
        >
          <img
            src={logoSrc}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            loading="eager"
            decoding="sync"
            className="w-full h-full object-contain rounded-full"
          />
        </div>
      </div>

      {(statusText || typeof progressPercent === 'number') && (
        <div className="max-w-[220px] space-y-1">
          {statusText && (
            <p className="text-[11px] font-bold text-white drop-shadow-xs leading-snug">
              {statusText}
            </p>
          )}
          {typeof progressPercent === 'number' && (
            <p className="text-[10px] font-extrabold text-[#FFD600] tabular-nums drop-shadow-xs">
              {Math.min(100, Math.max(0, Math.round(progressPercent)))}%
            </p>
          )}
        </div>
      )}
    </div>
  );
};

interface BrandedImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  loaderSize?: RygnLoaderSize;
  disableLoader?: boolean;
  minLoadingHeightClassName?: string;
  wrapperClassName?: string;
}

export const BrandedImage: React.FC<BrandedImageProps> = ({
  src,
  alt = '',
  className = '',
  loaderSize = 'md',
  disableLoader = false,
  minLoadingHeightClassName = 'min-h-[160px]',
  wrapperClassName,
  onLoad,
  onError,
  ...rest
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() =>
    !src || disableLoader ? 'ready' : 'loading'
  );
  const [revealLoader, setRevealLoader] = useState(false);

  useEffect(() => {
    if (!src || disableLoader) {
      setStatus('ready');
      setRevealLoader(false);
      return;
    }

    const imgEl = imgRef.current;
    if (imgEl && imgEl.complete && imgEl.naturalWidth > 0) {
      setStatus('ready');
      setRevealLoader(false);
      return;
    }

    setStatus('loading');
    setRevealLoader(false);

    const showTimer = window.setTimeout(() => {
      setRevealLoader(true);
    }, LOADER_SHOW_DELAY_MS);

    const safetyTimer = window.setTimeout(() => {
      setStatus('ready');
      setRevealLoader(false);
    }, IMAGE_LOADER_TIMEOUT_MS);

    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(safetyTimer);
    };
  }, [src, disableLoader]);

  const showOverlay = !disableLoader && status === 'loading' && revealLoader;
  const fillsParent = /\bh-full\b/.test(className);
  const hasFixedHeight = /\bh-(?:\d+|\[)/.test(className);
  const isInlineAutoWidth = /\bw-auto\b/.test(className) && !/\bw-full\b/.test(className);
  const resolvedWrapperClass =
    wrapperClassName ??
    (fillsParent
      ? 'relative w-full h-full'
      : isInlineAutoWidth
        ? 'relative inline-block max-w-full'
        : `relative w-full ${showOverlay && !hasFixedHeight ? minLoadingHeightClassName : ''}`);

  return (
    <div className={resolvedWrapperClass}>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className={className}
        onLoad={e => {
          setStatus('ready');
          setRevealLoader(false);
          onLoad?.(e);
        }}
        onError={e => {
          setStatus('error');
          setRevealLoader(false);
          onError?.(e);
        }}
        {...rest}
      />
      {showOverlay && <RygnLoadingRing size={loaderSize} />}
    </div>
  );
};

interface BrandedVideoProps extends React.VideoHTMLAttributes<HTMLVideoElement> {
  loaderSize?: RygnLoaderSize;
  disableLoader?: boolean;
  minLoadingHeightClassName?: string;
  wrapperClassName?: string;
}

export const BrandedVideo: React.FC<BrandedVideoProps> = ({
  src,
  className = '',
  loaderSize = 'md',
  disableLoader = false,
  minLoadingHeightClassName = 'min-h-[180px]',
  wrapperClassName,
  autoPlay,
  preload,
  onLoadedMetadata,
  onLoadedData,
  onCanPlay,
  onPlaying,
  onWaiting,
  onSeeking,
  onSeeked,
  onError,
  ...rest
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const bufferTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(() =>
    !src || disableLoader ? 'ready' : 'loading'
  );
  const [revealLoader, setRevealLoader] = useState(false);

  const isMetadataOnlyIdle = Boolean(!autoPlay && preload === 'metadata');

  const clearTimers = () => {
    if (bufferTimerRef.current !== null) {
      window.clearTimeout(bufferTimerRef.current);
      bufferTimerRef.current = null;
    }
    if (safetyTimerRef.current !== null) {
      window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
  };

  useEffect(() => {
    clearTimers();
    if (!src || disableLoader) {
      setStatus('ready');
      setRevealLoader(false);
      return;
    }

    const videoEl = videoRef.current;
    const minReadyState = isMetadataOnlyIdle ? 1 : 2;
    if (videoEl && videoEl.readyState >= minReadyState) {
      setStatus('ready');
      setRevealLoader(false);
      return;
    }

    setStatus('loading');
    setRevealLoader(false);

    bufferTimerRef.current = window.setTimeout(() => {
      setRevealLoader(true);
    }, LOADER_SHOW_DELAY_MS);

    safetyTimerRef.current = window.setTimeout(() => {
      setStatus('ready');
      setRevealLoader(false);
    }, VIDEO_LOADER_TIMEOUT_MS);

    return clearTimers;
  }, [src, disableLoader, isMetadataOnlyIdle]);

  const markReady = () => {
    clearTimers();
    setStatus('ready');
    setRevealLoader(false);
  };

  const markBuffering = () => {
    if (!src || disableLoader) return;
    clearTimers();
    setStatus('loading');
    bufferTimerRef.current = window.setTimeout(() => {
      setRevealLoader(true);
    }, VIDEO_BUFFER_DELAY_MS);
    safetyTimerRef.current = window.setTimeout(() => {
      setStatus('ready');
      setRevealLoader(false);
    }, VIDEO_LOADER_TIMEOUT_MS);
  };

  const showOverlay = !disableLoader && status === 'loading' && revealLoader;
  const fillsParent = /\bh-full\b/.test(className);
  const hasFixedHeight = /\bh-(?:\d+|\[)/.test(className);
  const isInlineAutoWidth = /\bw-auto\b/.test(className) && !/\bw-full\b/.test(className);
  const resolvedWrapperClass =
    wrapperClassName ??
    (fillsParent
      ? 'relative w-full h-full'
      : isInlineAutoWidth
        ? 'relative inline-block max-w-full'
        : `relative w-full ${showOverlay && !hasFixedHeight ? minLoadingHeightClassName : ''}`);

  return (
    <div className={resolvedWrapperClass}>
      <video
        ref={videoRef}
        src={src}
        autoPlay={autoPlay}
        preload={preload}
        className={className}
        onLoadedMetadata={e => {
          if (isMetadataOnlyIdle) {
            markReady();
          }
          onLoadedMetadata?.(e);
        }}
        onLoadedData={e => {
          markReady();
          onLoadedData?.(e);
        }}
        onCanPlay={e => {
          markReady();
          onCanPlay?.(e);
        }}
        onPlaying={e => {
          markReady();
          onPlaying?.(e);
        }}
        onWaiting={e => {
          markBuffering();
          onWaiting?.(e);
        }}
        onSeeking={e => {
          markBuffering();
          onSeeking?.(e);
        }}
        onSeeked={e => {
          markReady();
          onSeeked?.(e);
        }}
        onError={e => {
          clearTimers();
          setStatus('error');
          setRevealLoader(false);
          onError?.(e);
        }}
        {...rest}
      />
      {showOverlay && <RygnLoadingRing size={loaderSize} />}
    </div>
  );
};
