import React from 'react';
import { ShoppingBag } from 'lucide-react';

/**
 * Unified SHIV NOVELTY NX Brand Logo
 * Renders the crisp shopping-bag emblem + SHIV NOVELTY NX wordmark.
 */
export default function BrandLogo({
  variant = 'dark', // 'dark' (for light bg) | 'light' (for dark bg)
  size = 'md',      // 'sm' | 'md' | 'lg'
  subtitle = null,
}) {
  const isLight = variant === 'light';
  const primary = isLight ? '#FFFFFF' : '#0F2142';
  const badgeBg = isLight ? '#FFFFFF' : '#0F2142';
  const badgeFg = isLight ? '#0F2142' : '#FFFFFF';
  const subColor = isLight ? '#D4B8FF' : '#5B21B6';

  const dims = {
    sm: { box: 32, icon: 18, s: 8, title: 15, sub: 8, gap: 8 },
    md: { box: 38, icon: 22, s: 9.5, title: 18, sub: 8.5, gap: 10 },
    lg: { box: 48, icon: 28, s: 11.5, title: 22, sub: 9.5, gap: 12 },
  }[size] || { box: 38, icon: 22, s: 9.5, title: 18, sub: 8.5, gap: 10 };

  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: dims.gap, userSelect: 'none' }}>
      <div
        style={{
          width: dims.box,
          height: dims.box,
          borderRadius: 10,
          background: badgeBg,
          color: badgeFg,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          position: 'relative',
          flexShrink: 0,
          boxShadow: '0 2px 8px rgba(15,33,66,0.18)',
        }}
      >
        <ShoppingBag size={dims.icon} strokeWidth={2.2} />
        <span
          style={{
            position: 'absolute',
            top: '57%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            fontFamily: "'Inter', sans-serif",
            fontWeight: 900,
            fontSize: dims.s,
            lineHeight: 1,
          }}
        >
          S
        </span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.05 }}>
        <span
          style={{
            fontFamily: "'Inter', sans-serif",
            fontWeight: 900,
            fontSize: dims.title,
            letterSpacing: '-0.02em',
            color: primary,
            whiteSpace: 'nowrap',
          }}
        >
          SHIV NOVELTY NX
        </span>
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
      </div>
    </div>
  );
}
