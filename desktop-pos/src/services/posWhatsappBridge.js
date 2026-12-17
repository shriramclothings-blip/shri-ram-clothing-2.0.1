import { api } from './api';

export function hasLocalDeviceWhatsapp() {
  return Boolean(typeof window !== 'undefined' && window.posDesktop?.whatsapp);
}

export async function getUnifiedWhatsappStatus() {
  const [serverRes, localStatus] = await Promise.all([
    api.get('/pos/whatsapp/status'),
    hasLocalDeviceWhatsapp() ? window.posDesktop.whatsapp.getStatus().catch(() => null) : Promise.resolve(null),
  ]);

  const srv = serverRes.data || {};
  const prefs = srv.preferences || { wa_mode: 'auto_fallback', wa_auto_send_invoice: false };
  const sysWa = srv.system_whatsapp || { name: 'default', status: 'disconnected', phoneNumber: null };

  // Prefer on-device Electron Baileys 7.2.3 session (persisted in userData/wa-device-auth)
  const devWa = localStatus
    ? {
        ...srv.device_whatsapp,
        ...localStatus,
        name: srv.device_instance_name || 'device-local',
      }
    : srv.device_whatsapp || { status: 'disconnected', phoneNumber: null, qrCode: null };

  const devConnected = devWa.status === 'connected';
  const sysConnected = sysWa.status === 'connected';

  const effectiveReady =
    prefs.wa_mode === 'device_own'
      ? devConnected
      : prefs.wa_mode === 'system_default'
      ? sysConnected
      : devConnected || sysConnected;

  return {
    ...srv,
    device_whatsapp: devWa,
    system_whatsapp: sysWa,
    preferences: prefs,
    local_engine_active: Boolean(localStatus),
    effective_ready: effectiveReady,
  };
}

export async function connectLocalOrServerWhatsapp({ fresh = false } = {}) {
  if (hasLocalDeviceWhatsapp()) {
    return fresh ? window.posDesktop.whatsapp.reset() : window.posDesktop.whatsapp.connect({ fresh: false });
  }
  const url = fresh ? '/pos/whatsapp/device/reset' : '/pos/whatsapp/device/connect';
  const res = await api.post(url);
  return res.data?.instance || res.data;
}

export async function disconnectLocalOrServerWhatsapp() {
  if (hasLocalDeviceWhatsapp()) {
    return window.posDesktop.whatsapp.disconnect();
  }
  const res = await api.post('/pos/whatsapp/device/disconnect');
  return res.data;
}

async function safeRecordLog(payload) {
  try {
    await api.post('/pos/whatsapp/logs/record', payload);
  } catch (_) {}
}

export async function sendUnifiedTestMessage({ phone, mode = 'auto_fallback', message = '' }) {
  const cleanPhone = String(phone || '').trim();
  const cleanMsg =
    String(message || '').trim() ||
    `✅ *Shri Ram Clothings POS — WhatsApp Test*\nMode: *${mode}*\nStatus: Connected & ready for Invoice PDFs!\n🕒 ${new Date().toLocaleString('en-IN')}`;

  if (hasLocalDeviceWhatsapp() && mode !== 'system_default') {
    const localSt = await window.posDesktop.whatsapp.getStatus().catch(() => null);
    if (localSt?.status === 'connected') {
      try {
        const res = await window.posDesktop.whatsapp.sendText({ phone: cleanPhone, message: cleanMsg });
        await safeRecordLog({
          message_type: 'pos_connectivity_test',
          recipient_phone: res.recipient || cleanPhone,
          message_content: cleanMsg,
          status: 'sent',
          whatsapp_message_id: res.messageId,
          sender_phone: res.senderPhone,
          metadata: { modeUsed: 'device_own', engine: 'electron_local_baileys' },
        });
        return {
          success: true,
          message: `Test sent from this POS Device (+${res.senderPhone || 'Local POS'})`,
          data: res,
        };
      } catch (err) {
        await safeRecordLog({
          message_type: 'pos_connectivity_test',
          recipient_phone: cleanPhone,
          message_content: cleanMsg,
          status: 'failed',
          error_message: err?.message || 'Send failed',
          sender_phone: localSt.phoneNumber || null,
          metadata: { modeUsed: 'device_own', engine: 'electron_local_baileys' },
        });
        if (mode === 'device_own' || err?.code === 'NOT_ON_WHATSAPP') {
          throw err;
        }
        // Smart Auto falls through to System Default below if local failed
      }
    } else if (mode === 'device_own') {
      throw new Error('This POS device WhatsApp is not connected yet. Scan the QR code once above — it stays saved across restarts & updates.');
    }
  }

  const srvRes = await api.post('/pos/whatsapp/test', {
    phone: cleanPhone,
    mode: mode === 'auto_fallback' ? 'system_default' : mode,
    message: cleanMsg,
  });
  return srvRes.data;
}

export async function sendUnifiedInvoiceWhatsapp({ orderId, phone, whatsappMode = 'auto_fallback' }) {
  const cleanMode = ['device_own', 'system_default', 'auto_fallback'].includes(whatsappMode) ? whatsappMode : 'auto_fallback';

  if (hasLocalDeviceWhatsapp() && cleanMode !== 'system_default') {
    const localSt = await window.posDesktop.whatsapp.getStatus().catch(() => null);
    if (localSt?.status === 'connected') {
      const payloadRes = await api.get(
        `/pos/invoices/${encodeURIComponent(orderId)}/whatsapp-payload${phone ? `?phone=${encodeURIComponent(phone)}` : ''}`
      );
      const p = payloadRes.data;
      try {
        const res = await window.posDesktop.whatsapp.sendDocument({
          phone: phone || p.phone,
          base64Pdf: p.pdf_base64,
          fileName: p.file_name,
          caption: p.caption,
        });
        await safeRecordLog({
          message_type: 'invoice_pdf',
          recipient_phone: res.recipient || phone || p.phone,
          recipient_name: p.customer_name || '',
          message_content: `[PDF: ${p.file_name}] ${p.caption}`,
          status: 'sent',
          whatsapp_message_id: res.messageId,
          sender_phone: res.senderPhone,
          metadata: {
            modeUsed: 'device_own',
            engine: 'electron_local_baileys',
            order_id: p.order_id,
            invoice_number: p.invoice_number,
            documentAttached: res.documentAttached,
            fallbackTextSent: res.fallbackTextSent,
          },
        });
        return {
          sent: true,
          phone: res.recipient || phone || p.phone,
          invoice_number: p.invoice_number,
          mode_used: 'device_own',
          sender_phone: res.senderPhone,
          wa_me_url: p.wa_me_url,
          message: `Invoice PDF sent via POS Device WhatsApp (+${res.senderPhone || 'This PC'})${res.fallbackTextSent ? ' (text link fallback)' : ''}`,
        };
      } catch (err) {
        await safeRecordLog({
          message_type: 'invoice_pdf',
          recipient_phone: phone || p.phone,
          recipient_name: p.customer_name || '',
          message_content: `[PDF: ${p.file_name}] ${p.caption}`,
          status: 'failed',
          error_message: err?.message || 'Send failed',
          sender_phone: localSt.phoneNumber || null,
          metadata: {
            modeUsed: 'device_own',
            engine: 'electron_local_baileys',
            order_id: p.order_id,
            invoice_number: p.invoice_number,
          },
        });
        if (cleanMode === 'device_own' || err?.code === 'NOT_ON_WHATSAPP') {
          const outErr = new Error(err?.message || 'Failed to send via POS Device WhatsApp');
          outErr.wa_me_url = p.wa_me_url;
          throw outErr;
        }
      }
    } else if (cleanMode === 'device_own') {
      const pRes = await api
        .get(`/pos/invoices/${encodeURIComponent(orderId)}/whatsapp-payload${phone ? `?phone=${encodeURIComponent(phone)}` : ''}`)
        .catch(() => null);
      const outErr = new Error('This POS device WhatsApp is not connected. Pair via POS → WhatsApp QR or switch mode to Smart Both / System.');
      if (pRes?.data?.wa_me_url) outErr.wa_me_url = pRes.data.wa_me_url;
      throw outErr;
    }
  }

  const srvRes = await api.post(`/pos/invoices/${encodeURIComponent(orderId)}/whatsapp`, {
    ...(phone ? { phone } : {}),
    whatsapp_mode: cleanMode,
  });
  return srvRes.data;
}
