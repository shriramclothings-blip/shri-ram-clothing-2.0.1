const { Resend } = require('resend');
const { getActiveBrand, applyBrandToText } = require('./tenantBrandContext');

let _client = null;

const getClient = () => {
  if (_client) return _client;
  _client = new Resend(process.env.RESEND_API_KEY);
  return _client;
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
      meta:   { to, subject },
    });
    const io = require('./realtime') && require('../realtime').get?.();
    if (io) io.of('/monitor').emit('activity', ev);
  } catch (_) {}
};

/**
 * Send an HTML email via Resend (HTTPS API — works on Render free tier).
 * Returns true on success, false on failure.
 * Silently skips if RESEND_API_KEY is not configured.
 */
const sendMail = async (to, subject, html, attachments = [], opts = {}) => {
  const brand = opts?.brand || getActiveBrand();
  const finalSubject = applyBrandToText(subject, brand);
  const finalHtml = applyBrandToText(html, brand);

  if (!process.env.RESEND_API_KEY) {
    console.log(`[Mail skipped – RESEND_API_KEY not configured] To: ${to} | Subject: ${finalSubject}`);
    emitMailEvent('skip', to, finalSubject);
    return false;
  }

  try {
    const rawFrom = process.env.EMAIL_FROM || 'Shri Ram Clothings <noreply@shriramclothings.in>';
    const addrMatch = rawFrom.match(/<([^>]+)>/);
    const senderAddr = addrMatch ? addrMatch[1].trim() : rawFrom.trim();
    const from = (brand && !brand.isPrimary)
      ? `${brand.shortName} <${senderAddr}>`
      : rawFrom;

    const payload = { from, to, subject: finalSubject, html: finalHtml };
    if (Array.isArray(attachments) && attachments.length > 0) {
      payload.attachments = attachments.map((att) => ({
        filename: att.filename || 'attachment.pdf',
        content: Buffer.isBuffer(att.content) ? att.content : Buffer.from(att.content),
        ...(att.contentType ? { contentType: att.contentType } : {}),
      }));
    }

    const { data, error } = await getClient().emails.send(payload);

    if (error) {
      console.error(`[Mail error] To: ${to} | Subject: ${finalSubject} | ${error.message}`);
      emitMailEvent('error', to, finalSubject, error.message);
      return false;
    }

    console.log(`[Mail sent] id: ${data?.id} | To: ${to} | Subject: ${finalSubject}`);
    emitMailEvent('success', to, finalSubject, `id:${data?.id}`);
    return true;
  } catch (err) {
    console.error(`[Mail error] To: ${to} | Subject: ${finalSubject} | ${err.message}`);
    emitMailEvent('error', to, finalSubject, err.message);
    return false;
  }
};

/**
 * Test the mail configuration on server startup.
 */
const testMailConfig = async () => {
  if (!process.env.RESEND_API_KEY) {
    console.warn('[Mail] RESEND_API_KEY not configured – email notifications disabled.');
    return;
  }
  console.log('[Mail] Resend client initialised ✓');
};

module.exports = { sendMail, testMailConfig };
