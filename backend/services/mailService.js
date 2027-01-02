const { Resend } = require('resend');
const { getActiveBrand, applyBrandToText } = require('./tenantBrandContext');

let _defaultClient = null;
let _snnxClient = null;
let _snnxKeyUsed = null;

const getClientForBrand = (brand) => {
  const isSnnx = Boolean(
    brand && !brand.isPrimary && (
      String(brand.tenant_key || '').toLowerCase() === 'shiv_novelty_nx' ||
      /shiv\s*novelty/i.test(String(brand.shortName || brand.name || ''))
    )
  );

  if (isSnnx && process.env.SNNX_RESEND_API_KEY) {
    if (!_snnxClient || _snnxKeyUsed !== process.env.SNNX_RESEND_API_KEY) {
      _snnxKeyUsed = process.env.SNNX_RESEND_API_KEY;
      _snnxClient = new Resend(_snnxKeyUsed);
    }
    return { client: _snnxClient, keySource: 'SNNX_RESEND_API_KEY', isDedicated: true };
  }

  if (process.env.RESEND_API_KEY) {
    if (!_defaultClient) _defaultClient = new Resend(process.env.RESEND_API_KEY);
    return { client: _defaultClient, keySource: 'RESEND_API_KEY', isDedicated: false };
  }

  return { client: null, keySource: null, isDedicated: false };
};

// Lazy-load monitor to avoid circular deps
const emitMailEvent = (level, to, subject, detail) => {
  try {
    const mon = require('../monitor');
    const ev = mon.recordActivity({
      type:   'email',
      label:  'Email ' + (level === 'success' ? 'Sent' : level === 'skip' ? 'Skipped' : 'Failed'),
      detail: `To: ${to} | ${subject}`,
      level:  level === 'success' ? 'success' : level === 'skip' ? 'info' : 'error',
      meta:   { to, subject, ...(detail ? { detail } : {}) },
    });
    const rt = require('../realtime');
    const io = rt && rt.get?.();
    if (io) io.of('/monitor').emit('activity', ev);
  } catch (_) {}
};

/**
 * Send an HTML email via Resend (HTTPS API — works on Render free tier).
 * Supports strict tenant-isolated credentials for Shiv Novelty NX via:
 *   - SNNX_RESEND_API_KEY (optional dedicated Resend account)
 *   - SNNX_EMAIL_FROM     (e.g. "Shiv Novelty NX <noreply@shivnoveltynx.in>")
 *   - SNNX_REPLY_TO       (defaults to "support@shivnoveltynx.in")
 * Leaves Shri Ram Clothings (primary tenant) 100% unchanged.
 */
const sendMail = async (to, subject, html, attachments = [], opts = {}) => {
  const brand = opts?.brand || getActiveBrand();
  const isNonPrimary = Boolean(brand && !brand.isPrimary);
  const finalSubject = applyBrandToText(subject, brand);
  const finalHtml = applyBrandToText(html, brand);

  const { client, keySource, isDedicated } = getClientForBrand(brand);

  if (!client) {
    console.log(`[Mail skipped – no Resend API key configured] To: ${to} | Subject: ${finalSubject}`);
    emitMailEvent('skip', to, finalSubject);
    return false;
  }

  try {
    const rawPrimaryFrom = process.env.EMAIL_FROM || 'Shri Ram Clothings <noreply@shriramclothings.in>';
    const primaryMatch = rawPrimaryFrom.match(/<([^>]+)>/);
    const primaryAddr = primaryMatch ? primaryMatch[1].trim() : rawPrimaryFrom.trim();

    let from = rawPrimaryFrom;
    let replyTo = opts?.replyTo || undefined;

    if (isNonPrimary) {
      const snnxFromEnv = (process.env.SNNX_EMAIL_FROM || '').trim();
      if (snnxFromEnv) {
        from = snnxFromEnv;
      } else if (isDedicated) {
        // Dedicated Resend account defaults to Shiv Novelty NX verified domain
        from = `${brand.shortName} <noreply@shivnoveltynx.in>`;
      } else {
        // Shared fallback uses primary verified sender address with SNNX display name
        from = `${brand.shortName} <${primaryAddr}>`;
      }
      replyTo = opts?.replyTo || (process.env.SNNX_REPLY_TO || '').trim() || brand.email || 'support@shivnoveltynx.in';
    }

    const payload = { from, to, subject: finalSubject, html: finalHtml };
    if (replyTo) payload.replyTo = replyTo;

    if (Array.isArray(attachments) && attachments.length > 0) {
      payload.attachments = attachments.map((att) => ({
        filename: att.filename || 'attachment.pdf',
        content: Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content),
        ...(att.contentType ? { contentType: att.contentType } : {}),
      }));
    }

    const { data, error } = await client.emails.send(payload);

    if (error) {
      console.error(`[Mail error via ${keySource}] To: ${to} | From: ${from} | Subject: ${finalSubject} | ${error.message}`);
      emitMailEvent('error', to, finalSubject, error.message);
      return false;
    }

    console.log(`[Mail sent via ${keySource}] id: ${data?.id} | From: ${from} | To: ${to} | Subject: ${finalSubject}`);
    emitMailEvent('success', to, finalSubject, `id:${data?.id}`);
    return true;
  } catch (err) {
    console.error(`[Mail error via ${keySource}] To: ${to} | Subject: ${finalSubject} | ${err.message}`);
    emitMailEvent('error', to, finalSubject, err.message);
    return false;
  }
};

/**
 * Test the mail configuration on server startup.
 */
const testMailConfig = async () => {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Mail] RESEND_API_KEY not configured – primary email notifications disabled.');
  } else {
    console.log('[Mail] Primary Resend client initialised ✓');
  }
  if (process.env.SNNX_RESEND_API_KEY) {
    console.log(`[Mail] Shiv Novelty NX dedicated Resend client initialised ✓ (from: ${process.env.SNNX_EMAIL_FROM || 'Shiv Novelty NX <noreply@shivnoveltynx.in>'})`);
  } else if (process.env.RESEND_API_KEY) {
    console.log('[Mail] Shiv Novelty NX using centralized Resend fallback with Reply-To isolation.');
  }
};

module.exports = { sendMail, testMailConfig };
