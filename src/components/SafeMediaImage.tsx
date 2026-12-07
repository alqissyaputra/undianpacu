import React, { useEffect, useState } from 'react';
import { Award, Trophy } from 'lucide-react';

export const DEFAULT_EVENT_IMAGE = '/src/assets/images/event_banner_crimson_gold_1796619011390.jpg';
export const DEFAULT_JALUR_IMAGE = '/src/assets/images/jalur_boat_crimson_gold_1796619012461.jpg';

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
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);

  useEffect(() => {
    setFailedPrimary(false);
    setFailedFallback(false);
  }, [src, fallbackSrc]);

  const activeSrc = !failedPrimary && src ? src : fallbackSrc;

  if (failedFallback) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-[#1A0D0E] via-[#2A0E12] to-[#120D0B] flex flex-col items-center justify-center text-amber-300/85 p-4">
        {variant === 'event' ? (
          <Trophy className="w-7 h-7 mb-1.5 opacity-85" />
        ) : (
          <Award className="w-7 h-7 mb-1.5 opacity-85" />
        )}
        <span className="text-xs font-medium text-stone-200 text-center line-clamp-1">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => {
        if (!failedPrimary && src) {
          setFailedPrimary(true);
        } else {
          setFailedFallback(true);
        }
      }}
      className={className}
    />
  );
}
