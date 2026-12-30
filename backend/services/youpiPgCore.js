/**
 * YouPI-PG V2 Core Engine (White-Labeled for Shri Ram Clothings)
 * Ported faithfully from https://github.com/gxurav1710/YouPI-PG.git
 *
 * Includes:
 *  - Integer minor-unit (paise) arithmetic (no floating-point drift)
 *  - VPA validation & NPCI-compliant UPI URI / Android Intent / QR Stand builders
 *  - Indian Bank & UPI SMS / notification parser (ReDoS-safe)
 *  - Bank Statement CSV parser (HDFC, SBI, ICICI, Axis, generic INR CSV)
 *  - HMAC-SHA256 signature verification (V1 & V2) with constant-time comparison
 *  - Pure vector SVG QR code generation via `qrcode`
 *  - Major Indian UPI app registry for mobile deep-linking
 */

'use strict';

const crypto = require('crypto');
const QRCode = require('qrcode');

const PaymentStatus = Object.freeze({
  INITIATED: 'INITIATED',
  QUEUED: 'QUEUED',
  ACTIVE: 'ACTIVE',
  PROCESSING: 'PROCESSING',
  OBSERVED_SUCCESS: 'OBSERVED_SUCCESS',
  RECONCILED: 'RECONCILED',
  MANUAL_REVIEW: 'MANUAL_REVIEW',
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED',
  CANCELLED: 'CANCELLED',
});

const TERMINAL_STATUSES = new Set([
  PaymentStatus.OBSERVED_SUCCESS,
  PaymentStatus.RECONCILED,
  PaymentStatus.MANUAL_REVIEW,
  PaymentStatus.SUCCESS,
  PaymentStatus.FAILED,
  PaymentStatus.EXPIRED,
  PaymentStatus.CANCELLED,
]);

const PaymentMethod = Object.freeze({
  UPI: 'UPI',
  MANUAL_UPI: 'MANUAL_UPI',
  COD: 'COD',
  CASH_COUNTER: 'CASH_COUNTER',
  CARD_COUNTER: 'CARD_COUNTER',
});

/**
 * Curated top Indian UPI apps for mobile deep-linking.
 */
const UPI_PROVIDERS = Object.freeze([
  { id: 'google-pay', name: 'Google Pay', shortName: 'GPay', packageName: 'com.google.android.apps.nbu.paisa.user', brandColor: '#1a73e8' },
  { id: 'phonepe', name: 'PhonePe', shortName: 'PhonePe', packageName: 'com.phonepe.app', brandColor: '#5f259f' },
  { id: 'paytm', name: 'Paytm', shortName: 'Paytm', packageName: 'net.one97.paytm', brandColor: '#00b9f5' },
  { id: 'bhim', name: 'BHIM', shortName: 'BHIM', packageName: 'in.org.npci.upiapp', brandColor: '#00796b' },
  { id: 'amazon-pay', name: 'Amazon Pay', shortName: 'Amazon Pay', packageName: 'in.amazon.mShop.android.shopping', brandColor: '#232f3e' },
  { id: 'cred', name: 'CRED', shortName: 'CRED', packageName: 'com.dreamplug.androidapp', brandColor: '#121212' },
]);

/**
 * Converts rupees (string/number) strictly into integer paise (BigInt -> safe Number).
 */
function toPaise(amount) {
  if (typeof amount === 'bigint') return amount;
  const raw = String(amount ?? '').trim().replace(/[₹,\s]/g, '');
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) {
    throw new Error(`Invalid monetary amount: ${amount}`);
  }
  const [whole, frac = ''] = raw.split('.');
  const paise = BigInt(whole) * 100n + BigInt(frac.padEnd(2, '0'));
  if (paise <= 0n) {
    throw new Error('Payment amount must be greater than zero');
  }
  return paise;
}

/**
 * Formats integer paise (BigInt or Number) to "499.00".
 */
function toRupeesString(paise) {
  const val = typeof paise === 'bigint' ? paise : BigInt(Math.round(Number(paise || 0)));
  const whole = val / 100n;
  const frac = (val < 0n ? -val : val) % 100n;
  return `${whole}.${String(frac).padStart(2, '0')}`;
}

/**
 * Validates a UPI Virtual Payment Address (username@handle).
 */
function isValidVpa(vpa) {
  if (!vpa || typeof vpa !== 'string') return false;
  return /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9.\-_]{2,64}$/.test(vpa.trim());
}

/**
 * Builds canonical upi://pay URI from server-validated integer paise.
 */
function buildUpiUri({ payeeVpa, payeeName, amountPaise, transactionRef, transactionNote, currency = 'INR', mcc }) {
  if (!isValidVpa(payeeVpa)) {
    throw new Error(`Invalid payee VPA: ${payeeVpa}`);
  }
  const params = new URLSearchParams();
  params.set('pa', payeeVpa.trim());
  params.set('pn', String(payeeName || 'Shri Ram Clothings').trim().slice(0, 80));
  if (amountPaise !== undefined && amountPaise !== null) {
    params.set('am', toRupeesString(amountPaise));
  }
  params.set('cu', String(currency || 'INR').toUpperCase());
  if (mcc && String(mcc).trim()) {
    params.set('mc', String(mcc).trim());
  }
  const note = String(transactionRef || transactionNote || '').trim().slice(0, 80);
  if (note) {
    params.set('tn', note);
    params.set('tr', note.replace(/[^a-zA-Z0-9\-_]/g, '').slice(0, 35));
  }
  return `upi://pay?${params.toString()}`;
}

/**
 * Builds Android intent URI for launching a specific UPI app.
 */
function buildUpiIntentUri(options) {
  if (!options.packageName || !options.packageName.trim()) {
    throw new Error('Package name is required for Android UPI intent URI');
  }
  const upiUri = buildUpiUri(options);
  const query = upiUri.split('?')[1] || '';
  return `intent://pay?${query}#Intent;scheme=upi;package=${options.packageName.trim()};end`;
}

/**
 * Builds NPCI-compliant QR Stand URI:
 * - mode='02': Static physical countertop stand (customer enters amount)
 * - mode='04': Dynamic counter display (exact bill amount pre-filled)
 */
function buildStandUpiUri({ payeeVpa, payeeName, amountPaise = null, merchantCategoryCode = '5651', mode, transactionNote, transactionRef, currency = 'INR' }) {
  if (!isValidVpa(payeeVpa)) {
    throw new Error(`Invalid payee VPA: ${payeeVpa}`);
  }
  const params = new URLSearchParams();
  params.set('pa', payeeVpa.trim());
  params.set('pn', String(payeeName || 'Shri Ram Clothings').trim().slice(0, 80));
  if (amountPaise !== undefined && amountPaise !== null && BigInt(amountPaise) > 0n) {
    params.set('am', toRupeesString(amountPaise));
  }
  if (merchantCategoryCode && String(merchantCategoryCode).trim()) {
    params.set('mc', String(merchantCategoryCode).trim());
  }
  params.set('mode', mode ? String(mode).trim() : (amountPaise ? '04' : '02'));
  const txnId = String(transactionRef || transactionNote || '').trim().slice(0, 60);
  if (txnId) params.set('tn', txnId);
  params.set('cu', String(currency || 'INR').toUpperCase());
  return `upi://pay?${params.toString()}`;
}

/**
 * Generates pure vector SVG QR code string for a UPI URI.
 */
async function buildQrSvg(upiUri, { dark = '#1a1a18', light = '#ffffff', margin = 2, width = 260 } = {}) {
  return QRCode.toString(upiUri, {
    type: 'svg',
    errorCorrectionLevel: 'M',
    margin,
    width,
    color: { dark, light },
  });
}

/**
 * ReDoS-safe Indian monetary amount extractor for bank SMS/email/notification alerts.
 * Filters out "Avl Bal / Available Balance / Credit Limit" clauses so balances are never confused with credits.
 */
function extractIntelligentAmount(text) {
  if (!text || typeof text !== 'string') return null;
  const normalizedText = text.replace(/\s+/g, ' ');
  const balancePattern = /(?:(?:avl|avail|available|tot|total|ledger|clear|curr|current)(?:\s+(?:bal|balance|limit))?|bal|balance)\b[\s:=-]*(?:(?:rs\.?|inr|₹)\s*)?\b\d[\d,]{0,15}(?:\.\d{1,2})?/gi;
  const sanitizedText = normalizedText.replace(balancePattern, ' ').trim();

  const directCreditMatch =
    sanitizedText.match(/(?:credited\s*(?:with|by|for)?|received|deposit(?:ed)?)\s*[:=-]?\s*(?:(?:rs\b\.?|inr\b)|₹)?[\s:=-]*([\d,]+(?:\.\d{1,2})?)/i) ||
    sanitizedText.match(/(?:(?:rs\b\.?|inr\b)|₹)[\s:=-]*([\d,]+(?:\.\d{1,2})?)\s*(?:(?:has\s+been|is)\s+)?(?:credited|received|deposited)/i);
  if (directCreditMatch && (directCreditMatch[1] || directCreditMatch[2])) {
    const clean = (directCreditMatch[1] || directCreditMatch[2]).replace(/,/g, '');
    try { return { amountStr: clean, amountPaise: toPaise(clean) }; } catch {}
  }

  const prefixMatch = sanitizedText.match(/(?:(?:rs\b\.?|inr\b)|₹)[\s:=-]*([\d,]+(?:\.\d{1,2})?)/i);
  if (prefixMatch && prefixMatch[1]) {
    const clean = prefixMatch[1].replace(/,/g, '');
    try { return { amountStr: clean, amountPaise: toPaise(clean) }; } catch {}
  }

  const suffixMatch = sanitizedText.match(/(?:^|[^\w.])([\d,]+(?:\.\d{1,2})?)[\s:=-]*(?:(?:rs\b\.?|inr\b)|₹)/i);
  if (suffixMatch && suffixMatch[1]) {
    const clean = suffixMatch[1].replace(/,/g, '');
    try { return { amountStr: clean, amountPaise: toPaise(clean) }; } catch {}
  }

  const creditProximityMatch = sanitizedText.match(/(?:credited|received|deposit|cr)[\s\w:]*?([\d,]+(?:\.\d{1,2})?)|([\d,]+(?:\.\d{1,2})?)[\s\w:]*?(?:credited|received|deposit|cr)/i);
  if (creditProximityMatch) {
    const rawVal = creditProximityMatch[1] || creditProximityMatch[2];
    if (rawVal) {
      const clean = rawVal.replace(/,/g, '');
      if (/^\d+(\.\d{1,2})?$/.test(clean) && Number(clean) < 10000000 && Number(clean) > 0) {
        try { return { amountStr: clean, amountPaise: toPaise(clean) }; } catch {}
      }
    }
  }

  const standaloneDecimal = sanitizedText.match(/\b(\d{1,6}\.\d{2})\b/);
  if (standaloneDecimal && standaloneDecimal[1]) {
    try { return { amountStr: standaloneDecimal[1], amountPaise: toPaise(standaloneDecimal[1]) }; } catch {}
  }
  return null;
}

/**
 * Parses Indian bank & UPI SMS / notification / email alert text.
 * Supports SBI, HDFC, ICICI, Axis, Kotak, PNB, BOB, Paytm, PhonePe, GPay, FamPay, etc.
 */
function parseBankSms({ text, sender, timestamp }) {
  const MAX_SCAN_CHARS = 4096;
  const cleanText = String(text || '').trim().slice(0, MAX_SCAN_CHARS);
  if (!cleanText) return null;

  const creditKeywords = new RegExp(
    '\\b(?:credited|received|deposit(?:ed)?|payment\\s+received|money\\s+received|upi\\/cr' +
    '|transferred\\s+to\\s+(?:your\\s+)?(?:a\\/c|account|wallet)' +
    '|payment\\s+of\\s+(?:(?:rs\\b\\.?|inr\\b)\\s*)?[\\d,.]+\\s+(?:has\\s+been\\s+)?made\\s+to\\s+(?:your\\s+)?(?:a\\/c|account|wallet)' +
    '|added\\s+to\\s+(?:your\\s+)?(?:account|wallet))\\b',
    'i'
  );
  if (!creditKeywords.test(cleanText)) return null;

  const debitIdx = cleanText.search(/\b(?:debited|withdrawn|deducted|spent|paid rs|sent rs)\b/i);
  const creditIdx = cleanText.search(/\b(?:credited|received|deposit|deposited)\b/i);
  if (debitIdx !== -1 && (creditIdx === -1 || debitIdx < creditIdx)) return null;

  const extractedAmount = extractIntelligentAmount(cleanText);
  if (!extractedAmount) return null;

  let bankReferenceNumber = null;
  const utrPatterns = [
    /(?:upi\s*ref(?:erence)?\s*(?:no\.?|num)?|utr(?:\s*no\.?)?|rrn(?:\s*no\.?)?|txn\s*(?:id|ref|#)?|transaction\s*id|ref\s*no\.?)[\s:=-]+([a-zA-Z0-9\-_]{6,35})/i,
    /(?:upi\/(?:[0-9]+\/|cr\/)([a-zA-Z0-9\-_]{6,35}))/i,
    /\b(?:ref(?:\s*(?:no\.?|id|#))?)[:\s#=-]+([a-zA-Z0-9\-_]{6,35})/i,
    /\b([0-9]{12})\b/,
  ];
  for (const pat of utrPatterns) {
    const match = cleanText.match(pat);
    if (match && match[1]) {
      bankReferenceNumber = match[1].trim();
      break;
    }
  }

  let senderVpa = null;
  const vpaMatch = cleanText.match(/(?:from|by|vpa|upi\s*id)[\s:]+(?:[a-zA-Z\s]+[\(\[])?([a-zA-Z0-9.\-_]{2,64}@[a-zA-Z0-9.\-_]{2,32})/i);
  if (vpaMatch && vpaMatch[1]) {
    senderVpa = vpaMatch[1].trim().replace(/[.,;]+$/, '');
  }

  let observedAt = new Date();
  if (timestamp) {
    const parsed = new Date(timestamp);
    if (!Number.isNaN(parsed.getTime())) observedAt = parsed;
  }

  return {
    amountPaise: extractedAmount.amountPaise,
    amount: toRupeesString(extractedAmount.amountPaise),
    bankReferenceNumber,
    senderVpa,
    sender: sender || null,
    observedAt,
    rawText: cleanText,
  };
}

/**
 * Bank statement CSV parser (HDFC, SBI, ICICI, Axis, Kotak, generic INR exports).
 */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const src = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i += 1; }
        else inQuotes = false;
      } else cell += c;
      continue;
    }
    if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
  return rows;
}

function classifyHeader(value) {
  const h = String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!h) return null;
  if (h === 'date' || h === 'txn date' || h === 'transaction date' || h === 'tran date') return 'date';
  if (h === 'value dt' || h === 'value date' || h.startsWith('value dt')) return 'valueDate';
  if (h === 'narration' || h === 'description' || h.includes('particular') || h.includes('remark')) return 'narration';
  if (h.includes('withdrawal') || h === 'debit' || h.startsWith('debit ')) return 'debit';
  if (h.includes('deposit') || h === 'credit' || h.startsWith('credit ')) return 'credit';
  if (h.includes('chq') || h.includes('ref')) return 'ref';
  return null;
}

function rupeesToPaise(raw) {
  const text = String(raw ?? '').trim();
  if (!text || text === '-' || text === '0' || text === '0.00' || text === '0.0') return 0;
  const cleaned = text.replace(/[₹,\s]/g, '').replace(/(cr|dr)$/i, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

function parseStatementDate(raw) {
  const text = String(raw || '').trim();
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  match = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(text);
  if (match) return `${match[3]}-${match[2]}-${match[1]}`;
  match = /^(\d{2})[/-](\d{2})[/-](\d{2})$/.exec(text);
  if (match) {
    const year = Number(match[3]) < 70 ? 2000 + Number(match[3]) : 1900 + Number(match[3]);
    return `${year}-${match[2]}-${match[1]}`;
  }
  return null;
}

function extractTwelveDigitReferences(narration, ref) {
  const found = `${ref || ''} ${narration || ''}`.match(/\d{12}/g) || [];
  return [...new Set(found)];
}

function parseStatementCsv(csvText) {
  const MAX_STATEMENT_ROWS = 2000;
  const rows = parseCsv(csvText);
  let headerAt = -1;
  let columns = null;
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const map = {};
    rows[i].forEach((cell, idx) => {
      const kind = classifyHeader(cell);
      if (kind && map[kind] === undefined) map[kind] = idx;
    });
    if (map.date !== undefined && map.narration !== undefined && map.credit !== undefined) {
      headerAt = i;
      columns = map;
      break;
    }
  }
  if (!columns) return { error: 'UNSUPPORTED_STATEMENT', lines: [] };

  const lines = [];
  for (let i = headerAt + 1; i < rows.length; i++) {
    if (lines.length >= MAX_STATEMENT_ROWS) return { error: 'STATEMENT_TOO_LARGE', lines: [] };
    const row = rows[i];
    const bookedOn = parseStatementDate(row[columns.valueDate ?? columns.date] || row[columns.date]);
    const narration = String(row[columns.narration] || '').trim();
    const ref = columns.ref === undefined ? '' : String(row[columns.ref] || '').trim();
    if (!bookedOn && !narration) continue;
    const creditPaise = rupeesToPaise(row[columns.credit]);
    const debitPaise = columns.debit === undefined ? 0 : rupeesToPaise(row[columns.debit]);
    if (creditPaise === null || debitPaise === null || !bookedOn) continue;
    if (creditPaise > 0 && debitPaise > 0) continue;
    if (creditPaise === 0 && debitPaise === 0) continue;
    const references = extractTwelveDigitReferences(narration, ref);
    lines.push({
      bookedOn,
      amountPaise: creditPaise > 0 ? creditPaise : debitPaise,
      direction: creditPaise > 0 ? 'CREDIT' : 'DEBIT',
      utr: references.length === 1 ? references[0] : null,
      referenceCount: references.length,
      narration,
      ref,
    });
  }
  return { lines };
}

/**
 * Constant-time HMAC-SHA256 verification for YouPI-PG webhooks (V1 & optional V2 with timestamp)
 * and Android observer signed payloads.
 */
function verifyHmacSignature(rawBodyBuffer, secret, signatureHeader) {
  if (!secret || !signatureHeader || !rawBodyBuffer) return false;
  const sig = String(signatureHeader).trim();
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBodyBuffer).digest('hex');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function verifyWebhookSignatures({ rawBodyBuffer, secret, signature, signatureV2, timestamp }) {
  if (!secret) return { ok: false, reason: 'WEBHOOK_SECRET_NOT_CONFIGURED' };
  const rawBuf = Buffer.isBuffer(rawBodyBuffer) ? rawBodyBuffer : Buffer.from(String(rawBodyBuffer || ''), 'utf8');
  if (signatureV2 && timestamp) {
    const v2Input = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), rawBuf]);
    const v2Ok = verifyHmacSignature(v2Input, secret, signatureV2);
    if (!v2Ok) return { ok: false, reason: 'INVALID_V2_SIGNATURE' };
  }
  const v1Ok = verifyHmacSignature(rawBuf, secret, signature);
  if (!v1Ok) return { ok: false, reason: 'INVALID_SIGNATURE' };
  return { ok: true };
}

function computeClusterHash({ vpa, amountPaise, utr, observedAt }) {
  const bucket = Math.floor(new Date(observedAt || Date.now()).getTime() / (5 * 60 * 1000));
  return crypto
    .createHash('sha256')
    .update(`${String(vpa || '').toLowerCase()}|${String(amountPaise)}|${String(utr || '').toUpperCase()}|${bucket}`)
    .digest('hex');
}

function isValidUtr(utr) {
  const clean = String(utr || '').trim();
  return /^[a-zA-Z0-9\-_]{6,35}$/.test(clean);
}

module.exports = {
  PaymentStatus,
  PaymentMethod,
  TERMINAL_STATUSES,
  UPI_PROVIDERS,
  toPaise,
  toRupeesString,
  isValidVpa,
  isValidUtr,
  buildUpiUri,
  buildUpiIntentUri,
  buildStandUpiUri,
  buildQrSvg,
  extractIntelligentAmount,
  parseBankSms,
  parseStatementCsv,
  rupeesToPaise,
  parseStatementDate,
  extractTwelveDigitReferences,
  verifyHmacSignature,
  verifyWebhookSignatures,
  computeClusterHash,
};
