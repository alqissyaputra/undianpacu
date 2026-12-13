import React from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';
import { SponsorConfig } from '../types/models';
import { DEFAULT_EVENT_IMAGE, SafeMediaImage } from './SafeMediaImage';

interface SponsorBannerProps {
  sponsorConfig: SponsorConfig | null | undefined;
}

export function SponsorBanner({ sponsorConfig }: SponsorBannerProps) {
  if (!sponsorConfig || !sponsorConfig.enabled) return null;
  const activeSponsors = sponsorConfig.sponsors || [];
  if (activeSponsors.length === 0) return null;

  const mainSponsor = activeSponsors.find((s) => s.tier === 'utama') || activeSponsors[0];
  const supportingSponsors = activeSponsors.filter((s) => s.id !== mainSponsor?.id);

  return (
    <section
      aria-label="Mitra Sponsor Resmi"
      className="w-full bg-white/95 dark:bg-[#0D1322] border-b border-slate-200 dark:border-slate-800/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-theme-primary">
            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>{sponsorConfig.bannerTitle}</span>
          </div>
          {sponsorConfig.bannerSubtitle && (
            <span className="text-slate-500 dark:text-slate-400 leading-snug">
              {sponsorConfig.bannerSubtitle}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {/* Main Sponsor Banner */}
          {mainSponsor && (
            <div
              className={`${
                supportingSponsors.length > 0 ? 'lg:col-span-6' : 'lg:col-span-12'
              } rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 overflow-hidden flex items-center gap-3.5 p-2.5`}
            >
              <div className="w-24 sm:w-28 h-16 rounded-lg overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-900">
                <SafeMediaImage
                  src={mainSponsor.imageUrl}
                  fallbackSrc={DEFAULT_EVENT_IMAGE}
                  alt={mainSponsor.name}
                  variant="event"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  <span>Sponsor Utama</span>
                  {mainSponsor.linkUrl && (
                    <a
                      href={mainSponsor.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-theme-primary hover:underline"
                    >
                      <span>Kunjungi</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
                <p className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                  {mainSponsor.name}
                </p>
                {mainSponsor.tagline && (
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-1">
                    {mainSponsor.tagline}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Supporting Sponsors Grid */}
          {supportingSponsors.length > 0 && (
            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {supportingSponsors.slice(0, 4).map((sp) => (
                <div
                  key={sp.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-2 flex items-center gap-3 min-w-0"
                >
                  <div className="w-14 h-12 rounded-lg overflow-hidden shrink-0 border border-slate-200 dark:border-slate-700 bg-slate-900">
                    <SafeMediaImage
                      src={sp.imageUrl}
                      fallbackSrc={DEFAULT_EVENT_IMAGE}
                      alt={sp.name}
                      variant="event"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Sponsor Pendukung
                    </p>
                    <p className="font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {sp.name}
                    </p>
                    {sp.tagline && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {sp.tagline}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
