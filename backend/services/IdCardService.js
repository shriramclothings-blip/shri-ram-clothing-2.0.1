'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const bwipjs = require('bwip-js');
const sharp = require('sharp');
const { pool } = require('../config/db');
const { getPublicSiteUrl, isLocalUrl } = require('../utils/publicUrls');
const { getActiveBrand } = require('./tenantBrandContext');

function getCardBrand(card = null) {
  const active = getActiveBrand();
  const isNonPrimary = Boolean(
    (active && !active.isPrimary) ||
    (card && Number(card.business_id) > 1) ||
    (card && String(card.card_number || '').toUpperCase().startsWith('SNX-'))
  );
  if (isNonPrimary) {
    return {
      isNonPrimary: true,
      name: (active && !active.isPrimary ? active.shortName : 'Shiv Novelty NX'),
      tagline: (active && !active.isPrimary ? active.tagline : 'Shop Smart. Live Better.'),
      website: (active && !active.isPrimary ? active.siteHost : 'www.shivnoveltynx.com'),
      initials: 'SN',
      defaultCardNo: 'SNX-00001',
      logoSrc: (active && !active.isPrimary && active.logoUrl) ? active.logoUrl : '/snnx-logo.png',
      primary: '#111111',
      cream: '#EFE9DD',
      gold: '#2C2A27',
      surface: '#FBF8F1',
      textDark: '#111111',
      textMuted: '#6E6A63',
    };
  }
  return {
    isNonPrimary: false,
    name: 'Shri Ram Clothings',
    tagline: 'Fashion • Style • Trust',
    website: 'www.shriramclothings.in',
    initials: 'SR',
    defaultCardNo: 'SRCL-00001',
    logoSrc: '/logo-dark.png',
    primary: '#112239',
    cream: '#E6D5BE',
    gold: '#C9A96E',
    surface: '#FCFBF8',
    textDark: '#111827',
    textMuted: '#475569',
  };
}

const MM_TO_PT = 2.8346456693;
const CR80_SHORT_MM = 53.98;
const CR80_LONG_MM = 85.60;

const FRONTEND_BASE_URL = getPublicSiteUrl();

function generateSecureQrToken() {
  return crypto.randomBytes(24).toString('base64url'); // 32 chars URL-safe high entropy
}

function buildVerifyUrl(qrToken) {
  return `${getPublicSiteUrl()}/verify/${encodeURIComponent(qrToken)}`;
}

function normalizeVerifyUrl(rawUrl, qrToken) {
  if (qrToken) return buildVerifyUrl(qrToken);
  const raw = String(rawUrl || '').trim();
  const base = getPublicSiteUrl();
  if (!raw) return `${base}/verify/invalid`;
  if (isLocalUrl(raw) || raw.includes(',')) {
    return raw.replace(/^https?:\/\/[^/]+/i, base);
  }
  return raw;
}

function generateVerificationRef() {
  const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const r = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `VRF-${d}-${r}`;
}

function normalizePhoneDigits(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function extractLookupCandidates(rawInput) {
  const raw = String(rawInput || '').trim();
  if (!raw) return [];
  const candidates = new Set([raw]);

  // Handle JSON QR payloads if ever scanned
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const obj = JSON.parse(raw);
      if (obj.token) candidates.add(String(obj.token).trim());
      if (obj.qr_token) candidates.add(String(obj.qr_token).trim());
      if (obj.card_number) candidates.add(String(obj.card_number).trim());
      if (obj.barcode_value) candidates.add(String(obj.barcode_value).trim());
      if (obj.url) candidates.add(String(obj.url).trim());
    } catch (_) {}
  }

  // Extract token or path segment from https://.../verify/<TOKEN>
  for (const val of [...candidates]) {
    const matchVerify = val.match(/\/verify\/([A-Za-z0-9_-]{8,128})/i);
    if (matchVerify && matchVerify[1]) candidates.add(matchVerify[1].trim());
    try {
      if (/^https?:\/\//i.test(val)) {
        const u = new URL(val);
        const seg = u.pathname.split('/').filter(Boolean).pop();
        if (seg) candidates.add(decodeURIComponent(seg).trim());
        const qToken = u.searchParams.get('token') || u.searchParams.get('code') || u.searchParams.get('card');
        if (qToken) candidates.add(qToken.trim());
      }
    } catch (_) {}
  }

  return [...candidates].filter(Boolean);
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function formatDisplayDate(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function getEffectiveDimensions(template) {
  const orientation = template?.orientation === 'landscape' ? 'landscape' : 'portrait';
  const widthMm = Number(template?.width_mm) || (orientation === 'landscape' ? CR80_LONG_MM : CR80_SHORT_MM);
  const heightMm = Number(template?.height_mm) || (orientation === 'landscape' ? CR80_SHORT_MM : CR80_LONG_MM);
  return { orientation, widthMm, heightMm };
}

/**
 * Load an image URL/path into a clean PNG buffer so PDFKit & Sharp never fail on
 * webp, remote URLs, or missing local files saved in DB blob fallback.
 */
async function resolveImageAsPngBuffer(srcUrl, maxWidth = 500) {
  if (!srcUrl || typeof srcUrl !== 'string') return null;
  const trimmed = srcUrl.trim();
  if (!trimmed) return null;

  try {
    let rawBuf = null;

    if (trimmed.startsWith('data:image/')) {
      const b64 = trimmed.split(',')[1];
      if (b64) rawBuf = Buffer.from(b64, 'base64');
    } else if (/^https?:\/\//i.test(trimmed)) {
      const resp = await axios.get(trimmed, { responseType: 'arraybuffer', timeout: 8000 });
      rawBuf = Buffer.from(resp.data);
    } else {
      // Local relative path (/logo-dark.png, /uploads/...)
      const cleanRel = trimmed.replace(/^\/+/, '');
      const candidates = [
        path.join(__dirname, '..', 'public', cleanRel),
        path.join(__dirname, '..', cleanRel),
        path.join(__dirname, '..', '..', 'frontend', 'public', cleanRel),
      ];
      for (const p of candidates) {
        if (fs.existsSync(p)) {
          rawBuf = fs.readFileSync(p);
          break;
        }
      }
      // DB blob fallback for /uploads/<filename>
      if (!rawBuf && cleanRel.startsWith('uploads/')) {
        const fname = path.basename(cleanRel);
        const blobRes = await pool.query(
          'SELECT data FROM src_social_media_blobs WHERE filename = $1 LIMIT 1',
          [fname]
        );
        if (blobRes.rows.length && blobRes.rows[0].data) {
          rawBuf = blobRes.rows[0].data;
        }
      }
    }

    if (!rawBuf || !rawBuf.length) return null;
    return await sharp(rawBuf)
      .rotate()
      .resize({ width: maxWidth, withoutEnlargement: true })
      .png()
      .toBuffer();
  } catch (_) {
    return null;
  }
}

async function buildQrPngBuffer(qrUrl, size = 280) {
  const safeUrl = normalizeVerifyUrl(qrUrl);
  return QRCode.toBuffer(safeUrl, {
    type: 'png',
    width: size,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });
}

async function buildBarcodePngBuffer(barcodeValue) {
  const cb = getCardBrand();
  return bwipjs.toBuffer({
    bcid: 'code128',
    text: String(barcodeValue || cb.defaultCardNo),
    scale: 3,
    height: 11,
    includetext: false,
    backgroundcolor: 'FFFFFF',
    barcolor: '0F172A',
  });
}

/**
 * Evaluate dynamic verification state + GREEN / ORANGE / RED badge for a card row
 */
function evaluateCardState(card) {
  const cb = getCardBrand(card);
  if (!card) {
    return {
      valid: false,
      result: 'not_found',
      indicatorColor: 'RED',
      label: 'NOT FOUND / INVALID',
      message: `No matching ${cb.name} ID card was found for this code.`,
    };
  }

  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const expStr = card.expiry_date ? new Date(card.expiry_date).toISOString().slice(0, 10) : null;
  const rawStatus = String(card.status || '').toLowerCase();

  if (rawStatus === 'replaced') {
    return {
      valid: false,
      result: 'replaced',
      indicatorColor: 'RED',
      label: 'INVALID / REPLACED',
      message: 'This ID card has been replaced by a newer card and is no longer valid.',
    };
  }

  if (rawStatus === 'revoked') {
    return {
      valid: false,
      result: 'revoked',
      indicatorColor: 'RED',
      label: 'REVOKED',
      message: card.status_reason || 'This ID card has been revoked by administration.',
    };
  }

  if (card.employee_is_banned || String(card.employment_status || '').toLowerCase() === 'terminated') {
    return {
      valid: false,
      result: 'revoked',
      indicatorColor: 'RED',
      label: 'TERMINATED / INVALID',
      message: 'Employee access has been deactivated; this ID card is no longer valid.',
    };
  }

  if (rawStatus === 'suspended' || String(card.employment_status || '').toLowerCase() === 'suspended') {
    return {
      valid: false,
      result: 'suspended',
      indicatorColor: 'ORANGE',
      label: 'SUSPENDED',
      message: card.status_reason || 'This ID card is currently suspended.',
    };
  }

  if (rawStatus === 'expired' || (expStr && expStr < todayStr)) {
    return {
      valid: false,
      result: 'expired',
      indicatorColor: 'ORANGE',
      label: 'EXPIRED',
      message: `This ID card expired on ${formatDisplayDate(card.expiry_date)}.`,
    };
  }

  if (rawStatus === 'draft' || rawStatus === 'pending_approval') {
    return {
      valid: false,
      result: rawStatus,
      indicatorColor: 'ORANGE',
      label: rawStatus === 'pending_approval' ? 'PENDING APPROVAL' : 'DRAFT (UNISSUED)',
      message: 'This ID card has not yet been activated by an administrator.',
    };
  }

  if (rawStatus === 'active') {
    return {
      valid: true,
      result: 'active',
      indicatorColor: 'GREEN',
      label: 'VERIFIED • ACTIVE',
      message: `Genuine, active ${cb.name} identification card.`,
    };
  }

  return {
    valid: false,
    result: 'invalid',
    indicatorColor: 'RED',
    label: 'INVALID',
    message: 'Invalid card status.',
  };
}

/**
 * Draw one CR80 face onto an open PDFDocument at its current page
 */
function drawPortraitFrontPdf(doc, W, H, data, assets) {
  const cb = getCardBrand(data);
  const theme = data.design?.theme || {};
  const primary = (cb.isNonPrimary && (!theme.primary || theme.primary === '#112239')) ? cb.primary : (theme.primary || cb.primary);
  const cream = (cb.isNonPrimary && (!theme.cream || theme.cream === '#E6D5BE')) ? cb.cream : (theme.cream || cb.cream);
  const gold = (cb.isNonPrimary && (!theme.gold || theme.gold === '#C9A96E')) ? cb.gold : (theme.gold || cb.gold);
  const surface = theme.surface || cb.surface;
  const textDark = theme.textDark || cb.textDark;
  const textMuted = theme.textMuted || cb.textMuted;
  const frontCfg = data.design?.front || {};

  // Background
  doc.rect(0, 0, W, H).fill(surface);
  // Subtle cream wave accent top-right
  doc.save()
    .moveTo(W * 0.45, 0)
    .bezierCurveTo(W * 0.72, H * 0.1, W * 0.92, H * 0.18, W, H * 0.25)
    .lineTo(W, 0)
    .closePath()
    .fillColor(cream)
    .fillOpacity(0.42)
    .fill()
    .restore();

  // Top dark wave corner
  doc.save()
    .moveTo(W * 0.7, 0)
    .bezierCurveTo(W * 0.85, H * 0.04, W * 0.94, H * 0.09, W, H * 0.13)
    .lineTo(W, 0)
    .closePath()
    .fillColor(primary)
    .fillOpacity(0.95)
    .fill()
    .restore();

  // Front Background uploaded image overlay (subtle)
  if (assets.frontBgBuf) {
    doc.save().fillOpacity(0.18).image(assets.frontBgBuf, 0, 0, { width: W, height: H }).restore();
  }

  // Logo + Brand Header
  if (frontCfg.showLogo !== false) {
    if (assets.logoBuf) {
      doc.image(assets.logoBuf, W * 0.07, H * 0.045, { fit: [W * 0.21, H * 0.1], align: 'center', valign: 'center' });
    } else {
      doc.font('Helvetica-Bold').fontSize(15).fillColor(primary).text(cb.initials, W * 0.08, H * 0.055);
    }
  }
  doc.font('Helvetica-Bold')
    .fontSize(9.5)
    .fillColor(primary)
    .text((cb.isNonPrimary && (!frontCfg.brandTitle || /shri ram/i.test(frontCfg.brandTitle))) ? cb.name : (frontCfg.brandTitle || data.company_name || cb.name), W * 0.30, H * 0.055, { width: W * 0.62 });
  doc.font('Helvetica')
    .fontSize(5.4)
    .fillColor(textMuted)
    .text((cb.isNonPrimary && (!frontCfg.tagline || /fashion/i.test(frontCfg.tagline))) ? cb.tagline : (frontCfg.tagline || cb.tagline), W * 0.30, H * 0.098, { width: W * 0.62 });

  // Photo rounded box centered
  const photoW = W * 0.43;
  const photoH = photoW * 1.06;
  const photoX = (W - photoW) / 2;
  const photoY = H * 0.175;
  doc.save()
    .roundedRect(photoX - 1.5, photoY - 1.5, photoW + 3, photoH + 3, 7)
    .lineWidth(1.2)
    .strokeColor(primary)
    .fillColor('#F1F5F9')
    .fillAndStroke()
    .restore();

  if (assets.photoBuf) {
    doc.save();
    doc.roundedRect(photoX, photoY, photoW, photoH, 6).clip();
    doc.image(assets.photoBuf, photoX, photoY, { fit: [photoW, photoH], align: 'center', valign: 'center' });
    doc.restore();
  } else {
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#94A3B8')
      .text(String(data.full_name || 'SR').slice(0, 2).toUpperCase(), photoX, photoY + photoH * 0.35, { width: photoW, align: 'center' });
  }

  // Category Pill Badge (top-left edge or under photo)
  doc.font('Helvetica-Bold')
    .fontSize(Number(data.design?.typography?.nameSize) ? Math.min(13, Number(data.design.typography.nameSize) * 0.85) : 11)
    .fillColor(textDark)
    .text(data.full_name || 'Employee Name', 8, H * 0.475, { width: W - 16, align: 'center' });

  doc.font('Helvetica')
    .fontSize(Number(data.design?.typography?.designationSize) ? Math.min(9, Number(data.design.typography.designationSize) * 0.85) : 7.2)
    .fillColor(textMuted)
    .text(data.designation || data.category_name || 'Staff Member', 8, H * 0.532, { width: W - 16, align: 'center' });

  // Hairline divider
  doc.moveTo(W * 0.10, H * 0.585).lineTo(W * 0.90, H * 0.585).lineWidth(0.5).strokeColor('#CBD5E1').stroke();

  // Left Details Block + Vertical divider + Right QR & Signature
  const leftX = W * 0.075;
  const labelW = W * 0.24;
  const valX = leftX + labelW;
  const valW = W * 0.30;
  const rows = [
    ['Dept', data.department || '—'],
    ['Branch', data.branch_name || data.store_name || 'Main Branch'],
    ['Emp ID', data.employee_code || `EMP-${String(data.employee_id).padStart(5, '0')}`],
    ['Card No.', data.card_number],
  ];
  let curY = H * 0.605;
  rows.forEach(([lbl, val]) => {
    doc.font('Helvetica-Bold').fontSize(5.4).fillColor(textMuted).text(`${lbl} :`, leftX, curY, { width: labelW });
    doc.font('Helvetica-Bold').fontSize(5.6).fillColor(textDark).text(String(val || '—'), valX, curY, { width: valW, ellipsis: true });
    curY += 10.5;
  });

  // Dates lower-left
  const dateY = H * 0.815;
  doc.font('Helvetica').fontSize(5.0).fillColor(textMuted).text('Issue Date :', leftX, dateY, { width: labelW });
  doc.font('Helvetica-Bold').fontSize(5.2).fillColor(textDark).text(formatDisplayDate(data.issue_date), valX, dateY, { width: valW });
  doc.font('Helvetica').fontSize(5.0).fillColor(textMuted).text('Expiry Date:', leftX, dateY + 9, { width: labelW });
  doc.font('Helvetica-Bold').fontSize(5.2).fillColor(textDark).text(data.expiry_date ? formatDisplayDate(data.expiry_date) : 'No Expiry', valX, dateY + 9, { width: valW });

  // Vertical rule between details & QR
  doc.moveTo(W * 0.635, H * 0.60).lineTo(W * 0.635, H * 0.90).lineWidth(0.5).strokeColor('#CBD5E1').stroke();

  // QR Code
  if (frontCfg.showQr !== false && assets.qrBuf) {
    const qrS = W * 0.27;
    doc.image(assets.qrBuf, W * 0.675, H * 0.602, { width: qrS, height: qrS });
  }

  // Signature + label
  if (frontCfg.showSignature !== false) {
    if (assets.sigBuf) {
      doc.image(assets.sigBuf, W * 0.67, H * 0.785, { fit: [W * 0.28, H * 0.068], align: 'center', valign: 'bottom' });
    } else {
      doc.font('Times-Italic').fontSize(9.5).fillColor(primary).text('Authorized', W * 0.66, H * 0.805, { width: W * 0.29, align: 'center' });
    }
    doc.font('Helvetica').fontSize(4.8).fillColor(textMuted)
      .text(frontCfg.signatureLabel || 'Authorized Signatory', W * 0.645, H * 0.868, { width: W * 0.32, align: 'center' });
  }

  // Bottom Wave + Gold Stripe + Website URL
  doc.save()
    .moveTo(0, H * 0.915)
    .bezierCurveTo(W * 0.3, H * 0.945, W * 0.72, H * 0.945, W, H * 0.905)
    .lineTo(W, H)
    .lineTo(0, H)
    .closePath()
    .fillColor(primary)
    .fill()
    .restore();

  doc.save()
    .moveTo(0, H * 0.915)
    .bezierCurveTo(W * 0.3, H * 0.945, W * 0.72, H * 0.945, W, H * 0.905)
    .lineWidth(1.3)
    .strokeColor(gold)
    .stroke()
    .restore();

  doc.font('Helvetica')
    .fontSize(5.5)
    .fillColor('#F8FAFC')
    .text((cb.isNonPrimary && (!frontCfg.websiteFooter || /shriram/i.test(frontCfg.websiteFooter))) ? cb.website : (frontCfg.websiteFooter || cb.website), 8, H * 0.955, { width: W - 16, align: 'center' });
}

function drawPortraitBackPdf(doc, W, H, data, assets) {
  const cb = getCardBrand(data);
  const theme = data.design?.theme || {};
  const primary = (cb.isNonPrimary && (!theme.primary || theme.primary === '#112239')) ? cb.primary : (theme.primary || cb.primary);
  const cream = (cb.isNonPrimary && (!theme.cream || theme.cream === '#E6D5BE')) ? cb.cream : (theme.cream || cb.cream);
  const gold = (cb.isNonPrimary && (!theme.gold || theme.gold === '#C9A96E')) ? cb.gold : (theme.gold || cb.gold);
  const surface = theme.surface || cb.surface;
  const textDark = theme.textDark || cb.textDark;
  const textMuted = theme.textMuted || cb.textMuted;
  const backCfg = data.design?.back || {};

  doc.rect(0, 0, W, H).fill(surface);
  if (assets.backBgBuf) {
    doc.save().fillOpacity(0.16).image(assets.backBgBuf, 0, 0, { width: W, height: H }).restore();
  }

  // Top Navy Header Wave
  doc.save()
    .moveTo(0, 0)
    .lineTo(W, 0)
    .lineTo(W, H * 0.145)
    .bezierCurveTo(W * 0.68, H * 0.22, W * 0.32, H * 0.22, 0, H * 0.185)
    .closePath()
    .fillColor(primary)
    .fill()
    .restore();

  doc.save()
    .moveTo(0, H * 0.185)
    .bezierCurveTo(W * 0.32, H * 0.22, W * 0.68, H * 0.22, W, H * 0.145)
    .lineWidth(1.4)
    .strokeColor(gold)
    .stroke()
    .restore();

  doc.font('Helvetica-Bold')
    .fontSize(8.5)
    .fillColor('#FFFFFF')
    .text(backCfg.headerTitle || 'EMPLOYEE ID CARD', W * 0.09, H * 0.068, { width: W * 0.82 });
  doc.moveTo(W * 0.09, H * 0.125).lineTo(W * 0.68, H * 0.125).lineWidth(0.7).strokeColor(gold).stroke();

  // Watermark SR logo
  if (backCfg.showWatermarkLogo !== false && assets.logoBuf) {
    doc.save().fillOpacity(0.12).image(assets.logoBuf, W * 0.66, H * 0.19, { fit: [W * 0.28, H * 0.14] }).restore();
  }

  // About / Policy Badge
  doc.roundedRect(W * 0.09, H * 0.275, W * 0.36, 13, 6.5).fillColor(cream).fill();
  doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
    .text(backCfg.aboutBadge || 'About Me', W * 0.09, H * 0.286, { width: W * 0.36, align: 'center' });

  doc.font('Helvetica-Bold').fontSize(6.6).fillColor(textDark)
    .text(backCfg.aboutHeadline || 'Building a better tomorrow together.', W * 0.09, H * 0.352, { width: W * 0.82 });

  const bullets = Array.isArray(backCfg.policyBullets) && backCfg.policyBullets.length
    ? backCfg.policyBullets.map((b) => cb.isNonPrimary ? String(b).replace(/Shri Ram Clothings/gi, cb.name) : b)
    : [
        `This card is valid only for ${cb.name}.`,
        'Misuse of this card is punishable under company policy.',
        'Please return this card if found.',
      ];

  let bY = H * 0.425;
  bullets.slice(0, 4).forEach((line) => {
    doc.circle(W * 0.12, bY + 3.5, 2.8).fillColor(primary).fill();
    doc.font('Helvetica').fontSize(5.5).fillColor(textMuted).text(String(line), W * 0.17, bY, { width: W * 0.74 });
    bY += 18;
  });

  // Optional blood group / emergency contact
  if ((backCfg.showBloodGroup && data.blood_group) || (backCfg.showEmergencyContact && data.emergency_contact)) {
    const extraLine = [
      backCfg.showBloodGroup && data.blood_group ? `Blood: ${data.blood_group}` : null,
      backCfg.showEmergencyContact && data.emergency_contact ? `Emergency: ${data.emergency_contact}` : null,
    ].filter(Boolean).join('  |  ');
    doc.font('Helvetica-Bold').fontSize(5.2).fillColor(primary).text(extraLine, W * 0.09, bY + 2, { width: W * 0.82 });
  }

  // Divider above barcode
  doc.moveTo(W * 0.10, H * 0.655).lineTo(W * 0.90, H * 0.655).lineWidth(0.5).strokeColor('#CBD5E1').stroke();

  // Code-128 Barcode + readable card number
  if (backCfg.showBarcode !== false && assets.barcodeBuf) {
    doc.image(assets.barcodeBuf, W * 0.12, H * 0.675, { width: W * 0.76, height: H * 0.10 });
  }
  doc.font('Helvetica-Bold')
    .fontSize(7.4)
    .fillColor(textDark)
    .text(data.barcode_value || data.card_number, W * 0.10, H * 0.788, { width: W * 0.80, align: 'center' });

  // Bottom dark wave
  doc.save()
    .moveTo(0, H * 0.835)
    .bezierCurveTo(W * 0.35, H * 0.875, W * 0.68, H * 0.915, W, H * 0.875)
    .lineTo(W, H)
    .lineTo(0, H)
    .closePath()
    .fillColor(primary)
    .fill()
    .restore();

  doc.font('Times-Italic')
    .fontSize(9.5)
    .fillColor('#F8FAFC')
    .text(backCfg.footerSlogan || 'Together We Grow', W * 0.10, H * 0.922, { width: W * 0.80, align: 'center' });
}

function drawLandscapeFrontPdf(doc, W, H, data, assets) {
  const cb = getCardBrand(data);
  const theme = data.design?.theme || {};
  const primary = (cb.isNonPrimary && (!theme.primary || theme.primary === '#112239')) ? cb.primary : (theme.primary || cb.primary);
  const cream = (cb.isNonPrimary && (!theme.cream || theme.cream === '#E6D5BE')) ? cb.cream : (theme.cream || cb.cream);
  const gold = (cb.isNonPrimary && (!theme.gold || theme.gold === '#C9A96E')) ? cb.gold : (theme.gold || cb.gold);
  const surface = theme.surface || cb.surface;
  const textDark = theme.textDark || cb.textDark;
  const textMuted = theme.textMuted || cb.textMuted;
  const frontCfg = data.design?.front || {};

  doc.rect(0, 0, W, H).fill(surface);
  doc.rect(0, 0, W, H * 0.22).fill(primary);
  doc.rect(0, H * 0.22, W, 1.5).fill(gold);
  doc.save().rect(0, H * 0.89, W, H * 0.11).fillColor(primary).fill().restore();
  doc.save().rect(W * 0.70, H * 0.23, W * 0.30, H * 0.66).fillColor(cream).fillOpacity(0.22).fill().restore();

  if (assets.logoBuf) {
    doc.image(assets.logoBuf, 10, 4, { fit: [30, H * 0.18], align: 'center', valign: 'center' });
  }
  doc.font('Helvetica-Bold').fontSize(9.2).fillColor('#FFFFFF')
    .text((cb.isNonPrimary && (!frontCfg.brandTitle || /shri ram/i.test(frontCfg.brandTitle))) ? cb.name : (frontCfg.brandTitle || cb.name), 44, 7, { width: W - 54 });
  doc.font('Helvetica').fontSize(5.4).fillColor(cream)
    .text(`${(cb.isNonPrimary && (!frontCfg.tagline || /fashion/i.test(frontCfg.tagline))) ? cb.tagline : (frontCfg.tagline || cb.tagline)}  •  ${data.category_name || 'Employee ID'}`, 44, 19, { width: W - 54 });

  // Photo on left
  const pW = H * 0.36;
  const pH = H * 0.44;
  const pX = 11;
  const pY = H * 0.285;
  doc.roundedRect(pX - 1, pY - 1, pW + 2, pH + 2, 5).lineWidth(1).strokeColor(primary).fillColor('#F1F5F9').fillAndStroke();
  if (assets.photoBuf) {
    doc.save().roundedRect(pX, pY, pW, pH, 4).clip();
    doc.image(assets.photoBuf, pX, pY, { fit: [pW, pH], align: 'center', valign: 'center' });
    doc.restore();
  }

  // Name & meta center
  const cX = pX + pW + 10;
  const cW = W * 0.43;
  doc.font('Helvetica-Bold').fontSize(10).fillColor(textDark).text(data.full_name || 'Employee', cX, H * 0.275, { width: cW });
  doc.font('Helvetica-Bold').fontSize(6.5).fillColor(primary).text(data.designation || 'Staff', cX, H * 0.375, { width: cW });

  const fields = [
    `Dept: ${data.department || '—'}`,
    `Branch: ${data.branch_name || data.store_name || 'Main Branch'}`,
    `Emp ID: ${data.employee_code || data.employee_id}`,
    `Card No: ${data.card_number}`,
    `Valid: ${formatDisplayDate(data.issue_date)} to ${data.expiry_date ? formatDisplayDate(data.expiry_date) : 'No Expiry'}`,
  ];
  let fy = H * 0.465;
  fields.forEach((line) => {
    doc.font('Helvetica').fontSize(5.5).fillColor(textMuted).text(line, cX, fy, { width: cW, ellipsis: true });
    fy += 9.5;
  });

  // Right QR & Signature
  if (assets.qrBuf) {
    doc.image(assets.qrBuf, W * 0.745, H * 0.27, { width: 46, height: 46 });
  }
  if (assets.sigBuf) {
    doc.image(assets.sigBuf, W * 0.73, H * 0.65, { fit: [52, 16], align: 'center', valign: 'bottom' });
  }
  doc.font('Helvetica').fontSize(4.6).fillColor(textMuted).text(frontCfg.signatureLabel || 'Authorized Signatory', W * 0.71, H * 0.81, { width: W * 0.27, align: 'center' });

  doc.font('Helvetica').fontSize(5.2).fillColor('#FFFFFF')
    .text((cb.isNonPrimary && (!frontCfg.websiteFooter || /shriram/i.test(frontCfg.websiteFooter))) ? cb.website : (frontCfg.websiteFooter || cb.website), 10, H * 0.925, { width: W - 20, align: 'center' });
}

function drawLandscapeBackPdf(doc, W, H, data, assets) {
  const cb = getCardBrand(data);
  const theme = data.design?.theme || {};
  const primary = (cb.isNonPrimary && (!theme.primary || theme.primary === '#112239')) ? cb.primary : (theme.primary || cb.primary);
  const cream = (cb.isNonPrimary && (!theme.cream || theme.cream === '#E6D5BE')) ? cb.cream : (theme.cream || cb.cream);
  const gold = (cb.isNonPrimary && (!theme.gold || theme.gold === '#C9A96E')) ? cb.gold : (theme.gold || cb.gold);
  const surface = theme.surface || cb.surface;
  const textDark = theme.textDark || cb.textDark;
  const textMuted = theme.textMuted || cb.textMuted;
  const backCfg = data.design?.back || {};

  doc.rect(0, 0, W, H).fill(surface);
  doc.rect(0, 0, W, H * 0.19).fill(primary);
  doc.rect(0, H * 0.19, W, 1.3).fill(gold);
  doc.font('Helvetica-Bold').fontSize(8).fillColor('#FFFFFF').text(backCfg.headerTitle || 'EMPLOYEE ID CARD', 12, H * 0.065);

  const bullets = Array.isArray(backCfg.policyBullets) && backCfg.policyBullets.length
    ? backCfg.policyBullets.map((b) => cb.isNonPrimary ? String(b).replace(/Shri Ram Clothings/gi, cb.name) : b)
    : [
        `This card is valid only for ${cb.name}.`,
        'Misuse of this card is punishable under company policy.',
        'Please return this card if found.',
      ];
  let by = H * 0.27;
  doc.roundedRect(12, by, 58, 11, 5).fillColor(cream).fill();
  doc.font('Helvetica-Bold').fontSize(5.8).fillColor(textDark).text(backCfg.aboutBadge || 'Policy', 12, by + 2.5, { width: 58, align: 'center' });
  by += 16;
  bullets.slice(0, 3).forEach((b) => {
    doc.font('Helvetica').fontSize(5.2).fillColor(textMuted).text(`• ${b}`, 12, by, { width: W * 0.52 });
    by += 13;
  });

  if (assets.barcodeBuf) {
    doc.image(assets.barcodeBuf, W * 0.59, H * 0.36, { width: W * 0.35, height: 24 });
  }
  doc.font('Helvetica-Bold').fontSize(6.8).fillColor(textDark)
    .text(data.barcode_value || data.card_number, W * 0.59, H * 0.57, { width: W * 0.35, align: 'center' });

  doc.rect(0, H * 0.85, W, H * 0.15).fill(primary);
  doc.font('Times-Italic').fontSize(8).fillColor('#FFFFFF')
    .text(backCfg.footerSlogan || 'Together We Grow', 10, H * 0.895, { width: W - 20, align: 'center' });
}

async function prepareCardAssets(card) {
  const cb = getCardBrand(card);
  const rawLogo = card.design?.logoUrl || card.template_logo_url || '';
  const logoSrc = (cb.isNonPrimary && (!rawLogo || rawLogo === '/logo-dark.png')) ? cb.logoSrc : (rawLogo || cb.logoSrc);
  const sigSrc = card.design?.signatureUrl || card.template_signature_url || card.default_signature_url || null;
  const frontBgSrc = card.template_front_background_url || null;
  const backBgSrc = card.template_back_background_url || null;
  const photoSrc = card.photo_url || card.id_photo_url || card.avatar_url || null;

  const [logoBuf, photoBuf, sigBuf, frontBgBuf, backBgBuf, qrBuf, barcodeBuf] = await Promise.all([
    resolveImageAsPngBuffer(logoSrc, 260),
    resolveImageAsPngBuffer(photoSrc, 420),
    resolveImageAsPngBuffer(sigSrc, 260),
    resolveImageAsPngBuffer(frontBgSrc, 600),
    resolveImageAsPngBuffer(backBgSrc, 600),
    buildQrPngBuffer(normalizeVerifyUrl(card.qr_url, card.qr_token), 260),
    buildBarcodePngBuffer(card.barcode_value || card.card_number),
  ]);

  return { logoBuf, photoBuf, sigBuf, frontBgBuf, backBgBuf, qrBuf, barcodeBuf };
}

/**
 * Generate single CR80 or bulk A4 print-ready PDF buffer
 */
async function generateCardsPdfBuffer(cards, { mode = 'card' } = {}) {
  const cardList = Array.isArray(cards) ? cards : [cards];
  if (!cardList.length) throw new Error('No ID cards supplied for PDF generation');

  const firstDims = getEffectiveDimensions(cardList[0]);
  const isSheet = mode === 'sheet';

  const firstCb = getCardBrand(cardList[0]);
  return new Promise(async (resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: isSheet ? 'A4' : [firstDims.widthMm * MM_TO_PT, firstDims.heightMm * MM_TO_PT],
        margin: 0,
        info: {
          Title: `${firstCb.name} — ID Card${cardList.length > 1 ? 's' : ` ${cardList[0].card_number}`}`,
          Author: `${firstCb.name} Enterprise Identity System`,
        },
      });
      const chunks = [];
      doc.on('data', (c) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      for (let i = 0; i < cardList.length; i++) {
        const card = cardList[i];
        const dims = getEffectiveDimensions(card);
        const W = dims.widthMm * MM_TO_PT;
        const H = dims.heightMm * MM_TO_PT;
        const assets = await prepareCardAssets(card);

        if (!isSheet) {
          if (i > 0) doc.addPage({ size: [W, H], margin: 0 });
          if (dims.orientation === 'landscape') {
            drawLandscapeFrontPdf(doc, W, H, card, assets);
            doc.addPage({ size: [W, H], margin: 0 });
            drawLandscapeBackPdf(doc, W, H, card, assets);
          } else {
            drawPortraitFrontPdf(doc, W, H, card, assets);
            doc.addPage({ size: [W, H], margin: 0 });
            drawPortraitBackPdf(doc, W, H, card, assets);
          }
        } else {
          // A4 sheet: pair front + back side by side per row with crop borders
          const A4_W = 595.28;
          const rowSlots = dims.orientation === 'landscape' ? 4 : 3;
          const slotIdx = i % rowSlots;
          if (i > 0 && slotIdx === 0) doc.addPage({ size: 'A4', margin: 0 });

          const gapX = 24;
          const startX = (A4_W - (W * 2 + gapX)) / 2;
          const topY = 30 + slotIdx * (H + 20);

          // Front box
          doc.save();
          doc.translate(startX, topY);
          doc.rect(0, 0, W, H).clip();
          if (dims.orientation === 'landscape') drawLandscapeFrontPdf(doc, W, H, card, assets);
          else drawPortraitFrontPdf(doc, W, H, card, assets);
          doc.restore();
          doc.rect(startX, topY, W, H).lineWidth(0.5).strokeColor('#94A3B8').stroke();

          // Back box
          doc.save();
          doc.translate(startX + W + gapX, topY);
          doc.rect(0, 0, W, H).clip();
          if (dims.orientation === 'landscape') drawLandscapeBackPdf(doc, W, H, card, assets);
          else drawPortraitBackPdf(doc, W, H, card, assets);
          doc.restore();
          doc.rect(startX + W + gapX, topY, W, H).lineWidth(0.5).strokeColor('#94A3B8').stroke();
        }
      }

      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function bufToDataUri(buf) {
  if (!buf) return '';
  return `data:image/png;base64,${buf.toString('base64')}`;
}

/**
 * Generate crisp 300-DPI PNG card output (front, back, or both side-by-side) via SVG + Sharp
 */
async function generateCardPngBuffer(card, side = 'both') {
  const cb = getCardBrand(card);
  const dims = getEffectiveDimensions(card);
  const assets = await prepareCardAssets(card);
  const theme = card.design?.theme || {};
  const primary = (cb.isNonPrimary && (!theme.primary || theme.primary === '#112239')) ? cb.primary : (theme.primary || cb.primary);
  const cream = (cb.isNonPrimary && (!theme.cream || theme.cream === '#E6D5BE')) ? cb.cream : (theme.cream || cb.cream);
  const gold = (cb.isNonPrimary && (!theme.gold || theme.gold === '#C9A96E')) ? cb.gold : (theme.gold || cb.gold);
  const surface = theme.surface || cb.surface;
  const textDark = theme.textDark || cb.textDark;
  const textMuted = theme.textMuted || cb.textMuted;
  const frontCfg = card.design?.front || {};
  const backCfg = card.design?.back || {};
  const effectiveBrandTitle = (cb.isNonPrimary && (!frontCfg.brandTitle || /shri ram/i.test(frontCfg.brandTitle))) ? cb.name : (frontCfg.brandTitle || cb.name);
  const effectiveTagline = (cb.isNonPrimary && (!frontCfg.tagline || /fashion/i.test(frontCfg.tagline))) ? cb.tagline : (frontCfg.tagline || cb.tagline);
  const effectiveWeb = (cb.isNonPrimary && (!frontCfg.websiteFooter || /shriram/i.test(frontCfg.websiteFooter))) ? cb.website : (frontCfg.websiteFooter || cb.website);

  // 300 DPI pixel scale: CR80 portrait 638x1011, landscape 1011x638
  const W = dims.orientation === 'landscape' ? 1011 : 638;
  const H = dims.orientation === 'landscape' ? 638 : 1011;

  const logoUri = bufToDataUri(assets.logoBuf);
  const photoUri = bufToDataUri(assets.photoBuf);
  const sigUri = bufToDataUri(assets.sigBuf);
  const qrUri = bufToDataUri(assets.qrBuf);
  const barcodeUri = bufToDataUri(assets.barcodeBuf);

  const initials = escapeXml(String(card.full_name || cb.initials).slice(0, 2).toUpperCase());
  const bullets = (Array.isArray(backCfg.policyBullets) && backCfg.policyBullets.length
    ? backCfg.policyBullets.map((b) => cb.isNonPrimary ? String(b).replace(/Shri Ram Clothings/gi, cb.name) : b)
    : [
        `This card is valid only for ${cb.name}.`,
        'Misuse of this card is punishable under company policy.',
        'Please return this card if found.',
      ]).slice(0, 3);

  const buildPortraitFrontSvg = (offsetX = 0, offsetY = 0) => `
    <g transform="translate(${offsetX}, ${offsetY})">
      <defs>
        <clipPath id="cardClipF"><rect x="0" y="0" width="${W}" height="${H}" rx="28" ry="28" /></clipPath>
        <clipPath id="photoClipF"><rect x="182" y="176" width="274" height="290" rx="20" ry="20" /></clipPath>
      </defs>
      <g clip-path="url(#cardClipF)">
        <rect x="0" y="0" width="${W}" height="${H}" fill="${surface}" />
        <path d="M290,0 C460,95 585,180 ${W},255 L${W},0 Z" fill="${cream}" opacity="0.45" />
        <path d="M445,0 C540,42 600,90 ${W},132 L${W},0 Z" fill="${primary}" />
        ${logoUri ? `<image href="${logoUri}" x="42" y="42" width="136" height="92" preserveAspectRatio="xMidYMid meet" />` : `<text x="58" y="102" font-size="48" font-weight="800" fill="${primary}">${cb.initials}</text>`}
        <text x="192" y="84" font-family="Arial, sans-serif" font-size="31" font-weight="800" fill="${primary}">${escapeXml(effectiveBrandTitle)}</text>
        <text x="194" y="114" font-family="Arial, sans-serif" font-size="18" fill="${textMuted}">${escapeXml(effectiveTagline)}</text>

        <rect x="178" y="172" width="282" height="298" rx="22" ry="22" fill="#E2E8F0" stroke="${primary}" stroke-width="4" />
        ${photoUri ? `<image href="${photoUri}" x="182" y="176" width="274" height="290" clip-path="url(#photoClipF)" preserveAspectRatio="xMidYMid slice" />` : `<text x="319" y="340" text-anchor="middle" font-size="68" font-weight="800" fill="#94A3B8">${initials}</text>`}

        <text x="${W / 2}" y="514" text-anchor="middle" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="${textDark}">${escapeXml(card.full_name || '')}</text>
        <text x="${W / 2}" y="550" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" fill="${textMuted}">${escapeXml(card.designation || card.category_name || 'Staff')}</text>
        <line x1="56" y1="582" x2="${W - 56}" y2="582" stroke="#CBD5E1" stroke-width="2" />

        <text x="46" y="624" font-family="Arial, sans-serif" font-size="17" fill="${textMuted}">Department</text>
        <text x="172" y="624" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="${textDark}">: ${escapeXml(card.department || '—')}</text>
        <text x="46" y="662" font-family="Arial, sans-serif" font-size="17" fill="${textMuted}">Branch</text>
        <text x="172" y="662" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="${textDark}">: ${escapeXml(card.branch_name || card.store_name || 'Main Branch')}</text>
        <text x="46" y="700" font-family="Arial, sans-serif" font-size="17" fill="${textMuted}">Employee ID</text>
        <text x="172" y="700" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="${textDark}">: ${escapeXml(card.employee_code || `EMP-${String(card.employee_id).padStart(5, '0')}`)}</text>
        <text x="46" y="738" font-family="Arial, sans-serif" font-size="17" fill="${textMuted}">Card No.</text>
        <text x="172" y="738" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="${textDark}">: ${escapeXml(card.card_number)}</text>

        <text x="46" y="818" font-family="Arial, sans-serif" font-size="16" fill="${textMuted}">Issue Date</text>
        <text x="172" y="818" font-family="Arial, sans-serif" font-size="17" font-weight="700" fill="${textDark}">: ${escapeXml(formatDisplayDate(card.issue_date))}</text>
        <text x="46" y="852" font-family="Arial, sans-serif" font-size="16" fill="${textMuted}">Expiry Date</text>
        <text x="172" y="852" font-family="Arial, sans-serif" font-size="17" font-weight="700" fill="${textDark}">: ${escapeXml(card.expiry_date ? formatDisplayDate(card.expiry_date) : 'No Expiry')}</text>

        <line x1="406" y1="600" x2="406" y2="900" stroke="#CBD5E1" stroke-width="2" />
        ${qrUri ? `<image href="${qrUri}" x="428" y="606" width="174" height="174" />` : ''}
        ${sigUri ? `<image href="${sigUri}" x="424" y="792" width="180" height="62" preserveAspectRatio="xMidYMax meet" />` : `<text x="514" y="840" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="26" fill="${primary}">Authorized</text>`}
        <text x="514" y="878" text-anchor="middle" font-family="Arial, sans-serif" font-size="15" fill="${textMuted}">${escapeXml(frontCfg.signatureLabel || 'Authorized Signatory')}</text>

        <path d="M0,925 C190,958 460,958 ${W},915 L${W},${H} L0,${H} Z" fill="${primary}" />
        <path d="M0,925 C190,958 460,958 ${W},915" fill="none" stroke="${gold}" stroke-width="4" />
        <text x="${W / 2}" y="974" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" fill="#F8FAFC">${escapeXml(effectiveWeb)}</text>
      </g>
      <rect x="0" y="0" width="${W}" height="${H}" rx="28" ry="28" fill="none" stroke="#CBD5E1" stroke-width="2" />
    </g>
  `;

  const buildPortraitBackSvg = (offsetX = 0, offsetY = 0) => `
    <g transform="translate(${offsetX}, ${offsetY})">
      <defs>
        <clipPath id="cardClipB"><rect x="0" y="0" width="${W}" height="${H}" rx="28" ry="28" /></clipPath>
      </defs>
      <g clip-path="url(#cardClipB)">
        <rect x="0" y="0" width="${W}" height="${H}" fill="${surface}" />
        <path d="M0,0 L${W},0 L${W},146 C434,224 204,224 0,188 Z" fill="${primary}" />
        <path d="M0,188 C204,224 434,224 ${W},146" fill="none" stroke="${gold}" stroke-width="4" />
        <text x="56" y="95" font-family="Arial, sans-serif" font-size="28" font-weight="800" letter-spacing="3" fill="#FFFFFF">${escapeXml(backCfg.headerTitle || 'EMPLOYEE ID CARD')}</text>
        <line x1="56" y1="126" x2="430" y2="126" stroke="${gold}" stroke-width="2.5" />

        ${logoUri ? `<image href="${logoUri}" x="424" y="202" width="170" height="110" opacity="0.14" preserveAspectRatio="xMidYMid meet" />` : ''}

        <rect x="56" y="274" width="224" height="44" rx="22" ry="22" fill="${cream}" />
        <text x="168" y="303" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="700" fill="${textDark}">${escapeXml(backCfg.aboutBadge || 'About Me')}</text>
        <text x="56" y="370" font-family="Arial, sans-serif" font-size="22" font-weight="700" fill="${textDark}">${escapeXml(backCfg.aboutHeadline || 'Building a better tomorrow together.')}</text>

        ${bullets.map((b, idx) => `
          <circle cx="76" cy="${442 + idx * 66}" r="11" fill="${primary}" />
          <text x="106" y="${448 + idx * 66}" font-family="Arial, sans-serif" font-size="19" fill="${textMuted}">${escapeXml(b.slice(0, 56))}</text>
        `).join('')}

        <line x1="56" y1="658" x2="${W - 56}" y2="658" stroke="#CBD5E1" stroke-width="2" />
        ${barcodeUri ? `<image href="${barcodeUri}" x="76" y="684" width="486" height="92" preserveAspectRatio="none" />` : ''}
        <text x="${W / 2}" y="810" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="700" letter-spacing="2" fill="${textDark}">${escapeXml(card.barcode_value || card.card_number)}</text>

        <path d="M0,842 C224,884 434,925 ${W},884 L${W},${H} L0,${H} Z" fill="${primary}" />
        <text x="${W / 2}" y="948" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="31" fill="#F8FAFC">${escapeXml(backCfg.footerSlogan || 'Together We Grow')}</text>
      </g>
      <rect x="0" y="0" width="${W}" height="${H}" rx="28" ry="28" fill="none" stroke="#CBD5E1" stroke-width="2" />
    </g>
  `;

  // Landscape SVG builder (1011 x 638)
  const buildLandscapeFrontSvg = (offsetX = 0, offsetY = 0) => `
    <g transform="translate(${offsetX}, ${offsetY})">
      <defs>
        <clipPath id="cardClipLF"><rect x="0" y="0" width="${W}" height="${H}" rx="26" ry="26" /></clipPath>
        <clipPath id="photoClipLF"><rect x="44" y="182" width="234" height="278" rx="18" ry="18" /></clipPath>
      </defs>
      <g clip-path="url(#cardClipLF)">
        <rect x="0" y="0" width="${W}" height="${H}" fill="${surface}" />
        <rect x="0" y="0" width="${W}" height="142" fill="${primary}" />
        <rect x="0" y="142" width="${W}" height="5" fill="${gold}" />
        <rect x="708" y="147" width="303" height="421" fill="${cream}" opacity="0.24" />
        ${logoUri ? `<image href="${logoUri}" x="36" y="18" width="118" height="106" preserveAspectRatio="xMidYMid meet" />` : ''}
        <text x="172" y="68" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="#FFFFFF">${escapeXml(effectiveBrandTitle)}</text>
        <text x="174" y="106" font-family="Arial, sans-serif" font-size="19" fill="${cream}">${escapeXml(effectiveTagline)}</text>

        <rect x="40" y="178" width="242" height="286" rx="20" ry="20" fill="#E2E8F0" stroke="${primary}" stroke-width="4" />
        ${photoUri ? `<image href="${photoUri}" x="44" y="182" width="234" height="278" clip-path="url(#photoClipLF)" preserveAspectRatio="xMidYMid slice" />` : `<text x="161" y="340" text-anchor="middle" font-size="64" font-weight="800" fill="#94A3B8">${initials}</text>`}

        <text x="312" y="218" font-family="Arial, sans-serif" font-size="36" font-weight="800" fill="${textDark}">${escapeXml(card.full_name || '')}</text>
        <text x="312" y="256" font-family="Arial, sans-serif" font-size="22" font-weight="700" fill="${primary}">${escapeXml(card.designation || 'Staff')}</text>
        <text x="312" y="308" font-family="Arial, sans-serif" font-size="19" fill="${textMuted}">Dept: <tspan font-weight="700" fill="${textDark}">${escapeXml(card.department || '—')}</tspan></text>
        <text x="312" y="344" font-family="Arial, sans-serif" font-size="19" fill="${textMuted}">Branch: <tspan font-weight="700" fill="${textDark}">${escapeXml(card.branch_name || card.store_name || 'Main Branch')}</tspan></text>
        <text x="312" y="380" font-family="Arial, sans-serif" font-size="19" fill="${textMuted}">Employee ID: <tspan font-weight="700" fill="${textDark}">${escapeXml(card.employee_code || card.employee_id)}</tspan></text>
        <text x="312" y="416" font-family="Arial, sans-serif" font-size="19" fill="${textMuted}">Card No: <tspan font-weight="700" fill="${textDark}">${escapeXml(card.card_number)}</tspan></text>
        <text x="312" y="454" font-family="Arial, sans-serif" font-size="18" fill="${textMuted}">Valid: ${escapeXml(formatDisplayDate(card.issue_date))} — ${escapeXml(card.expiry_date ? formatDisplayDate(card.expiry_date) : 'No Expiry')}</text>

        ${qrUri ? `<image href="${qrUri}" x="760" y="176" width="192" height="192" />` : ''}
        ${sigUri ? `<image href="${sigUri}" x="752" y="400" width="208" height="66" preserveAspectRatio="xMidYMax meet" />` : `<text x="856" y="454" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="28" fill="${primary}">Authorized</text>`}
        <text x="856" y="492" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" fill="${textMuted}">${escapeXml(frontCfg.signatureLabel || 'Authorized Signatory')}</text>

        <rect x="0" y="568" width="${W}" height="70" fill="${primary}" />
        <text x="${W / 2}" y="612" text-anchor="middle" font-family="Arial, sans-serif" font-size="19" fill="#FFFFFF">${escapeXml(effectiveWeb)}</text>
      </g>
      <rect x="0" y="0" width="${W}" height="${H}" rx="26" ry="26" fill="none" stroke="#CBD5E1" stroke-width="2" />
    </g>
  `;

  const buildLandscapeBackSvg = (offsetX = 0, offsetY = 0) => `
    <g transform="translate(${offsetX}, ${offsetY})">
      <defs>
        <clipPath id="cardClipLB"><rect x="0" y="0" width="${W}" height="${H}" rx="26" ry="26" /></clipPath>
      </defs>
      <g clip-path="url(#cardClipLB)">
        <rect x="0" y="0" width="${W}" height="${H}" fill="${surface}" />
        <rect x="0" y="0" width="${W}" height="122" fill="${primary}" />
        <rect x="0" y="122" width="${W}" height="5" fill="${gold}" />
        <text x="48" y="76" font-family="Arial, sans-serif" font-size="28" font-weight="800" letter-spacing="3" fill="#FFFFFF">${escapeXml(backCfg.headerTitle || 'EMPLOYEE ID CARD')}</text>
        <rect x="48" y="170" width="220" height="42" rx="21" ry="21" fill="${cream}" />
        <text x="158" y="198" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="${textDark}">${escapeXml(backCfg.aboutBadge || 'Policy & Notice')}</text>
        ${bullets.map((b, idx) => `
          <circle cx="64" cy="${262 + idx * 54}" r="9" fill="${primary}" />
          <text x="88" y="${268 + idx * 54}" font-family="Arial, sans-serif" font-size="18" fill="${textMuted}">${escapeXml(b.slice(0, 48))}</text>
        `).join('')}
        ${barcodeUri ? `<image href="${barcodeUri}" x="604" y="232" width="356" height="96" preserveAspectRatio="none" />` : ''}
        <text x="782" y="366" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="700" letter-spacing="2" fill="${textDark}">${escapeXml(card.barcode_value || card.card_number)}</text>
        <rect x="0" y="544" width="${W}" height="94" fill="${primary}" />
        <text x="${W / 2}" y="602" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="29" fill="#FFFFFF">${escapeXml(backCfg.footerSlogan || 'Together We Grow')}</text>
      </g>
      <rect x="0" y="0" width="${W}" height="${H}" rx="26" ry="26" fill="none" stroke="#CBD5E1" stroke-width="2" />
    </g>
  `;

  const pad = 40;
  let totalW = W + pad * 2;
  let totalH = H + pad * 2;
  let inner = '';

  if (side === 'front') {
    inner = dims.orientation === 'landscape' ? buildLandscapeFrontSvg(pad, pad) : buildPortraitFrontSvg(pad, pad);
  } else if (side === 'back') {
    inner = dims.orientation === 'landscape' ? buildLandscapeBackSvg(pad, pad) : buildPortraitBackSvg(pad, pad);
  } else {
    totalW = W * 2 + pad * 3;
    inner = dims.orientation === 'landscape'
      ? `${buildLandscapeFrontSvg(pad, pad)}${buildLandscapeBackSvg(pad * 2 + W, pad)}`
      : `${buildPortraitFrontSvg(pad, pad)}${buildPortraitBackSvg(pad * 2 + W, pad)}`;
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}">
  <rect x="0" y="0" width="${totalW}" height="${totalH}" fill="#E2E8F0" />
  ${inner}
</svg>`;

  return sharp(Buffer.from(svg)).png({ quality: 100 }).toBuffer();
}

async function writeIdCardAudit(clientOrPool, { entityType, entityId = null, action, actorId = null, actorName = null, sourcePlatform = 'website_admin', details = {} }) {
  try {
    await clientOrPool.query(
      `INSERT INTO src_id_card_audit_logs (entity_type, entity_id, action, actor_id, actor_name, source_platform, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [entityType, entityId, action, actorId, actorName, sourcePlatform, JSON.stringify(details || {})]
    );
  } catch (err) {
    console.warn('ID card audit log warning:', err.message);
  }
}

module.exports = {
  FRONTEND_BASE_URL,
  generateSecureQrToken,
  buildVerifyUrl,
  normalizeVerifyUrl,
  generateVerificationRef,
  normalizePhoneDigits,
  extractLookupCandidates,
  evaluateCardState,
  generateCardsPdfBuffer,
  generateCardPngBuffer,
  writeIdCardAudit,
};
