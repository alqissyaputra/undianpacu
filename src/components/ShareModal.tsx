import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Link2, MessageCircle, Share2, X } from 'lucide-react';
import {
  buildFacebookShareHref,
  buildWhatsAppShareHref,
  buildXShareHref,
  SharePayload,
} from '../lib/shareUtils';

interface ShareModalProps {
  payload: SharePayload | null;
  onClose: () => void;
}

export function ShareModal({ payload, onClose }: ShareModalProps) {
  const [copiedMode, setCopiedMode] = useState<'all' | 'link' | null>(null);
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    setCopiedMode(null);
  }, [payload?.url, payload?.text]);

  useEffect(() => {
    if (!payload) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [payload, onClose]);

  if (!payload) return null;

  const waHref = buildWhatsAppShareHref(payload.text, payload.url);
  const fbHref = buildFacebookShareHref(payload.url, payload.text);
  const xHref = buildXShareHref(payload.text, payload.url);

  const handleCopy = async (mode: 'all' | 'link') => {
    const content = mode === 'link' ? payload.url : `${payload.text}\n\n${payload.url}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(content);
      } else {
        const ta = document.createElement('textarea');
        ta.value = content;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 2200);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
    } catch {
      // Ignore user-cancelled share sheet
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={payload.title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-2xl overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-1 bg-theme-stripe" />

        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 text-theme-accent shrink-0" />
              <span className="truncate">{payload.title}</span>
            </h2>
            {payload.subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {payload.subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog bagikan"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Pratinjau Pesan
            </p>
            <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
              {payload.text}
            </pre>
            <p className="text-[11px] font-mono text-theme-primary break-all pt-1 border-t border-slate-200 dark:border-slate-800">
              {payload.url}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Kirim ke WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={fbHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span>Facebook</span>
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
              <a
                href={xHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <span>X / Twitter</span>
                <ExternalLink className="w-3 h-3 opacity-70" />
              </a>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopy('all')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {copiedMode === 'all' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700 dark:text-emerald-400">Pesan Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-theme-accent" />
                    <span>Salin Pesan</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleCopy('link')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {copiedMode === 'link' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700 dark:text-emerald-400">Tautan Tersalin</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5 text-theme-accent" />
                    <span>Salin Tautan</span>
                  </>
                )}
              </button>
            </div>

            {canNativeShare && (
              <button
                type="button"
                onClick={() => void handleNativeShare()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-theme-soft text-theme-primary border border-slate-200 dark:border-slate-700 hover:opacity-90 cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Bagikan lewat Aplikasi Lainnya...</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
