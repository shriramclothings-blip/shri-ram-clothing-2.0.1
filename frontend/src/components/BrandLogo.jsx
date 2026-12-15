import React from 'react';

/**
 * Unified Shri Ram Clothings Brand Logo
 * Renders the official Shri Ram Clothings transparent emblem + calligraphy logo.
 */
export default function BrandLogo({
  variant = 'dark', // 'dark' (for light bg) | 'light' (for dark bg)
  size = 'md',      // 'sm' | 'md' | 'lg'
  subtitle = null,
}) {
  const isLight = variant === 'light';
  const accentColor = isLight ? '#C9A96E' : '#8C6D46';

  const dims = {
    sm: { height: 34, subSize: 8.5, gap: 3 },
    md: { height: 42, subSize: 9.5, gap: 4 },
    lg: { height: 56, subSize: 10.5, gap: 5 },
  }[size] || { height: 42, subSize: 9.5, gap: 4 };

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: dims.gap, userSelect: 'none' }}>
      <img
        src={isLight ? '/logo-light.png' : '/logo-dark.png'}
        alt="Shri Ram Clothings"
        style={{
          height: dims.height,
          width: 'auto',
          maxWidth: dims.height * 3.1,
          objectFit: 'contain',
          display: 'block',
          flexShrink: 0,
        }}
      />
      {subtitle && (
        <span
          style={{
            fontFamily: "'Inter', sans-serif",
            fontWeight: 600,
            fontSize: dims.subSize,
            color: accentColor,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            lineHeight: 1.1,
          }}
        >
          {subtitle}
        </span>
      )}
    </div>
  );
}
