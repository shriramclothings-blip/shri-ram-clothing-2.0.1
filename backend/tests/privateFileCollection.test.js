'use strict';

/**
 * Automated unit & security tests for Private File Collection & Customer Document Transfer.
 * Run: node backend/tests/privateFileCollection.test.js
 */

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'pfc-unit-test-secret-only-not-for-prod';

const sec = require('../utils/privateFileSecurity');
const val = require('../utils/fileValidator');
const { buildZipBuffer } = require('../utils/zipBuilder');
const store = require('../services/privateFileStorageService');

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

async function run() {
  console.log('Running Private File Collection unit & security tests...\n');

  // ── 1. Cryptographic Token & Encryption Tests ──────────────────────────────
  await test('CSPRNG tokens are unique and URL-safe', () => {
    const t1 = sec.generateAccessToken();
    const t2 = sec.generateAccessToken();
    assert.notStrictEqual(t1, t2);
    assert.strictEqual(sec.isValidTokenFormat(t1), true);
    assert.strictEqual(sec.isValidTokenFormat('../etc/passwd'), false);
    assert.strictEqual(sec.isValidTokenFormat('short'), false);
    assert.strictEqual(sec.isValidTokenFormat('a'.repeat(200)), false);
  });

  await test('Token hashing & timing-safe comparison', () => {
    const t1 = sec.generateAccessToken();
    const t2 = sec.generateAccessToken();
    const h1 = sec.hashToken(t1);
    assert.strictEqual(h1.length, 64);
    assert.strictEqual(sec.safeEqual(h1, sec.hashToken(t1)), true);
    assert.strictEqual(sec.safeEqual(h1, sec.hashToken(t2)), false);
  });

  await test('AES-256-GCM token encryption roundtrip & tamper rejection', () => {
    const raw = sec.generateAccessToken();
    const enc = sec.encryptToken(raw);
    assert.notStrictEqual(enc, raw);
    assert.strictEqual(sec.decryptToken(enc), raw);
    const tampered = enc.slice(0, -3) + 'AAA';
    assert.strictEqual(sec.decryptToken(tampered), null);
  });

  // ── 2. Signed Temporary Download/Preview URL Tests ─────────────────────────
  await test('HMAC signed URLs validate properly and block tampering/expiry', () => {
    const sig = sec.signFileAccess({ fileId: 'file-1', requestId: 'req-1', disposition: 'inline', ttlSeconds: 120 });
    assert.strictEqual(
      sec.verifyFileAccess({ fileId: 'file-1', requestId: 'req-1', disposition: 'inline', exp: sig.exp, sig: sig.sig }).valid,
      true
    );
    assert.strictEqual(
      sec.verifyFileAccess({ fileId: 'file-2', requestId: 'req-1', disposition: 'inline', exp: sig.exp, sig: sig.sig }).valid,
      false
    );
    assert.strictEqual(
      sec.verifyFileAccess({ fileId: 'file-1', requestId: 'req-2', disposition: 'inline', exp: sig.exp, sig: sig.sig }).valid,
      false
    );
    assert.strictEqual(
      sec.verifyFileAccess({ fileId: 'file-1', requestId: 'req-1', disposition: 'attachment', exp: sig.exp, sig: sig.sig }).valid,
      false
    );
    assert.strictEqual(
      sec.verifyFileAccess({ fileId: 'file-1', requestId: 'req-1', disposition: 'inline', exp: 1000, sig: sig.sig }).valid,
      false
    );
  });

  // ── 3. Scoped Password Session JWT Tests ───────────────────────────────────
  await test('Password session JWT is strictly scoped to one request and token hash', () => {
    const h1 = sec.hashToken(sec.generateAccessToken());
    const h2 = sec.hashToken(sec.generateAccessToken());
    const sess = sec.issueCustomerSession('req-A', h1, 60);
    assert.strictEqual(sec.verifyCustomerSession(sess, 'req-A', h1), true);
    assert.strictEqual(sec.verifyCustomerSession(sess, 'req-B', h1), false);
    assert.strictEqual(sec.verifyCustomerSession(sess, 'req-A', h2), false);
  });

  // ── 4. Header & Filename Sanitization ──────────────────────────────────────
  await test('Content-Disposition strips CRLF and path traversal characters', () => {
    const cd = sec.buildContentDisposition('attachment', '../../evil"\r\nX-Injected: 1.pdf');
    assert.strictEqual(cd.includes('\r'), false);
    assert.strictEqual(cd.includes('\n'), false);
    assert.strictEqual(cd.includes('..'), false);
  });

  // ── 5. Server-Side File Validation (Magic Bytes, MIME, Security) ───────────
  const pdfBuf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n');
  const jpgBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  const pngBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  const webpBuf = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const heicBuf = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]);
  const zipBuf = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
  const docBuf = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
  const rarBuf = Buffer.from([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00]);
  const mp4Buf = Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
  const exeSpoof = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
  const eicarBuf = Buffer.from('%PDF-1.4\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');

  await test('Accepts all supported valid file formats by magic bytes', async () => {
    const cases = [
      [pdfBuf, 'invoice.pdf', 'application/pdf'],
      [docBuf, 'letter.doc', 'application/msword'],
      [zipBuf, 'contract.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      [docBuf, 'ledger.xls', 'application/vnd.ms-excel'],
      [zipBuf, 'sheet.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
      [Buffer.from('id,amount\n1,500\n'), 'data.csv', 'text/csv'],
      [Buffer.from('Plain text note'), 'note.txt', 'text/plain'],
      [jpgBuf, 'photo.jpg', 'image/jpeg'],
      [jpgBuf, 'photo.jpeg', 'image/jpeg'],
      [pngBuf, 'shot.png', 'image/png'],
      [webpBuf, 'img.webp', 'image/webp'],
      [heicBuf, 'iphone.heic', 'image/heic'],
      [zipBuf, 'bundle.zip', 'application/zip'],
      [rarBuf, 'archive.rar', 'application/vnd.rar'],
      [mp4Buf, 'unboxing.mp4', 'video/mp4'],
      [mp4Buf, 'clip.mov', 'video/quicktime'],
    ];
    for (const [buffer, originalFilename, declaredMime] of cases) {
      const r = await val.validateUploadedFile({ buffer, originalFilename, declaredMime, maxFileSizeMb: 10 });
      assert.strictEqual(r.valid, true, `Expected valid for ${originalFilename}: ${r.message}`);
    }
  });

  await test('Rejects spoofed EXE, fake PDF, double ext, dangerous exts, EICAR, oversized, MIME mismatch', async () => {
    assert.strictEqual((await val.validateUploadedFile({ buffer: exeSpoof, originalFilename: 'bill.pdf', declaredMime: 'application/pdf', maxFileSizeMb: 5 })).valid, false);
    assert.strictEqual((await val.validateUploadedFile({ buffer: Buffer.from('not really a pdf'), originalFilename: 'fake.pdf', declaredMime: 'application/pdf', maxFileSizeMb: 5 })).valid, false);
    assert.strictEqual((await val.validateUploadedFile({ buffer: jpgBuf, originalFilename: 'shell.php.jpg', declaredMime: 'image/jpeg', maxFileSizeMb: 5 })).valid, false);
    assert.strictEqual((await val.validateUploadedFile({ buffer: Buffer.from('<svg></svg>'), originalFilename: 'img.svg', declaredMime: 'image/svg+xml', maxFileSizeMb: 5 })).valid, false);
    assert.strictEqual((await val.validateUploadedFile({ buffer: Buffer.from('<html></html>'), originalFilename: 'x.html', declaredMime: 'text/html', maxFileSizeMb: 5 })).valid, false);
    assert.strictEqual((await val.validateUploadedFile({ buffer: Buffer.from('echo hi'), originalFilename: 'run.exe', declaredMime: 'application/octet-stream', maxFileSizeMb: 5 })).valid, false);
    assert.strictEqual((await val.validateUploadedFile({ buffer: eicarBuf, originalFilename: 'virus.pdf', declaredMime: 'application/pdf', maxFileSizeMb: 5 })).valid, false);
    assert.strictEqual((await val.validateUploadedFile({ buffer: Buffer.alloc(2 * 1024 * 1024, 0x20), originalFilename: 'big.txt', declaredMime: 'text/plain', maxFileSizeMb: 1 })).valid, false);
    assert.strictEqual((await val.validateUploadedFile({ buffer: jpgBuf, originalFilename: 'photo.jpg', declaredMime: 'application/pdf', maxFileSizeMb: 5 })).valid, false);
  });

  await test('Flags suspicious script content inside plain text', async () => {
    const r = await val.validateUploadedFile({ buffer: Buffer.from('<script>alert(1)</script>'), originalFilename: 'note.txt', declaredMime: 'text/plain', maxFileSizeMb: 1 });
    assert.strictEqual(r.valid, true);
    assert.strictEqual(r.scanStatus, 'flagged');
  });

  // ── 6. Private Storage Isolation & Path Traversal ──────────────────────────
  await test('Private storage blocks path traversal and roundtrips files outside public /uploads', async () => {
    assert.throws(() => store.getSafeLocalPath('../../server.js'));
    assert.strictEqual(store.PRIVATE_STORAGE_ROOT.includes(`${path.sep}uploads`), false);
    const reqId = '00000000-0000-0000-0000-000000000099';
    const saved = await store.storePrivateFile({ buffer: pdfBuf, requestId: reqId, extension: 'pdf', category: 'document', preference: 'local_private' });
    const readBack = await store.readPrivateFileBuffer(saved);
    assert.strictEqual(readBack.equals(pdfBuf), true);
    await store.deletePrivateFileObject(saved);
    const dir = path.join(store.PRIVATE_STORAGE_ROOT, reqId);
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  });

  // ── 7. Zero-Dependency PKZIP Archive Builder ───────────────────────────────
  await test('ZIP builder creates valid PKZIP archive with duplicate deduplication', () => {
    const buf = buildZipBuffer([
      { name: 'Batch_1/invoice.pdf', data: pdfBuf },
      { name: 'Batch_1/invoice.pdf', data: Buffer.from('%PDF-1.7 second copy') },
      { name: 'Batch_1/notes.txt', data: Buffer.from('Shri Ram Clothings test '.repeat(30)) },
    ]);
    assert.strictEqual(buf.readUInt32LE(0), 0x04034b50);
    const outPath = path.join(os.tmpdir(), 'pfc_verify_test.zip');
    fs.writeFileSync(outPath, buf);
    assert.ok(fs.statSync(outPath).size > 100);
  });

  // ── 8. Module load check (controllers & routes load cleanly) ───────────────
  await test('Backend controllers and routes export cleanly', () => {
    const routes = require('../routes/privateFiles');
    assert.ok(routes.adminRouter && routes.publicRouter && routes.streamRouter);
  });

  // ── 9. Migration SQL parser check ──────────────────────────────────────────
  await test('Migration SQL splits cleanly into all 32 statements', () => {
    const { splitSqlStatements } = require('../services/privateFileMigration');
    const sql = fs.readFileSync(path.join(__dirname, '..', 'migrations', 'add_private_file_collection.sql'), 'utf8');
    const stmts = splitSqlStatements(sql);
    assert.strictEqual(stmts.length, 32, `Expected 32 statements, got ${stmts.length}`);
  });

  // ── 10. Expired signed stream rejected with 403 before DB lookup ───────────
  await test('streamSignedFile rejects expired signed URLs immediately with 403', async () => {
    const { streamSignedFile } = require('../controllers/privateFilePublicController');
    let statusCode = 0;
    let body = null;
    await streamSignedFile(
      { params: { fileId: '00000000-0000-0000-0000-000000000000' }, query: { exp: '1', sig: 'bad', disposition: 'attachment' } },
      { status(c) { statusCode = c; return this; }, json(b) { body = b; return this; } }
    );
    assert.strictEqual(statusCode, 403);
    assert.match(body?.message || '', /expired/i);
  });

  // ── 11. Email template rendering & XSS escaping ────────────────────────────
  await test('Email template renders cleanly and escapes untrusted HTML', () => {
    const { buildPrivateFileRequestEmail } = require('../services/privateFileEmailTemplates');
    const out = buildPrivateFileRequestEmail({
      customerName: 'Aarav <script>alert(1)</script>',
      title: 'Payment Verification',
      requestCode: 'PFC-20261229-TEST01',
      orderRefId: 'SRC-1001',
      instructions: 'Please upload clear screenshots.',
      requirements: [
        { label: 'Payment screenshot', description: 'Show UPI ref', is_required: true },
        { label: 'Bank statement', is_required: false },
      ],
      uploadUrl: 'https://shriramclothings.in/upload/sampletoken1234567890abcdef',
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      maxFiles: 6,
      maxFileSizeMb: 20,
      passwordProtected: true,
      isAdditional: true,
      reason: 'Previous image was blurry.',
    });
    assert.match(out.subject, /Additional Documents Required/i);
    assert.match(out.html, /shriramclothings\.in\/upload\/sampletoken1234567890abcdef/);
    assert.match(out.html, /Password Protected Link/i);
    assert.match(out.html, /Previous image was blurry/i);
    assert.strictEqual(out.html.includes('<script>alert(1)</script>'), false);
    assert.ok(out.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  });

  console.log(`\n✅ All ${passed} automated tests passed!`);
}

run().catch((err) => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});
