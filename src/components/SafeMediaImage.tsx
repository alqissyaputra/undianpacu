import React, { useEffect, useState } from 'react';
import { Award, Trophy } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import defaultEventImg from '../assets/images/event_banner_crimson_gold_1796619011390.jpg';
import eventPacuBannerImg from '../assets/images/event_pacu_banner_1796617677098.jpg';
import defaultJalurImg from '../assets/images/jalur_boat_crimson_gold_1796619012461.jpg';
import jalurBoatDefaultImg from '../assets/images/jalur_boat_default_1796617676477.jpg';
import defaultHeroImg from '../assets/images/pacu_hero_crimson_gold_1796619009897.jpg';
import portalWorkspaceHeroImg from '../assets/images/portal_workspace_hero_1796616080048.jpg';

export const DEFAULT_EVENT_IMAGE = defaultEventImg;
export const DEFAULT_JALUR_IMAGE = defaultJalurImg;
export const DEFAULT_HERO_IMAGE = defaultHeroImg;

const BUNDLED_ASSETS: Record<string, string> = {
  '/src/assets/images/event_banner_crimson_gold_1796619011390.jpg': defaultEventImg,
  '/src/assets/images/event_pacu_banner_1796617677098.jpg': eventPacuBannerImg,
  '/src/assets/images/jalur_boat_crimson_gold_1796619012461.jpg': defaultJalurImg,
  '/src/assets/images/jalur_boat_default_1796617676477.jpg': jalurBoatDefaultImg,
  '/src/assets/images/pacu_hero_crimson_gold_1796619009897.jpg': defaultHeroImg,
  '/src/assets/images/portal_workspace_hero_1796616080048.jpg': portalWorkspaceHeroImg,
};

export function resolveMediaSrc(url?: string): string | undefined {
  if (!url) return url;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (BUNDLED_ASSETS[trimmed]) return BUNDLED_ASSETS[trimmed];
  if (trimmed.startsWith('/src/assets/')) {
    const base = import.meta.env.BASE_URL || './';
    const prefix = base.endsWith('/') ? base : `${base}/`;
    return `${prefix}${trimmed.slice(1)}`;
  }
  return trimmed;
}

interface SafeMediaImageProps {
  src?: string;
  fallbackSrc: string;
  alt: string;
  className?: string;
  variant?: 'event' | 'jalur';
}

export function SafeMediaImage({
  src,
  fallbackSrc,
  alt,
  className = 'w-full h-full object-cover',
  variant = 'jalur',
}: SafeMediaImageProps) {
  const { defaultJalurPhotoUrl } = useTheme();
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedAdminDefault, setFailedAdminDefault] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);

  const resolvedSrc = resolveMediaSrc(src);
  const resolvedAdminJalurDefault =
    variant === 'jalur' ? resolveMediaSrc(defaultJalurPhotoUrl) : undefined;
  const resolvedFallback = resolveMediaSrc(fallbackSrc) || fallbackSrc;

  useEffect(() => {
    setFailedPrimary(false);
    setFailedAdminDefault(false);
    setFailedFallback(false);
  }, [resolvedSrc, resolvedAdminJalurDefault, resolvedFallback]);

  const activeSrc =
    !failedPrimary && resolvedSrc
      ? resolvedSrc
      : !failedAdminDefault && resolvedAdminJalurDefault
      ? resolvedAdminJalurDefault
      : resolvedFallback;

  if (failedFallback) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 flex flex-col items-center justify-center text-amber-300/85 p-4">
        {variant === 'event' ? (
          <Trophy className="w-7 h-7 mb-1.5 opacity-85" />
        ) : (
          <Award className="w-7 h-7 mb-1.5 opacity-85" />
        )}
        <span className="text-xs font-medium text-slate-200 text-center line-clamp-1">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failedPrimary && resolvedSrc) {
          setFailedPrimary(true);
        } else if (!failedAdminDefault && resolvedAdminJalurDefault) {
          setFailedAdminDefault(true);
        } else {
          setFailedFallback(true);
        }
      }}
      className={className}
    />
  );
}
