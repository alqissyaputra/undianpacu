import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleButtonProps {
  compact?: boolean;
}

export function ThemeToggleButton({ compact = false }: ThemeToggleButtonProps) {
  const { theme, setTheme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';

  if (compact) {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Ubah ke Tema Siang' : 'Ubah ke Tema Malam'}
        title={isDark ? 'Aktifkan Tema Siang' : 'Aktifkan Tema Malam'}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-stone-300 bg-stone-100 text-stone-800 hover:bg-stone-200 dark:border-[#332424] dark:bg-[#1B1414] dark:text-stone-200 dark:hover:bg-[#261C1C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {isDark ? (
          <>
            <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Siang</span>
          </>
        ) : (
          <>
            <Moon className="w-3.5 h-3.5 text-red-700 shrink-0" />
            <span>Malam</span>
          </>
        )}
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Pilih tema tampilan"
      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border border-stone-300 bg-stone-100 dark:border-[#332424] dark:bg-[#141010] shrink-0"
    >
      <button
        type="button"
        onClick={() => setTheme('light')}
        aria-pressed={!isDark}
        title="Tema Siang"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          !isDark
            ? 'bg-white text-red-700 shadow-xs border border-stone-200'
            : 'text-stone-400 hover:text-stone-100 border border-transparent'
        }`}
      >
        <Sun className={`w-3.5 h-3.5 shrink-0 ${!isDark ? 'text-amber-600' : ''}`} />
        <span className="hidden sm:inline">Siang</span>
      </button>

      <button
        type="button"
        onClick={() => setTheme('dark')}
        aria-pressed={isDark}
        title="Tema Malam"
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isDark
            ? 'bg-red-700 text-white border border-red-600'
            : 'text-stone-600 hover:text-stone-900 border border-transparent'
        }`}
      >
        <Moon className={`w-3.5 h-3.5 shrink-0 ${isDark ? 'text-amber-300' : ''}`} />
        <span className="hidden sm:inline">Malam</span>
      </button>
    </div>
  );
}
