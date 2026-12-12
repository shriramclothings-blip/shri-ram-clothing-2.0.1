import React from 'react';

/**
 * Unified Shri Ram Clothings Brand Logo
 * Matches the reference SR interlocking serif monogram + stacked "Shri Ram / Clothings" wordmark.
 */
export default function BrandLogo({
  variant = 'dark', // 'dark' (on light bg) | 'light' (on dark bg)
  size = 'md',      // 'sm' | 'md' | 'lg'
  showWordmark = true,
  subtitle = null,
}) {
  const isLight = variant === 'light';
  const primaryColor = isLight ? '#FAF9F6' : '#1A1A18';
  const accentColor = isLight ? '#C9A96E' : '#8C6D46';
  const subColor = isLight ? 'rgba(250,249,246,0.68)' : '#6B665E';

  const dims = {
    sm: { iconW: 34, iconH: 26, titleSize: 13, subSize: 9, gap: 8 },
    md: { iconW: 44, iconH: 34, titleSize: 17, subSize: 10, gap: 10 },
    lg: { iconW: 54, iconH: 42, titleSize: 21, subSize: 11, gap: 12 },
  }[size] || { iconW: 44, iconH: 34, titleSize: 17, subSize: 10, gap: 10 };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: dims.gap, userSelect: 'none' }}>
      {/* Interlocking SR Serif Monogram */}
      <svg
        width={dims.iconW}
        height={dims.iconH}
        viewBox="0 0 64 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0, display: 'block' }}
      >
        {/* Outer double-line S */}
        <path
          d="M27.5 11.5C27.5 7.9 24.3 6 19.8 6C14.7 6 11.2 8.7 11.2 12.8C11.2 17.5 16.5 19.1 21.8 20.9C27.2 22.8 31.5 25.1 31.5 31.2C31.5 37.3 26.2 41.5 19.2 41.5C13.1 41.5 8.8 38.6 8 34.4"
          stroke={primaryColor}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <path
          d="M24.2 13.8C24.2 11.2 22.1 9.6 19.2 9.6C16.1 9.6 14.3 11.1 14.3 13.1C14.3 15.8 18.2 17.1 22.5 18.7C26.9 20.4 28.4 22.8 28.4 29.8"
          stroke={accentColor}
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        {/* Interlocking R */}
        <path
          d="M32 7.5V41"
          stroke={primaryColor}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M32 8.2H43.5C49.2 8.2 53 11.5 53 16.5C53 21.3 49.2 24.6 43.5 24.6H32"
          stroke={primaryColor}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M41.5 24.6L53.8 41"
          stroke={primaryColor}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        <path
          d="M35.5 11.4H43C46.8 11.4 49.4 13.5 49.4 16.5C49.4 19.5 46.8 21.6 43 21.6H35.5"
          stroke={accentColor}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>

      {showWordmark && (
        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.02 }}>
          <span
            style={{
              fontFamily: "'Playfair Display', 'Cormorant Garamond', Georgia, serif",
              fontWeight: 700,
              fontSize: dims.titleSize,
              color: primaryColor,
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
            }}
          >
            Shri Ram
          </span>
          <span
            style={{
              fontFamily: "'Playfair Display', 'Cormorant Garamond', Georgia, serif",
              fontWeight: 700,
              fontSize: dims.titleSize,
              color: primaryColor,
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
            }}
          >
            Clothings
          </span>
          {subtitle && (
            <span
              style={{
                fontFamily: "'Inter', sans-serif",
                fontWeight: 600,
                fontSize: dims.subSize,
                color: accentColor,
                letterSpacing: '0.16em',
                textTransform: 'uppercase',
                marginTop: 3,
                whiteSpace: 'nowrap',
              }}
            >
              {subtitle}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
