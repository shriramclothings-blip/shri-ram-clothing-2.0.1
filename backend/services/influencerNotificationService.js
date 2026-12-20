'use strict';

/**
 * Shri Ram Clothings — Unified Influencer Dual-Channel Notification Engine
 * Sends synchronized branded HTML Emails + structured WhatsApp messages
 * for EVERY influencer lifecycle event, records audit logs in src_inf_comm_logs,
 * and powers automated daily performance/commission digests.
 */

const { pool } = require('../config/db');
const { sendMail } = require('./mailService');
const templates = require('./emailTemplates');
const whatsappService = require('./whatsappService');
const { getPublicSiteUrl, getPublicBackendUrl } = require('../utils/publicUrls');

const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function buildShortUrl(refCode) {
  const site = getPublicSiteUrl();
  if (!refCode) return site;
  return `${site}/inf/r/${refCode}`;
}

async function getInfluencerContact(influencerId) {
  const { rows } = await pool.query(
    `SELECT p.id, p.user_id, p.display_name, p.username, p.commission_type, p.commission_rate,
            p.status, p.fraud_status, p.agreement_status, p.personal_ref_code, p.promo_code,
            COALESCE(p.daily_digest_enabled, TRUE) AS daily_digest_enabled,
            COALESCE(p.whatsapp_opt_in, TRUE) AS whatsapp_opt_in,
            u.name, u.email, u.phone,
            (SELECT ref_code FROM src_inf_links WHERE influencer_id = p.id AND deleted_at IS NULL AND is_active = TRUE ORDER BY created_at ASC LIMIT 1) AS primary_ref_code
     FROM src_inf_profiles p
     JOIN src_users u ON u.id = p.user_id
     WHERE p.id = $1
     LIMIT 1`,
    [influencerId]
  );
  if (!rows.length) return null;
  const inf = rows[0];
  inf.full_name = inf.display_name || inf.name || 'Partner';
  const ref = inf.primary_ref_code || inf.personal_ref_code;
  inf.personal_url = ref ? buildShortUrl(ref) : getPublicSiteUrl();
  return inf;
}

async function logComm({ influencerId, eventType, channel, recipient, subject, messagePreview, status, errorMessage, metadata, actorId }) {
  try {
    await pool.query(
      `INSERT INTO src_inf_comm_logs
         (influencer_id, event_type, channel, recipient, subject, message_preview, status, error_message, metadata, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        influencerId || null,
        eventType,
        channel,
        recipient ? String(recipient).slice(0, 220) : null,
        subject ? String(subject).slice(0, 250) : null,
        messagePreview ? String(messagePreview).slice(0, 1200) : null,
        status,
        errorMessage ? String(errorMessage).slice(0, 500) : null,
        JSON.stringify(metadata || {}),
        actorId || null,
      ]
    );
  } catch (e) {
    // Non-blocking audit logging
    console.warn('[infCommLog]', e.message);
  }
}

async function safeSendWhatsApp({ influencerId, eventType, phone, text, forceSend = false, actorId = null, metadata = {} }) {
  if (!phone || String(phone).replace(/\D/g, '').length < 10) {
    await logComm({
      influencerId, eventType, channel: 'whatsapp', recipient: phone || 'none',
      messagePreview: text, status: 'skipped', errorMessage: 'No valid WhatsApp/phone number on profile',
      metadata, actorId,
    });
    return { sent: false, skipped: true, reason: 'no_phone' };
  }
  try {
    const res = await whatsappService.sendText(phone, text, {
      mode: 'auto_fallback',
      messageType: `influencer_${eventType}`,
      recipientName: metadata.name || 'Influencer',
      metadata: { influencerId, eventType, ...metadata },
    });
    await logComm({
      influencerId, eventType, channel: 'whatsapp', recipient: res.recipient || phone,
      messagePreview: text, status: 'sent', metadata: { ...metadata, instance: res.instanceName, messageId: res.messageId }, actorId,
    });
    return { sent: true, messageId: res.messageId, instanceName: res.instanceName };
  } catch (err) {
    const code = err?.code || '';
    const isOffline = ['NO_WHATSAPP_CONNECTED', 'SYSTEM_WA_NOT_CONNECTED', 'DEVICE_WA_NOT_CONNECTED'].includes(code);
    await logComm({
      influencerId, eventType, channel: 'whatsapp', recipient: phone,
      messagePreview: text, status: isOffline ? 'skipped' : 'failed', errorMessage: err.message,
      metadata: { ...metadata, code, forceSend }, actorId,
    });
    return { sent: false, skipped: isOffline, error: err.message, code };
  }
}

async function safeSendEmail({ influencerId, eventType, email, subject, html, textPreview, actorId = null, metadata = {} }) {
  if (!email) {
    await logComm({
      influencerId, eventType, channel: 'email', recipient: 'none', subject,
      messagePreview: textPreview, status: 'skipped', errorMessage: 'No email on profile', metadata, actorId,
    });
    return { sent: false, skipped: true, reason: 'no_email' };
  }
  try {
    const info = await sendMail(email, subject, html);
    await logComm({
      influencerId, eventType, channel: 'email', recipient: email, subject,
      messagePreview: textPreview, status: 'sent', metadata: { ...metadata, messageId: info?.messageId || null }, actorId,
    });
    return { sent: true, messageId: info?.messageId || null };
  } catch (err) {
    await logComm({
      influencerId, eventType, channel: 'email', recipient: email, subject,
      messagePreview: textPreview, status: 'failed', errorMessage: err.message, metadata, actorId,
    });
    return { sent: false, error: err.message };
  }
}

async function addInAppNotification(userId, message, type = 'influencer') {
  if (!userId || !message) return;
  await pool.query(
    `INSERT INTO src_notifications (user_id, message, type) VALUES ($1,$2,$3)`,
    [userId, message, type]
  ).catch(() => {});
}

async function dispatchDual({
  influencerId,
  eventType,
  emailSubject,
  emailHtml,
  whatsappText,
  inAppMessage = null,
  inAppType = 'influencer',
  actorId = null,
  metadata = {},
  channels = ['email', 'whatsapp'],
  contactOverride = null,
}) {
  const inf = contactOverride || (await getInfluencerContact(influencerId));
  if (!inf) return { email: { sent: false, reason: 'not_found' }, whatsapp: { sent: false, reason: 'not_found' } };

  const tasks = [];
  let emailRes = { sent: false, skipped: true };
  let waRes = { sent: false, skipped: true };

  if (inAppMessage && inf.user_id) {
    tasks.push(addInAppNotification(inf.user_id, inAppMessage, inAppType));
  }
  if (channels.includes('email')) {
    tasks.push(
      safeSendEmail({
        influencerId: inf.id,
        eventType,
        email: inf.email,
        subject: emailSubject,
        html: emailHtml,
        textPreview: whatsappText || emailSubject,
        actorId,
        metadata: { ...metadata, name: inf.full_name },
      }).then((r) => { emailRes = r; })
    );
  }
  if (channels.includes('whatsapp') && (inf.whatsapp_opt_in !== false || metadata.bypassOptIn)) {
    tasks.push(
      safeSendWhatsApp({
        influencerId: inf.id,
        eventType,
        phone: inf.phone,
        text: whatsappText,
        actorId,
        metadata: { ...metadata, name: inf.full_name },
      }).then((r) => { waRes = r; })
    );
  }

  await Promise.allSettled(tasks);
  return { email: emailRes, whatsapp: waRes, influencer: { id: inf.id, name: inf.full_name, email: inf.email, phone: inf.phone } };
}

// ─── Specialized Event Notifications ─────────────────────────────────────────

async function notifyWelcome({ influencerId, password, personalLink, promoCode, actorId }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  const rateLabel = inf.commission_type === 'percentage' ? `${inf.commission_rate}%` : `${inr(inf.commission_rate)}/order`;

  const waText =
    `*Welcome to SHRI RAM CLOTHINGS!* 🎉\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `Your Brand Ambassador account is now active!\n\n` +
    `• *Portal Login:* ${site}/login\n` +
    `• *Email:* ${inf.email}\n` +
    `• *Temporary Password:* ${password}\n` +
    `• *Commission Rate:* ${rateLabel}\n` +
    (promoCode ? `• *Promo Code:* ${promoCode}\n` : '') +
    `• *Your Personal Referral Link:* ${personalLink || inf.personal_url}\n\n` +
    `Share your link across Instagram, YouTube & WhatsApp to earn on every order. Please change your password after logging in.\n` +
    `— *Shri Ram Clothings Partner Team*`;

  return dispatchDual({
    influencerId,
    eventType: 'welcome',
    emailSubject: 'Welcome to Shri Ram Clothings Influencer Program 🎉',
    emailHtml: templates.influencerWelcome(inf.full_name, inf.email, password, inf.commission_type, inf.commission_rate, personalLink || inf.personal_url, promoCode),
    whatsappText: waText,
    inAppMessage: `Welcome to Shri Ram Clothings! Your personal referral link is ready: ${personalLink || inf.personal_url}`,
    actorId,
    contactOverride: inf,
  });
}

async function notifyProfileUpdated({ influencerId, status, commissionType, commissionRate, agreementStatus, promoCode, reason, actorId }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  const effType = commissionType || inf.commission_type;
  const effRate = commissionRate !== undefined ? commissionRate : inf.commission_rate;
  const rateLabel = effType === 'percentage' ? `${effRate}%` : `${inr(effRate)}/order`;

  const waText =
    `*SHRI RAM CLOTHINGS — Account Update* ✨\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `Your influencer profile has been updated:\n` +
    (status ? `• *Status:* ${String(status).toUpperCase()}\n` : '') +
    `• *Commission Rate:* ${rateLabel}\n` +
    (agreementStatus ? `• *Agreement:* ${String(agreementStatus).toUpperCase()}\n` : '') +
    (promoCode ? `• *Promo Code:* ${promoCode}\n` : '') +
    (reason ? `• *Note:* ${reason}\n` : '') +
    `\nPortal: ${site}/influencer/profile`;

  return dispatchDual({
    influencerId,
    eventType: 'profile_updated',
    emailSubject: 'Account Update – Shri Ram Clothings Brand Ambassador',
    emailHtml: templates.influencerProfileUpdated(inf.full_name, {
      status: status || inf.status,
      commissionType: effType,
      commissionRate: effRate,
      agreementStatus: agreementStatus || inf.agreement_status,
      promoCode: promoCode || inf.promo_code,
      reason,
    }),
    whatsappText: waText,
    inAppMessage: `Account updated${status ? ` (Status: ${status})` : ''}${reason ? ` — ${reason}` : ''}`,
    actorId,
    contactOverride: inf,
  });
}

async function notifyReferralLink({ influencerId, link, customNote = '', actorId = null, channels = ['email', 'whatsapp'] }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  const shortUrl = link?.ref_code ? buildShortUrl(link.ref_code) : inf.personal_url;
  const commLabel = inf.commission_type === 'percentage' ? `${inf.commission_rate}%` : `${inr(inf.commission_rate)}/order`;

  const waText =
    `*SHRI RAM CLOTHINGS — Your Personal Referral Link* 🔗\n\n` +
    `Hi *${inf.full_name}*,\n` +
    (link?.name ? `• *Link:* ${link.name}\n` : '') +
    (link?.campaign_name ? `• *Campaign:* ${link.campaign_name}\n` : '') +
    `• *Commission Rate:* ${commLabel}\n` +
    (inf.promo_code ? `• *Promo Code:* ${inf.promo_code}\n` : '') +
    `\n👇 *Tap & Share Your Referral Link:*\n${shortUrl}\n\n` +
    (customNote ? `📝 *Note:* ${customNote}\n\n` : '') +
    `Track live clicks & commissions: ${site}/influencer/links`;

  return dispatchDual({
    influencerId,
    eventType: 'referral_link_sent',
    emailSubject: `Your Shri Ram Clothings Referral Link${link?.name ? ` – ${link.name}` : ''} 🔗`,
    emailHtml: templates.influencerReferralLink(inf.full_name, {
      linkName: link?.name || 'Personal Referral Link',
      shortUrl,
      destinationUrl: link?.destination || site,
      campaignName: link?.campaign_name || null,
      commissionLabel: commLabel,
      promoCode: inf.promo_code,
      customNote,
    }),
    whatsappText: waText,
    inAppMessage: `Referral link shared: ${shortUrl}`,
    actorId,
    channels,
    contactOverride: inf,
    metadata: { link_id: link?.id || null, ref_code: link?.ref_code || null, shortUrl },
  });
}

async function notifyCampaign({ influencerId, campaign, actionLabel = 'Campaign Assigned', actorId = null }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  const cType = campaign.commission_type || inf.commission_type;
  const cRate = Number(campaign.commission_rate) > 0 ? campaign.commission_rate : inf.commission_rate;
  const commStr = cType === 'percentage' ? `${cRate}%` : `${inr(cRate)}/order`;

  const waText =
    `*SHRI RAM CLOTHINGS — ${actionLabel}* 📣\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `• *Campaign:* ${campaign.name}\n` +
    `• *Status:* ${String(campaign.status || 'active').toUpperCase()}\n` +
    `• *Commission:* ${commStr}\n` +
    (campaign.start_date || campaign.end_date ? `• *Dates:* ${campaign.start_date || 'Now'} to ${campaign.end_date || 'Ongoing'}\n` : '') +
    `\nView your links & assets: ${site}/influencer/links`;

  return dispatchDual({
    influencerId,
    eventType: 'campaign_update',
    emailSubject: `${actionLabel}: ${campaign.name} | Shri Ram Clothings`,
    emailHtml: templates.influencerCampaignAssigned(inf.full_name, {
      campaignName: campaign.name,
      status: campaign.status,
      commissionType: cType,
      commissionRate: cRate,
      startDate: campaign.start_date ? String(campaign.start_date).slice(0, 10) : null,
      endDate: campaign.end_date ? String(campaign.end_date).slice(0, 10) : null,
      terms: campaign.terms,
      actionLabel,
    }),
    whatsappText: waText,
    inAppMessage: `${actionLabel}: ${campaign.name} (${commStr})`,
    actorId,
    contactOverride: inf,
    metadata: { campaign_id: campaign.id },
  });
}

async function notifyCommissionEarned({ influencerId, commissionAmount, orderTotal, orderRef, status = 'pending' }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();

  const waText =
    `*New Commission Earned!* 🎉\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `A customer just placed an order via your Shri Ram Clothings referral link!\n\n` +
    `• *Order Ref:* #${orderRef}\n` +
    `• *Order Value:* ${inr(orderTotal)}\n` +
    `• *Your Commission:* *${inr(commissionAmount)}*\n` +
    `• *Status:* ${String(status).toUpperCase()}\n\n` +
    `Live Dashboard: ${site}/influencer/orders`;

  return dispatchDual({
    influencerId,
    eventType: 'commission_earned',
    emailSubject: `New Commission Earned – ${inr(commissionAmount)} | Shri Ram Clothings`,
    emailHtml: templates.influencerCommission(inf.full_name, commissionAmount, orderTotal, orderRef, status),
    whatsappText: waText,
    inAppMessage: `New commission ${inr(commissionAmount)} earned from order #${orderRef}`,
    inAppType: 'commission',
    contactOverride: inf,
    metadata: { orderRef, commissionAmount, orderTotal },
  });
}

async function notifyCommissionStatus({ influencerId, commissionAmount, orderRef, oldStatus, newStatus, reason = '', actorId = null }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  const emoji = newStatus === 'approved' ? '✅' : ['rejected', 'cancelled', 'reversed'].includes(newStatus) ? '⚠️' : 'ℹ️';

  const waText =
    `*SHRI RAM CLOTHINGS — Commission Update* ${emoji}\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `Your commission for order *#${orderRef}* was updated:\n` +
    `• *Amount:* ${inr(commissionAmount)}\n` +
    `• *Change:* ${String(oldStatus || 'pending').toUpperCase()} → *${String(newStatus).toUpperCase()}*\n` +
    (reason ? `• *Reason:* ${reason}\n` : '') +
    `\nConversions: ${site}/influencer/orders`;

  return dispatchDual({
    influencerId,
    eventType: `commission_${newStatus}`,
    emailSubject: `Shri Ram Clothings Commission ${String(newStatus).toUpperCase()} – Order #${orderRef}`,
    emailHtml: templates.influencerCommissionUpdate(inf.full_name, commissionAmount, orderRef, oldStatus || 'pending', newStatus, reason),
    whatsappText: waText,
    inAppMessage: `Commission ${inr(commissionAmount)} for order #${orderRef} is now ${newStatus}${reason ? ` (${reason})` : ''}`,
    inAppType: 'commission',
    actorId,
    contactOverride: inf,
    metadata: { orderRef, oldStatus, newStatus, commissionAmount },
  });
}

async function notifyPayout({ influencerId, amount, status, conversionCount, payoutUid, txnRef = null, actorId = null }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  const nice = String(status || 'pending').charAt(0).toUpperCase() + String(status || 'pending').slice(1);

  const waText =
    `*SHRI RAM CLOTHINGS — Payout ${nice}* 💸\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `• *Payout Ref:* ${payoutUid || '—'}\n` +
    `• *Amount:* *${inr(amount)}*\n` +
    `• *Conversions:* ${conversionCount}\n` +
    `• *Status:* ${nice}\n` +
    (txnRef ? `• *Transaction/UTR Ref:* ${txnRef}\n` : '') +
    `\nView Payouts: ${site}/influencer/payouts`;

  return dispatchDual({
    influencerId,
    eventType: `payout_${status}`,
    emailSubject: `Shri Ram Clothings Payout ${nice} – ${inr(amount)}`,
    emailHtml: templates.influencerPayout(inf.full_name, amount, status, conversionCount, payoutUid, txnRef),
    whatsappText: waText,
    inAppMessage: `Payout ${payoutUid || ''} of ${inr(amount)} is ${status}`,
    inAppType: 'payout',
    actorId,
    contactOverride: inf,
    metadata: { payoutUid, status, amount, txnRef },
  });
}

async function notifyWithdrawal({ influencerId, requestId, amount, status, paymentMethod, txnRef = '', adminNote = '', availableBalance = null, actorId = null, notifyAdmin = false }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  const nice = String(status || 'pending').toUpperCase();

  const waText =
    `*SHRI RAM CLOTHINGS — Withdrawal ${nice}* 🏦\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `• *Request:* #WR-${requestId}\n` +
    `• *Amount:* *${inr(amount)}*\n` +
    `• *Method:* ${String(paymentMethod || 'Registered Method').toUpperCase()}\n` +
    `• *Status:* ${nice}\n` +
    (txnRef ? `• *UTR / TXN Ref:* ${txnRef}\n` : '') +
    (adminNote ? `• *Note:* ${adminNote}\n` : '') +
    (availableBalance !== null ? `• *Withdrawable Balance:* ${inr(availableBalance)}\n` : '') +
    `\nFinancials: ${site}/influencer/financials`;

  const result = await dispatchDual({
    influencerId,
    eventType: `withdrawal_${status}`,
    emailSubject: `Shri Ram Clothings Withdrawal #WR-${requestId} ${nice} – ${inr(amount)}`,
    emailHtml: templates.influencerWithdrawalUpdate(inf.full_name, {
      amount,
      status,
      requestId,
      paymentMethod,
      txnRef,
      adminNote,
      withdrawableAfter: availableBalance ?? undefined,
    }),
    whatsappText: waText,
    inAppMessage: `Withdrawal #WR-${requestId} (${inr(amount)}) is ${status}${txnRef ? ` · Ref: ${txnRef}` : ''}`,
    inAppType: 'payout',
    actorId,
    contactOverride: inf,
    metadata: { requestId, status, amount, txnRef },
  });

  if (notifyAdmin) {
    try {
      const admins = await pool.query(
        `SELECT id, name, email, phone FROM src_users WHERE role IN ('super_admin','admin') AND is_banned = FALSE LIMIT 5`
      );
      const adminWa =
        `*ADMIN ALERT: Influencer Withdrawal Request* 💼\n\n` +
        `• *Request:* #WR-${requestId}\n` +
        `• *Influencer:* ${inf.full_name} (${inf.email})\n` +
        `• *Amount:* *${inr(amount)}*\n` +
        `• *Method:* ${String(paymentMethod || 'Registered').toUpperCase()}\n` +
        `• *Remaining Balance:* ${inr(availableBalance || 0)}\n\n` +
        `Review at: ${site}/admin`;
      for (const adm of admins.rows) {
        if (adm.email) {
          sendMail(
            adm.email,
            `New Withdrawal Request #WR-${requestId} – ${inf.full_name} (${inr(amount)})`,
            templates.adminWithdrawalAlert({
              influencerName: inf.full_name,
              email: inf.email,
              phone: inf.phone,
              requestId,
              amount,
              paymentMethod,
              availableBalance,
            })
          ).catch(() => {});
        }
        if (adm.phone) {
          whatsappService.sendText(adm.phone, adminWa, { mode: 'auto_fallback', messageType: 'admin_withdrawal_alert' }).catch(() => {});
        }
      }
    } catch (_) {}
  }

  return result;
}

async function notifySecurityOrFraud({ influencerId, title, message, details = [], actorId = null }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  const detailLines = details.map(([k, v]) => `• *${k}:* ${v}`).join('\n');

  const waText =
    `*SHRI RAM CLOTHINGS — ${title}* 🔐\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `${message}\n\n` +
    (detailLines ? `${detailLines}\n\n` : '') +
    `Check Account: ${site}/influencer/financials`;

  return dispatchDual({
    influencerId,
    eventType: 'security_alert',
    emailSubject: `${title} | Shri Ram Clothings Partner Security`,
    emailHtml: templates.influencerSecurityAlert(inf.full_name, { title, message, details }),
    whatsappText: waText,
    inAppMessage: `${title}: ${message}`,
    inAppType: 'security',
    actorId,
    contactOverride: inf,
  });
}

async function sendCustomUpdate({ influencerId, subject, message, includeReferralLink = true, linkId = null, actorId = null, channels = ['email', 'whatsapp'] }) {
  const inf = await getInfluencerContact(influencerId);
  if (!inf) return null;
  const site = getPublicSiteUrl();
  let refUrl = inf.personal_url;
  if (linkId) {
    const lRes = await pool.query('SELECT ref_code FROM src_inf_links WHERE id=$1 AND influencer_id=$2 AND deleted_at IS NULL', [linkId, influencerId]);
    if (lRes.rows[0]?.ref_code) refUrl = buildShortUrl(lRes.rows[0].ref_code);
  }

  const waText =
    `*SHRI RAM CLOTHINGS — ${subject}* 📢\n\n` +
    `Hi *${inf.full_name}*,\n` +
    `${message}\n` +
    (includeReferralLink ? `\n🔗 *Your Referral Link:* ${refUrl}\n` : '') +
    `\nDashboard: ${site}/influencer/dashboard`;

  return dispatchDual({
    influencerId,
    eventType: 'custom_update',
    emailSubject: `${subject} | Shri Ram Clothings`,
    emailHtml: templates.influencerCustomUpdate(inf.full_name, {
      subject,
      message,
      referralUrl: includeReferralLink ? refUrl : null,
    }),
    whatsappText: waText,
    inAppMessage: `${subject}: ${String(message).slice(0, 140)}`,
    actorId,
    channels,
    contactOverride: inf,
    metadata: { subject, includeReferralLink, refUrl },
  });
}

/**
 * Send Daily Commission & Performance Summary (WhatsApp + Email)
 * Computes live today's clicks, unique visitors, orders, revenue, commission earned,
 * and net approved withdrawable balance for one or all active influencers.
 */
async function sendDailyInfluencerUpdates({ force = false, influencerId = null, actorId = null } = {}) {
  const todayStr = new Date().toISOString().slice(0, 10);
  const dateLabel = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const conds = [`p.status = 'active'`, `p.deleted_at IS NULL`];
  const params = [];
  if (influencerId) {
    params.push(influencerId);
    conds.push(`p.id = $${params.length}`);
  } else {
    conds.push(`COALESCE(p.daily_digest_enabled, TRUE) = TRUE`);
    if (!force) {
      params.push(todayStr);
      conds.push(`(p.last_daily_digest_date IS NULL OR p.last_daily_digest_date < $${params.length}::date)`);
    }
  }

  const infs = await pool.query(
    `SELECT p.id, p.user_id, p.display_name, p.personal_ref_code, p.promo_code,
            COALESCE(p.whatsapp_opt_in, TRUE) AS whatsapp_opt_in,
            u.name, u.email, u.phone,
            (SELECT ref_code FROM src_inf_links WHERE influencer_id = p.id AND deleted_at IS NULL AND is_active = TRUE ORDER BY created_at ASC LIMIT 1) AS primary_ref_code
     FROM src_inf_profiles p
     JOIN src_users u ON u.id = p.user_id
     WHERE ${conds.join(' AND ')}`,
    params
  );

  const summary = { total: infs.rows.length, emailSent: 0, whatsappSent: 0, skipped: 0, details: [] };
  const site = getPublicSiteUrl();

  for (const inf of infs.rows) {
    const fullName = inf.display_name || inf.name || 'Partner';
    const refCode = inf.primary_ref_code || inf.personal_ref_code;
    const personalLink = refCode ? buildShortUrl(refCode) : site;

    const [clicksRes, convTodayRes, balRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS clicks,
                COUNT(*) FILTER (WHERE is_unique = TRUE)::int AS unique_visitors
         FROM src_inf_clicks
         WHERE influencer_id = $1 AND clicked_at >= CURRENT_DATE`,
        [inf.id]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS orders,
                COALESCE(SUM(order_total), 0)::numeric AS revenue,
                COALESCE(SUM(commission_amount), 0)::numeric AS commission_today
         FROM src_inf_conversions
         WHERE influencer_id = $1 AND created_at >= CURRENT_DATE AND status NOT IN ('rejected','cancelled','reversed')`,
        [inf.id]
      ),
      pool.query(
        `SELECT COALESCE(SUM(commission_amount) FILTER (WHERE status = 'approved'), 0) AS approved_comm,
                COALESCE((SELECT SUM(final_amount) FROM src_inf_payouts WHERE influencer_id = $1 AND status = 'paid'), 0) AS old_paid,
                COALESCE((SELECT SUM(amount) FROM src_inf_withdrawal_requests WHERE influencer_id = $1 AND status = 'paid'), 0) AS new_paid
         FROM src_inf_conversions WHERE influencer_id = $1`,
        [inf.id]
      ),
    ]);

    const c = clicksRes.rows[0] || {};
    const cv = convTodayRes.rows[0] || {};
    const b = balRes.rows[0] || {};
    const approvedBalance = Math.max(
      0,
      (parseFloat(b.approved_comm) || 0) - (parseFloat(b.old_paid) || 0) - (parseFloat(b.new_paid) || 0)
    );

    const waText =
      `*SHRI RAM CLOTHINGS — Daily Performance Update* 📊\n` +
      `📅 *Date:* ${dateLabel}\n\n` +
      `Hi *${fullName}*,\n` +
      `• *Today's Clicks:* ${Number(c.clicks || 0).toLocaleString('en-IN')} (${Number(c.unique_visitors || 0).toLocaleString('en-IN')} unique)\n` +
      `• *Attributed Orders:* ${Number(cv.orders || 0).toLocaleString('en-IN')}\n` +
      `• *Attributed Sales:* ${inr(cv.revenue || 0)}\n` +
      `• *Commission Earned Today:* *${inr(cv.commission_today || 0)}*\n` +
      `• *Withdrawable Balance:* *${inr(approvedBalance)}*\n` +
      (inf.promo_code ? `• *Promo Code:* ${inf.promo_code}\n` : '') +
      `\n🔗 *Your Referral Link:* ${personalLink}\n` +
      `Dashboard: ${site}/influencer/earnings`;

    const res = await dispatchDual({
      influencerId: inf.id,
      eventType: 'daily_digest',
      emailSubject: `Daily Performance & Commission Update (${dateLabel}) | Shri Ram Clothings`,
      emailHtml: templates.influencerDailyDigest(fullName, {
        dateLabel,
        clicks: c.clicks || 0,
        uniqueVisitors: c.unique_visitors || 0,
        orders: cv.orders || 0,
        revenue: cv.revenue || 0,
        commissionToday: cv.commission_today || 0,
        approvedBalance,
        personalLink,
      }),
      whatsappText: waText,
      inAppMessage: `Daily Summary (${dateLabel}): ${cv.orders || 0} orders · ${inr(cv.commission_today || 0)} commission today · Withdrawable: ${inr(approvedBalance)}`,
      actorId,
      contactOverride: { ...inf, full_name: fullName, personal_url: personalLink },
      metadata: { dateLabel, clicks: c.clicks, orders: cv.orders, commissionToday: cv.commission_today, approvedBalance },
    });

    if (res.email?.sent) summary.emailSent++;
    if (res.whatsapp?.sent) summary.whatsappSent++;
    if (!res.email?.sent && !res.whatsapp?.sent) summary.skipped++;

    await pool.query(
      `UPDATE src_inf_profiles SET last_daily_digest_date = $1::date WHERE id = $2`,
      [todayStr, inf.id]
    ).catch(() => {});

    summary.details.push({
      influencer_id: inf.id,
      name: fullName,
      email_sent: Boolean(res.email?.sent),
      whatsapp_sent: Boolean(res.whatsapp?.sent),
      whatsapp_reason: res.whatsapp?.error || res.whatsapp?.reason || null,
    });
  }

  return summary;
}

module.exports = {
  getInfluencerContact,
  buildShortUrl,
  dispatchDual,
  notifyWelcome,
  notifyProfileUpdated,
  notifyReferralLink,
  notifyCampaign,
  notifyCommissionEarned,
  notifyCommissionStatus,
  notifyPayout,
  notifyWithdrawal,
  notifySecurityOrFraud,
  sendCustomUpdate,
  sendDailyInfluencerUpdates,
};
