'use strict';

const assert = require('assert');
const crypto = require('crypto');
const core = require('../services/youpiPgCore');

async function runTests() {
  // 1. Paise & Rupees conversion (zero float drift)
  assert.strictEqual(core.toPaise('499.00'), 49900n);
  assert.strictEqual(core.toPaise(1499.5), 149950n);
  assert.strictEqual(core.toPaise('₹1,250.75'), 125075n);
  assert.strictEqual(core.toRupeesString(49900n), '499.00');
  assert.strictEqual(core.toRupeesString(149950n), '1499.50');
  assert.throws(() => core.toPaise(0));
  assert.throws(() => core.toPaise(-5));

  // 2. VPA validation & UPI URI builders
  assert.strictEqual(core.isValidVpa('shriramclothings@okaxis'), true);
  assert.strictEqual(core.isValidVpa('store.99@ybl'), true);
  assert.strictEqual(core.isValidVpa('invalid-vpa'), false);
  const uri = core.buildUpiUri({
    payeeVpa: 'shriramclothings@okaxis',
    payeeName: 'Shri Ram Clothings',
    amountPaise: 149900n,
    transactionRef: 'SRC12345',
    mcc: '5651',
  });
  assert.ok(uri.startsWith('upi://pay?'));
  assert.ok(uri.includes('pa=shriramclothings%40okaxis'));
  assert.ok(uri.includes('am=1499.00'));
  assert.ok(uri.includes('mc=5651'));

  const intentUri = core.buildUpiIntentUri({
    payeeVpa: 'shriramclothings@okaxis',
    payeeName: 'Shri Ram Clothings',
    amountPaise: 149900n,
    transactionRef: 'SRC12345',
    packageName: 'com.google.android.apps.nbu.paisa.user',
  });
  assert.ok(intentUri.startsWith('intent://pay?'));
  assert.ok(intentUri.includes('package=com.google.android.apps.nbu.paisa.user;end'));

  const standStatic = core.buildStandUpiUri({ payeeVpa: 'shriramclothings@okaxis', payeeName: 'Shri Ram Clothings' });
  assert.ok(standStatic.includes('mode=02'));
  assert.ok(!standStatic.includes('am='));
  const standDynamic = core.buildStandUpiUri({ payeeVpa: 'shriramclothings@okaxis', payeeName: 'Shri Ram Clothings', amountPaise: 250000n });
  assert.ok(standDynamic.includes('mode=04'));
  assert.ok(standDynamic.includes('am=2500.00'));

  // 3. Bank SMS parser (credit vs debit vs balance filtering)
  const sms1 = core.parseBankSms({
    text: 'Rs. 1,499.00 credited to A/c XX4321 by UPI Ref No 432198765432 from buyer@ybl. Avl Bal Rs. 99,999.00',
  });
  assert.ok(sms1);
  assert.strictEqual(sms1.amountPaise, 149900n);
  assert.strictEqual(sms1.bankReferenceNumber, '432198765432');
  assert.strictEqual(sms1.senderVpa, 'buyer@ybl');

  const sms2 = core.parseBankSms({
    text: 'Your HDFC Bank A/c is credited with INR 750.50 on 30-12-26. UPI/CR/998877665544/RAHUL. Bal: INR 15000.00',
  });
  assert.ok(sms2);
  assert.strictEqual(sms2.amountPaise, 75050n);
  assert.strictEqual(sms2.bankReferenceNumber, '998877665544');

  const debit = core.parseBankSms({ text: 'Rs. 500.00 debited from A/c XX4321. Ref 111222333444' });
  assert.strictEqual(debit, null);

  // 4. Bank Statement CSV parser (HDFC format)
  const csv = [
    'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
    '30/12/2026,UPI-BUYER-buyer@ybl-HDFC-432198765432-ORDER,432198765432,30/12/2026,,1499.00,25000.00',
    '30/12/2026,UPI-VENDOR-shop@icici-ICIC-123456789012-PAY,123456789012,30/12/2026,500.00,,24500.00',
  ].join('\n');
  const parsedCsv = core.parseStatementCsv(csv);
  assert.strictEqual(parsedCsv.error, undefined);
  assert.strictEqual(parsedCsv.lines.length, 2);
  assert.strictEqual(parsedCsv.lines[0].direction, 'CREDIT');
  assert.strictEqual(parsedCsv.lines[0].amountPaise, 149900);
  assert.strictEqual(parsedCsv.lines[0].utr, '432198765432');
  assert.strictEqual(parsedCsv.lines[1].direction, 'DEBIT');

  // 5. Webhook HMAC-SHA256 V1 & V2 verification
  const raw = Buffer.from(JSON.stringify({ event: 'RECONCILED', amount: '1499.00' }));
  const secret = 'shriram-webhook-secret';
  const ts = String(Date.now());
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(raw).digest('hex');
  const sigV2 = 'sha256=' + crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(ts + '.'), raw])).digest('hex');
  assert.strictEqual(core.verifyWebhookSignatures({ rawBodyBuffer: raw, secret, signature: sig, signatureV2: sigV2, timestamp: ts }).ok, true);
  assert.strictEqual(core.verifyWebhookSignatures({ rawBodyBuffer: raw, secret, signature: 'sha256=bad' }).ok, false);
  assert.strictEqual(core.verifyWebhookSignatures({ rawBodyBuffer: raw, secret, signature: sig, signatureV2: 'sha256=bad', timestamp: ts }).ok, false);

  // 6. Pure vector SVG QR generation
  const svg = await core.buildQrSvg(uri);
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('</svg>'));

  // 7. UTR validation & cluster hash determinism
  assert.strictEqual(core.isValidUtr('432198765432'), true);
  assert.strictEqual(core.isValidUtr('12'), false);
  const h1 = core.computeClusterHash({ vpa: 'a@ybl', amountPaise: 100n, utr: '123456789012', observedAt: new Date(1000) });
  const h2 = core.computeClusterHash({ vpa: 'A@YBL', amountPaise: 100n, utr: '123456789012', observedAt: new Date(2000) });
  assert.strictEqual(h1, h2);

  console.log('✅ ALL 7 YOUPI-PG CORE UNIT TEST GROUPS PASSED!');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
