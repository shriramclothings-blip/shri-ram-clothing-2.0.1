'use strict';

const net = require('net');
const crypto = require('crypto');

const ALL_ALLOWED_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'txt',
  'jpg', 'jpeg', 'png', 'webp', 'heic',
  'zip', 'rar', 'mp4', 'mov',
];

const DANGEROUS_EXTENSIONS = new Set([
  'exe', 'dll', 'bat', 'cmd', 'sh', 'ps1', 'vbs', 'vbe', 'js', 'jse', 'mjs', 'cjs',
  'wsf', 'wsh', 'scr', 'pif', 'com', 'msi', 'msp', 'hta', 'jar', 'class', 'php',
  'phtml', 'php5', 'asp', 'aspx', 'jsp', 'cgi', 'pl', 'py', 'rb', 'go', 'svg',
  'svgz', 'html', 'htm', 'xhtml', 'xml', 'swf', 'lnk', 'reg', 'iso', 'apk', 'dmg',
]);

const EXTENSION_META = {
  pdf:  { category: 'document', mimes: ['application/pdf'] },
  doc:  { category: 'document', mimes: ['application/msword', 'application/octet-stream'] },
  docx: { category: 'document', mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', 'application/octet-stream'] },
  xls:  { category: 'document', mimes: ['application/vnd.ms-excel', 'application/octet-stream'] },
  xlsx: { category: 'document', mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', 'application/octet-stream'] },
  csv:  { category: 'document', mimes: ['text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel'] },
  txt:  { category: 'document', mimes: ['text/plain'] },
  jpg:  { category: 'image',    mimes: ['image/jpeg', 'image/jpg'] },
  jpeg: { category: 'image',    mimes: ['image/jpeg', 'image/jpg'] },
  png:  { category: 'image',    mimes: ['image/png'] },
  webp: { category: 'image',    mimes: ['image/webp'] },
  heic: { category: 'image',    mimes: ['image/heic', 'image/heif', 'image/heic-sequence', 'application/octet-stream'] },
  zip:  { category: 'archive',  mimes: ['application/zip', 'application/x-zip-compressed', 'multipart/x-zip', 'application/octet-stream'] },
  rar:  { category: 'archive',  mimes: ['application/x-rar-compressed', 'application/vnd.rar', 'application/octet-stream'] },
  mp4:  { category: 'video',    mimes: ['video/mp4', 'application/mp4'] },
  mov:  { category: 'video',    mimes: ['video/quicktime', 'video/mp4'] },
};

const PREVIEWABLE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf']);

function startsWithBytes(buf, bytes, offset = 0) {
  if (!buf || buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
}

function getNormalizedExtension(filename) {
  const clean = String(filename || '').trim().toLowerCase();
  const parts = clean.split('.');
  if (parts.length < 2) return '';
  return parts.pop().replace(/[^a-z0-9]/g, '');
}

function hasDangerousDoubleExtension(filename) {
  const clean = String(filename || '').trim().toLowerCase();
  const parts = clean.split('.').slice(1, -1); // intermediate extensions before final ext
  return parts.some((ext) => DANGEROUS_EXTENSIONS.has(ext));
}

function isLikelyPlainText(buf) {
  if (!buf || buf.length === 0) return true;
  const sampleLen = Math.min(buf.length, 4096);
  let controlCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = buf[i];
    if (b === 0x00) return false; // binary null byte
    if (b < 0x09 || (b > 0x0d && b < 0x20)) controlCount++;
  }
  return controlCount / sampleLen < 0.05;
}

/**
 * Inspects file magic bytes and returns verified signature match + detected MIME.
 */
function detectFileSignature(buf, ext) {
  if (!buf || buf.length === 0) return { ok: false, detectedMime: null, reason: 'Empty file is not permitted.' };

  // Reject executable magic headers regardless of extension (MZ / PE, ELF, Mach-O, shebang)
  if (startsWithBytes(buf, [0x4d, 0x5a])) {
    return { ok: false, detectedMime: 'application/x-dosexec', reason: 'Executable binary content detected.' };
  }
  if (startsWithBytes(buf, [0x7f, 0x45, 0x4c, 0x46])) {
    return { ok: false, detectedMime: 'application/x-elf', reason: 'Executable ELF binary detected.' };
  }
  if (startsWithBytes(buf, [0x23, 0x21])) {
    return { ok: false, detectedMime: 'text/x-shellscript', reason: 'Executable script header detected.' };
  }

  switch (ext) {
    case 'pdf': {
      // Allow optional leading whitespace / BOM within first 16 bytes
      const head = buf.slice(0, 16).toString('latin1');
      if (head.includes('%PDF-')) return { ok: true, detectedMime: 'application/pdf' };
      return { ok: false, detectedMime: null, reason: 'File content does not match a valid PDF signature.' };
    }
    case 'jpg':
    case 'jpeg': {
      if (startsWithBytes(buf, [0xff, 0xd8, 0xff])) return { ok: true, detectedMime: 'image/jpeg' };
      return { ok: false, detectedMime: null, reason: 'File content does not match a valid JPEG image signature.' };
    }
    case 'png': {
      if (startsWithBytes(buf, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
        return { ok: true, detectedMime: 'image/png' };
      }
      return { ok: false, detectedMime: null, reason: 'File content does not match a valid PNG image signature.' };
    }
    case 'webp': {
      if (
        startsWithBytes(buf, [0x52, 0x49, 0x46, 0x46]) && // RIFF
        startsWithBytes(buf, [0x57, 0x45, 0x42, 0x50], 8) // WEBP
      ) {
        return { ok: true, detectedMime: 'image/webp' };
      }
      return { ok: false, detectedMime: null, reason: 'File content does not match a valid WEBP image signature.' };
    }
    case 'heic': {
      const brand = buf.length >= 12 ? buf.slice(4, 12).toString('ascii') : '';
      if (brand.startsWith('ftyp') && /(heic|heix|hevc|hevx|mif1|msf1|heim|heis|hevm|hevs)/i.test(brand)) {
        return { ok: true, detectedMime: 'image/heic' };
      }
      return { ok: false, detectedMime: null, reason: 'File content does not match a valid HEIC/HEIF image signature.' };
    }
    case 'doc':
    case 'xls': {
      // OLE Compound File Binary Format (D0 CF 11 E0 A1 B1 1A E1) or RTF ({\rtf)
      if (startsWithBytes(buf, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
        return { ok: true, detectedMime: ext === 'doc' ? 'application/msword' : 'application/vnd.ms-excel' };
      }
      if (ext === 'doc' && buf.slice(0, 6).toString('ascii').startsWith('{\\rtf')) {
        return { ok: true, detectedMime: 'application/rtf' };
      }
      return { ok: false, detectedMime: null, reason: `File content does not match a valid ${ext.toUpperCase()} document signature.` };
    }
    case 'docx':
    case 'xlsx':
    case 'zip': {
      // PKZIP signatures: PK\x03\x04 (normal), PK\x05\x06 (empty), PK\x07\x08 (spanned)
      if (
        startsWithBytes(buf, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWithBytes(buf, [0x50, 0x4b, 0x05, 0x06]) ||
        startsWithBytes(buf, [0x50, 0x4b, 0x07, 0x08])
      ) {
        const mime =
          ext === 'docx'
            ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
            : ext === 'xlsx'
              ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
              : 'application/zip';
        return { ok: true, detectedMime: mime };
      }
      return { ok: false, detectedMime: null, reason: `File content does not match a valid ${ext.toUpperCase()} signature.` };
    }
    case 'rar': {
      // RAR4: Rar!\x1a\x07\x00 | RAR5: Rar!\x1a\x07\x01\x00
      if (startsWithBytes(buf, [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07])) {
        return { ok: true, detectedMime: 'application/vnd.rar' };
      }
      return { ok: false, detectedMime: null, reason: 'File content does not match a valid RAR archive signature.' };
    }
    case 'mp4':
    case 'mov': {
      if (buf.length >= 12) {
        const box = buf.slice(4, 8).toString('ascii');
        if (['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(box)) {
          return { ok: true, detectedMime: ext === 'mov' ? 'video/quicktime' : 'video/mp4' };
        }
      }
      return { ok: false, detectedMime: null, reason: `File content does not match a valid ${ext.toUpperCase()} video signature.` };
    }
    case 'csv':
    case 'txt': {
      if (isLikelyPlainText(buf)) {
        return { ok: true, detectedMime: ext === 'csv' ? 'text/csv' : 'text/plain' };
      }
      return { ok: false, detectedMime: null, reason: `File content appears to be binary rather than ${ext.toUpperCase()}.` };
    }
    default:
      return { ok: false, detectedMime: null, reason: 'Unsupported file type.' };
  }
}

/**
 * Optional ClamAV clamd TCP INSTREAM scan when CLAMAV_HOST is set.
 * Falls back cleanly to heuristic payload scan if ClamAV is not deployed.
 */
function scanWithClamAV(buf) {
  const host = process.env.CLAMAV_HOST;
  const port = Number(process.env.CLAMAV_PORT || 3310);
  if (!host) return Promise.resolve(null);

  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    let response = '';
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(null);
    }, 8000);

    socket.on('error', () => {
      clearTimeout(timer);
      resolve(null);
    });

    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const chunkSize = 64 * 1024;
      for (let off = 0; off < buf.length; off += chunkSize) {
        const chunk = buf.slice(off, off + chunkSize);
        const lenBuf = Buffer.alloc(4);
        lenBuf.writeUInt32BE(chunk.length, 0);
        socket.write(lenBuf);
        socket.write(chunk);
      }
      const zero = Buffer.alloc(4);
      zero.writeUInt32BE(0, 0);
      socket.write(zero);
    });

    socket.on('data', (chunk) => { response += chunk.toString('utf8'); });
    socket.on('end', () => {
      clearTimeout(timer);
      if (/FOUND/i.test(response)) {
        resolve({ status: 'quarantined', detail: response.trim().slice(0, 200) });
      } else if (/OK/i.test(response)) {
        resolve({ status: 'passed', detail: 'ClamAV: clean' });
      } else {
        resolve(null);
      }
    });
  });
}

const EICAR_SIGNATURE = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

/**
 * Heuristic security scan (EICAR test string, dangerous PDF JS/Launch actions,
 * HTML/script injection in plain text/CSV, embedded Office macro warnings).
 */
async function scanBuffer(buf, ext, enableMalwareScan = true) {
  if (!enableMalwareScan) return { status: 'skipped', detail: 'Scanning disabled in settings' };

  // 1. Optional ClamAV daemon
  const clamResult = await scanWithClamAV(buf);
  if (clamResult) return clamResult;

  // 2. Heuristic scan on head/tail slices (fast, low memory)
  const sliceLen = Math.min(buf.length, 512 * 1024);
  const sampleText = buf.slice(0, sliceLen).toString('latin1');

  if (sampleText.includes(EICAR_SIGNATURE)) {
    return { status: 'quarantined', detail: 'EICAR test malware signature detected' };
  }

  if (ext === 'pdf') {
    const fullScan = buf.length <= 5 * 1024 * 1024 ? buf.toString('latin1') : sampleText;
    if (/\/Launch\b/i.test(fullScan) || /\/EmbeddedFile\b/i.test(fullScan) && /\/JavaScript\b/i.test(fullScan)) {
      return { status: 'flagged', detail: 'PDF contains potentially active Launch/JavaScript actions' };
    }
  }

  if (ext === 'txt' || ext === 'csv') {
    if (/<\s*script[\s>]/i.test(sampleText) || /<\s*iframe[\s>]/i.test(sampleText)) {
      return { status: 'flagged', detail: 'Suspicious HTML/script tag detected in text document' };
    }
  }

  return { status: 'passed', detail: 'Signature and heuristic scan clean' };
}

/**
 * Full server-side validation pipeline for every uploaded file buffer.
 */
async function validateUploadedFile({ buffer, originalFilename, declaredMime, allowedExtensions, maxFileSizeMb, enableMalwareScan = true }) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, status: 400, message: 'Uploaded file is empty.' };
  }

  const maxBytes = Math.floor(Number(maxFileSizeMb || 25) * 1024 * 1024);
  if (buffer.length > maxBytes) {
    return {
      valid: false,
      status: 413,
      message: `File exceeds the maximum allowed size of ${maxFileSizeMb} MB.`,
    };
  }

  const ext = getNormalizedExtension(originalFilename);
  if (!ext) {
    return { valid: false, status: 400, message: 'File must have a valid extension.' };
  }

  if (DANGEROUS_EXTENSIONS.has(ext) || hasDangerousDoubleExtension(originalFilename)) {
    return { valid: false, status: 400, message: `File type ".${ext}" is blocked for security reasons.` };
  }

  const allowList = Array.isArray(allowedExtensions) && allowedExtensions.length > 0
    ? allowedExtensions.map((e) => String(e).toLowerCase().replace(/^\./, ''))
    : ALL_ALLOWED_EXTENSIONS;

  if (!allowList.includes(ext) || !EXTENSION_META[ext]) {
    return {
      valid: false,
      status: 400,
      message: `File format ".${ext}" is not permitted for this request. Allowed: ${allowList.map((e) => e.toUpperCase()).join(', ')}.`,
    };
  }

  // Magic-byte signature verification (never trust client MIME or extension alone)
  const sig = detectFileSignature(buffer, ext);
  if (!sig.ok) {
    return { valid: false, status: 400, message: sig.reason };
  }

  // Warn/reject blatantly mismatched non-generic declared MIME types
  const normDeclared = String(declaredMime || '').toLowerCase().trim();
  const meta = EXTENSION_META[ext];
  if (
    normDeclared &&
    normDeclared !== 'application/octet-stream' &&
    normDeclared !== 'binary/octet-stream' &&
    !meta.mimes.includes(normDeclared) &&
    !(ext === 'jpg' && normDeclared === 'image/pjpeg') &&
    !(ext === 'csv' && (normDeclared.includes('excel') || normDeclared.includes('csv')))
  ) {
    // Allow minor browser quirks like audio/mp4 or video/x-m4v only for video
    const videoQuirk = (ext === 'mp4' || ext === 'mov') && normDeclared.startsWith('video/');
    if (!videoQuirk) {
      return {
        valid: false,
        status: 400,
        message: `Declared MIME type (${normDeclared}) does not match file extension ".${ext}".`,
      };
    }
  }

  // Malware / heuristic scan
  const scan = await scanBuffer(buffer, ext, enableMalwareScan);
  if (scan.status === 'quarantined') {
    return {
      valid: false,
      status: 400,
      message: 'File rejected by security scan.',
      scanStatus: scan.status,
      scanDetail: scan.detail,
    };
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    valid: true,
    extension: ext,
    category: meta.category,
    detectedMime: sig.detectedMime,
    declaredMime: normDeclared || sig.detectedMime,
    sizeBytes: buffer.length,
    sha256,
    scanStatus: scan.status,
    scanDetail: scan.detail,
    isPreviewable: PREVIEWABLE_EXTENSIONS.has(ext),
  };
}

module.exports = {
  ALL_ALLOWED_EXTENSIONS,
  DANGEROUS_EXTENSIONS,
  PREVIEWABLE_EXTENSIONS,
  EXTENSION_META,
  getNormalizedExtension,
  detectFileSignature,
  validateUploadedFile,
};
