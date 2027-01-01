import React from 'react';

/**
 * Unified Official SHIV NOVELTY NX Brand Logo
 * Renders the official serif NX / script Shiv / NOVELTY lockup.
 */
export default function BrandLogo({
  variant = 'dark', // 'dark' (for light bg) | 'light' (for dark bg)
  size = 'md',      // 'sm' | 'md' | 'lg'
  subtitle = null,
  showTagline = false,
}) {
  const isLight = variant === 'light';
  const src = isLight ? '/logo-light.png' : '/logo-dark.png';
  const subColor = isLight ? '#E5DEC9' : '#6E6A63';

  const dims = {
    sm: { imgH: 40, sub: 8 },
    md: { imgH: 50, sub: 8.5 },
    lg: { imgH: 64, sub: 9.5 },
  }[size] || { imgH: 50, sub: 8.5 };

  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', lineHeight: 1.05, userSelect: 'none' }}>
      <img
        src={src}
        alt="Shiv Novelty NX"
        style={{
          height: dims.imgH,
          width: 'auto',
          maxWidth: size === 'sm' ? 140 : size === 'lg' ? 210 : 170,
          objectFit: 'contain',
          display: 'block',
        }}
      />
      {(showTagline || subtitle) && (
        <span
          style={{
            fontFamily: "'Inter', sans-serif",
            fontWeight: 600,
            fontSize: dims.sub,
            color: subColor,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            marginTop: 2,
          }}
        >
          {subtitle || 'Shop Smart. Live Better.'}
        </span>
      )}
    </div>
  );
}
