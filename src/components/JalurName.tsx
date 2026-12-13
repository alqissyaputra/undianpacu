import React from 'react';
import { useTheme } from '../context/ThemeContext';
import {
  clampJalurFontScale,
  formatJalurDisplayName,
  resolveJalurFontCss,
} from '../lib/themeUtils';

interface JalurNameProps {
  name: string;
  className?: string;
}

export function JalurName({ name, className = '' }: JalurNameProps) {
  const { jalurFontFamily, jalurFontScale, jalurUseAlphabetOnly, jalurTextTransform } = useTheme();
  const formatted = formatJalurDisplayName(name, jalurUseAlphabetOnly, jalurTextTransform);
  const scaleFactor = clampJalurFontScale(jalurFontScale) / 100;
  return (
    <span
      className={`font-jalur ${className}`.trim()}
      style={{
        fontFamily: resolveJalurFontCss(jalurFontFamily),
        fontSize: scaleFactor === 1 ? undefined : `${scaleFactor}em`,
        lineHeight: 1.25,
      }}
    >
      {formatted}
    </span>
  );
}
