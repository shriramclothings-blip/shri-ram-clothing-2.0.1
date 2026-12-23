import React, { useRef } from 'react';

const fmtDate = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

/**
 * Deterministic visual Code-128 style bar strip SVG for designer live preview
 * (Backend bwip-js renders true scannable Code-128 on all PDF/PNG outputs)
 */
function VisualBarcodeSvg({ value = 'SRCL-00001' }) {
  const str = String(value || 'SRCL-00001');
  const bars = [];
  let x = 2;
  for (let i = 0; i < Math.max(str.length, 10) * 3; i++) {
    const code = str.charCodeAt(i % str.length) + i * 17;
    const w = (code % 3) + 1;
    const gap = ((code >> 2) % 2) + 1.2;
    bars.push({ x, w });
    x += w + gap;
  }
  const viewW = Math.max(x + 2, 120);
  return (
    <svg viewBox={`0 0 ${viewW} 32`} preserveAspectRatio="none" className="w-full h-full">
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={1} width={b.w} height={30} fill="#0F172A" />
      ))}
    </svg>
  );
}

function VisualQrSvg({ seed = 'SRCL' }) {
  const cells = [];
  for (let r = 0; r < 11; r++) {
    for (let c = 0; c < 11; c++) {
      const inFinderTL = r < 3 && c < 3;
      const inFinderTR = r < 3 && c > 7;
      const inFinderBL = r > 7 && c < 3;
      const hash = (seed.charCodeAt((r * 11 + c) % seed.length) + r * 31 + c * 17) % 3 === 0;
      if (inFinderTL || inFinderTR || inFinderBL || hash) {
        cells.push(<rect key={`${r}-${c}`} x={c * 4 + 2} y={r * 4 + 2} width={3.6} height={3.6} fill="#0F172A" />);
      }
    }
  }
  return (
    <svg viewBox="0 0 48 48" className="w-full h-full bg-white rounded">
      {cells}
    </svg>
  );
}

/**
 * Interactive dual-side CR80 ID card preview + optional drag-and-drop canvas positioning
 * Portrait CR80: 53.98 x 85.60 mm | Landscape CR80: 85.60 x 53.98 mm
 */
export default function Cr80CardRenderer({
  side = 'front',
  orientation = 'portrait',
  design = {},
  card = {},
  employee = {},
  logoUrl = '/logo-dark.png',
  signatureUrl = null,
  frontBackgroundUrl = null,
  backBackgroundUrl = null,
  scale = 1,
  editable = false,
  selectedElement = null,
  onSelectElement = null,
  onMoveElement = null,
}) {
  const containerRef = useRef(null);
  const isLandscape = orientation === 'landscape';

  const baseW = isLandscape ? 428 : 270;
  const baseH = isLandscape ? 270 : 428;

  const theme = design.theme || {};
  const primary = theme.primary || '#112239';
  const cream = theme.cream || '#E6D5BE';
  const gold = theme.gold || '#C9A96E';
  const surface = theme.surface || '#FCFBF8';
  const textDark = theme.textDark || '#111827';
  const textMuted = theme.textMuted || '#475569';
  const typo = design.typography || {};
  const frontCfg = design.front || {};
  const backCfg = design.back || {};

  const fullName = employee.full_name || employee.name || card.full_name || 'Mayur Patel';
  const designation = employee.designation || card.designation || card.category_name || 'Software Developer';
  const department = employee.department || card.department || 'IT & Software';
  const branch = employee.branch_name || card.branch_name || employee.store_name || 'Main Branch';
  const empCode = employee.employee_code || card.employee_code || 'EMP-00001';
  const cardNo = card.card_number || 'SRCL-00001';
  const photo = employee.photo_url || employee.id_photo_url || employee.avatar_url || card.photo_url;
  const issueDate = card.issue_date || new Date().toISOString().slice(0, 10);
  const expiryDate = card.expiry_date || null;

  const frontEls = frontCfg.elements || {
    logo: { x: 7, y: 5, w: 22, h: 11, visible: true },
    brandHeader: { x: 31, y: 5.5, w: 63, h: 11, visible: true },
    photo: { x: 29, y: 19, w: 42, h: 27, visible: true },
    fullName: { x: 6, y: 48, w: 88, h: 6, visible: true },
    designation: { x: 6, y: 54, w: 88, h: 4.5, visible: true },
    detailsBlock: { x: 7, y: 61, w: 55, h: 20, visible: true },
    datesBlock: { x: 7, y: 82, w: 52, h: 8, visible: true },
    qrCode: { x: 66, y: 60, w: 27, h: 18, visible: true },
    signature: { x: 64, y: 80, w: 30, h: 10, visible: true },
  };

  const backEls = backCfg.elements || {
    headerTitle: { x: 8, y: 5, w: 75, h: 8, visible: true },
    aboutBadge: { x: 8, y: 29, w: 36, h: 5.5, visible: true },
    aboutHeadline: { x: 8, y: 36.5, w: 84, h: 5, visible: true },
    policyBullets: { x: 8, y: 44, w: 84, h: 20, visible: true },
    barcode: { x: 10, y: 68, w: 80, h: 15, visible: true },
    footerSlogan: { x: 15, y: 89, w: 70, h: 6, visible: true },
  };

  const startDrag = (elKey, currentEl, e) => {
    if (!editable || !onMoveElement || !containerRef.current) return;
    e.stopPropagation();
    e.preventDefault();
    onSelectElement?.(elKey);

    const rect = containerRef.current.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = currentEl.x ?? 10;
    const origY = currentEl.y ?? 10;

    const onMove = (mv) => {
      const dxPct = ((mv.clientX - startX) / rect.width) * 100;
      const dyPct = ((mv.clientY - startY) / rect.height) * 100;
      const nx = Math.max(0, Math.min(92, Number((origX + dxPct).toFixed(1))));
      const ny = Math.max(0, Math.min(92, Number((origY + dyPct).toFixed(1))));
      onMoveElement(side, elKey, { ...currentEl, x: nx, y: ny });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const wrapEl = (elKey, elCfg, children, extraStyle = {}) => {
    if (elCfg?.visible === false) return null;
    const isSelected = editable && selectedElement === elKey;
    return (
      <div
        key={elKey}
        onPointerDown={(e) => startDrag(elKey, elCfg, e)}
        style={{
          position: 'absolute',
          left: `${elCfg?.x ?? 0}%`,
          top: `${elCfg?.y ?? 0}%`,
          width: `${elCfg?.w ?? 40}%`,
          height: elCfg?.h ? `${elCfg.h}%` : 'auto',
          cursor: editable ? 'grab' : 'default',
          outline: isSelected ? '2px dashed #C9A96E' : editable ? '1px dashed rgba(148,163,184,0.35)' : 'none',
          borderRadius: 4,
          userSelect: 'none',
          ...extraStyle,
        }}
        title={editable ? `Drag to move ${elKey}` : undefined}
      >
        {children}
      </div>
    );
  };

  const bullets = Array.isArray(backCfg.policyBullets) && backCfg.policyBullets.length
    ? backCfg.policyBullets
    : [
        'This card is valid only for Shri Ram Clothings.',
        'Misuse of this card is punishable under company policy.',
        'Please return this card if found.',
      ];

  return (
    <div
      ref={containerRef}
      style={{
        width: baseW * scale,
        height: baseH * scale,
        position: 'relative',
        borderRadius: 14 * scale,
        overflow: 'hidden',
        background: surface,
        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.16), 0 0 0 1px rgba(148, 163, 184, 0.3)',
        fontFamily: typo.fontFamily || 'Inter, system-ui, sans-serif',
      }}
    >
      {/* Decorative Side Artworks */}
      {side === 'front' ? (
        <svg viewBox={`0 0 ${baseW} ${baseH}`} className="absolute inset-0 w-full h-full pointer-events-none">
          {!isLandscape ? (
            <>
              <path d={`M${baseW * 0.45},0 C${baseW * 0.72},${baseH * 0.095} ${baseW * 0.92},${baseH * 0.17} ${baseW},${baseH * 0.25} L${baseW},0 Z`} fill={cream} opacity="0.45" />
              <path d={`M${baseW * 0.70},0 C${baseW * 0.85},${baseH * 0.04} ${baseW * 0.94},${baseH * 0.09} ${baseW},${baseH * 0.13} L${baseW},0 Z`} fill={primary} />
              <path d={`M0,${baseH * 0.915} C${baseW * 0.30},${baseH * 0.945} ${baseW * 0.72},${baseH * 0.945} ${baseW},${baseH * 0.905} L${baseW},${baseH} L0,${baseH} Z`} fill={primary} />
              <path d={`M0,${baseH * 0.915} C${baseW * 0.30},${baseH * 0.945} ${baseW * 0.72},${baseH * 0.945} ${baseW},${baseH * 0.905}`} fill="none" stroke={gold} strokeWidth="2.2" />
            </>
          ) : (
            <>
              <rect x="0" y="0" width={baseW} height={baseH * 0.22} fill={primary} />
              <rect x="0" y={baseH * 0.22} width={baseW} height="2.2" fill={gold} />
              <rect x={baseW * 0.70} y={baseH * 0.23} width={baseW * 0.30} height={baseH * 0.66} fill={cream} opacity="0.22" />
              <rect x="0" y={baseH * 0.89} width={baseW} height={baseH * 0.11} fill={primary} />
            </>
          )}
        </svg>
      ) : (
        <svg viewBox={`0 0 ${baseW} ${baseH}`} className="absolute inset-0 w-full h-full pointer-events-none">
          {!isLandscape ? (
            <>
              <path d={`M0,0 L${baseW},0 L${baseW},${baseH * 0.145} C${baseW * 0.68},${baseH * 0.22} ${baseW * 0.32},${baseH * 0.22} 0,${baseH * 0.185} Z`} fill={primary} />
              <path d={`M0,${baseH * 0.185} C${baseW * 0.32},${baseH * 0.22} ${baseW * 0.68},${baseH * 0.22} ${baseW},${baseH * 0.145}`} fill="none" stroke={gold} strokeWidth="2.2" />
              <path d={`M0,${baseH * 0.835} C${baseW * 0.35},${baseH * 0.875} ${baseW * 0.68},${baseH * 0.915} ${baseW},${baseH * 0.875} L${baseW},${baseH} L0,${baseH} Z`} fill={primary} />
            </>
          ) : (
            <>
              <rect x="0" y="0" width={baseW} height={baseH * 0.19} fill={primary} />
              <rect x="0" y={baseH * 0.19} width={baseW} height="2" fill={gold} />
              <rect x="0" y={baseH * 0.85} width={baseW} height={baseH * 0.15} fill={primary} />
            </>
          )}
        </svg>
      )}

      {/* Optional uploaded subtle background texture */}
      {side === 'front' && frontBackgroundUrl && (
        <img src={frontBackgroundUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none" />
      )}
      {side === 'back' && backBackgroundUrl && (
        <img src={backBackgroundUrl} alt="" className="absolute inset-0 w-full h-full object-cover opacity-15 pointer-events-none" />
      )}

      {/* FRONT ELEMENTS */}
      {side === 'front' && (
        <>
          {wrapEl('logo', frontEls.logo, (
            <div className="w-full h-full flex items-center justify-center">
              {logoUrl ? (
                <img src={logoUrl} alt="Logo" className="max-w-full max-h-full object-contain" />
              ) : (
                <span style={{ color: primary, fontWeight: 900, fontSize: 18 * scale }}>SR</span>
              )}
            </div>
          ))}

          {wrapEl('brandHeader', frontEls.brandHeader, (
            <div className="flex flex-col justify-center h-full">
              <div style={{ color: isLandscape ? '#fff' : primary, fontWeight: 800, fontSize: 12.5 * scale, lineHeight: 1.1 }}>
                {frontCfg.brandTitle || 'Shri Ram Clothings'}
              </div>
              <div style={{ color: isLandscape ? cream : textMuted, fontSize: 7.2 * scale, marginTop: 2 }}>
                {frontCfg.tagline || 'Fashion • Style • Trust'}
              </div>
            </div>
          ))}

          {wrapEl('photo', frontEls.photo, (
            <div
              className="w-full h-full overflow-hidden flex items-center justify-center bg-slate-100"
              style={{ borderRadius: 10 * scale, border: `2px solid ${primary}` }}
            >
              {photo ? (
                <img src={photo} alt={fullName} className="w-full h-full object-cover" />
              ) : (
                <span style={{ fontSize: 22 * scale, fontWeight: 800, color: '#94A3B8' }}>
                  {String(fullName || 'SR').slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
          ))}

          {wrapEl('fullName', frontEls.fullName, (
            <div
              style={{
                textAlign: isLandscape ? 'left' : 'center',
                fontWeight: 800,
                fontSize: (Number(typo.nameSize) || 13) * scale,
                color: textDark,
                lineHeight: 1.15,
              }}
            >
              {fullName}
            </div>
          ))}

          {wrapEl('designation', frontEls.designation, (
            <div
              style={{
                textAlign: isLandscape ? 'left' : 'center',
                fontSize: (Number(typo.designationSize) || 8.5) * scale,
                color: isLandscape ? primary : textMuted,
                fontWeight: 600,
              }}
            >
              {designation}
            </div>
          ))}

          {wrapEl('detailsBlock', frontEls.detailsBlock, (
            <div style={{ fontSize: (Number(typo.metaSize) || 7.2) * scale, color: textDark, lineHeight: 1.45 }}>
              <div><span style={{ color: textMuted }}>Dept:</span> <strong>{department}</strong></div>
              <div><span style={{ color: textMuted }}>Branch:</span> <strong>{branch}</strong></div>
              <div><span style={{ color: textMuted }}>Emp ID:</span> <strong>{empCode}</strong></div>
              <div><span style={{ color: textMuted }}>Card No:</span> <strong>{cardNo}</strong></div>
            </div>
          ))}

          {wrapEl('datesBlock', frontEls.datesBlock, (
            <div style={{ fontSize: 6.7 * scale, color: textDark, lineHeight: 1.35 }}>
              <div><span style={{ color: textMuted }}>Issue:</span> <strong>{fmtDate(issueDate)}</strong></div>
              <div><span style={{ color: textMuted }}>Expiry:</span> <strong>{expiryDate ? fmtDate(expiryDate) : 'No Expiry'}</strong></div>
            </div>
          ))}

          {frontCfg.showQr !== false && wrapEl('qrCode', frontEls.qrCode, (
            <div className="w-full h-full p-0.5 bg-white rounded shadow-sm flex items-center justify-center">
              <VisualQrSvg seed={card.qr_token || cardNo} />
            </div>
          ))}

          {frontCfg.showSignature !== false && wrapEl('signature', frontEls.signature, (
            <div className="w-full h-full flex flex-col items-center justify-end">
              {signatureUrl ? (
                <img src={signatureUrl} alt="Signatory" className="max-h-7 object-contain" />
              ) : (
                <span style={{ fontFamily: 'Georgia, serif', fontStyle: 'italic', fontSize: 10 * scale, color: primary }}>
                  Authorized
                </span>
              )}
              <span style={{ fontSize: 6.2 * scale, color: textMuted }}>
                {frontCfg.signatureLabel || 'Authorized Signatory'}
              </span>
            </div>
          ))}

          <div
            style={{
              position: 'absolute',
              bottom: 5 * scale,
              left: 0,
              right: 0,
              textAlign: 'center',
              color: '#F8FAFC',
              fontSize: 7.4 * scale,
              pointerEvents: 'none',
            }}
          >
            {frontCfg.websiteFooter || 'www.shriramclothings.in'}
          </div>
        </>
      )}

      {/* BACK ELEMENTS */}
      {side === 'back' && (
        <>
          {wrapEl('headerTitle', backEls.headerTitle, (
            <div style={{ color: '#FFFFFF', fontWeight: 800, fontSize: 10.5 * scale, letterSpacing: 1.5 }}>
              {backCfg.headerTitle || 'EMPLOYEE ID CARD'}
            </div>
          ))}

          {backCfg.showWatermarkLogo !== false && logoUrl && (
            <img
              src={logoUrl}
              alt=""
              style={{ position: 'absolute', right: '8%', top: '19%', width: '24%', opacity: 0.12, pointerEvents: 'none' }}
            />
          )}

          {wrapEl('aboutBadge', backEls.aboutBadge, (
            <div
              style={{
                background: cream,
                color: textDark,
                borderRadius: 99,
                padding: '2px 8px',
                fontSize: 8 * scale,
                fontWeight: 700,
                textAlign: 'center',
              }}
            >
              {backCfg.aboutBadge || 'About Me'}
            </div>
          ))}

          {wrapEl('aboutHeadline', backEls.aboutHeadline, (
            <div style={{ fontSize: 8.2 * scale, fontWeight: 700, color: textDark }}>
              {backCfg.aboutHeadline || 'Building a better tomorrow together.'}
            </div>
          ))}

          {wrapEl('policyBullets', backEls.policyBullets, (
            <div className="space-y-1.5" style={{ fontSize: 7.2 * scale, color: textMuted }}>
              {bullets.slice(0, 3).map((b, idx) => (
                <div key={idx} className="flex items-start gap-1.5">
                  <span style={{ width: 6 * scale, height: 6 * scale, borderRadius: 99, background: primary, marginTop: 3, flexShrink: 0 }} />
                  <span>{b}</span>
                </div>
              ))}
            </div>
          ))}

          {backCfg.showBarcode !== false && wrapEl('barcode', backEls.barcode, (
            <div className="w-full h-full flex flex-col items-center justify-center bg-white/80 rounded px-1">
              <div className="w-full h-9">
                <VisualBarcodeSvg value={card.barcode_value || cardNo} />
              </div>
              <div style={{ fontSize: 8.5 * scale, fontWeight: 700, color: textDark, letterSpacing: 1.4, marginTop: 2 }}>
                {card.barcode_value || cardNo}
              </div>
            </div>
          ))}

          {wrapEl('footerSlogan', backEls.footerSlogan, (
            <div style={{ textAlign: 'center', fontFamily: 'Georgia, serif', fontStyle: 'italic', color: '#F8FAFC', fontSize: 11 * scale }}>
              {backCfg.footerSlogan || 'Together We Grow'}
            </div>
          ))}
        </>
      )}
    </div>
  );
}
