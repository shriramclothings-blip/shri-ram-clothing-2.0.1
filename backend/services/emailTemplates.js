'use strict';
/**
 * Shri Ram Clothings Email Templates — centralised responsive HTML builders
 * All templates share the official Shri Ram Clothings header/footer & design system.
 */

const { getPublicSiteUrl } = require('../utils/publicUrls');

const YEAR = new Date().getFullYear();
const SITE = getPublicSiteUrl();
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || 'support@shriramclothings.in';

const LOGO_LIGHT_URL = 'https://res.cloudinary.com/dhrrfafxm/image/upload/v1797316793/shriram-clothings/branding/logo-light-official.png';

const header = () => `
<div style="background:#1e1b18;padding:26px 32px;text-align:center;border-bottom:2px solid #c9a96e">
  <img src="${LOGO_LIGHT_URL}" alt="Shri Ram Clothings" style="height:54px;width:auto;max-width:220px;display:block;margin:0 auto 10px" />
  <div style="font-size:9px;letter-spacing:0.28em;color:#c9a96e;text-transform:uppercase">Style &nbsp;|&nbsp; Comfort &nbsp;|&nbsp; Confidence</div>
</div>`;

const footer = (unsubscribeNote = '') => `
<div style="padding:22px 32px 26px;text-align:center;border-top:1px solid #e6e0d8;background:#f5f0e8;margin-top:8px">
  <p style="color:#1e1b18;font-size:11px;font-weight:600;letter-spacing:0.06em;margin:0">&copy; ${YEAR} Shri Ram Clothings. All Rights Reserved.</p>
  <p style="color:#6d665c;font-size:10px;margin:6px 0 0">Questions? Contact us at <a href="mailto:${SUPPORT_EMAIL}" style="color:#8f6e33;text-decoration:none;font-weight:600">${SUPPORT_EMAIL}</a> &bull; <a href="${SITE}" style="color:#8f6e33;text-decoration:none">www.shriramclothings.in</a></p>
  <p style="color:#8a8275;font-size:10px;margin:6px 0 0">Technology &amp; Operations Partner: Dinesh Global Enterprise Private Limited</p>
  ${unsubscribeNote ? `<p style="color:#8a8275;font-size:10px;margin:4px 0 0">${unsubscribeNote}</p>` : ''}
</div>`;

const wrap = (bodyHtml, unsubscribeNote = '') => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <style>@media only screen and (max-width:600px){.src-wrap{width:100%!important}.src-pad{padding:24px 18px!important}}</style>
</head>
<body style="margin:0;padding:16px 8px;background:#f5f0e8;font-family:'Inter',Arial,sans-serif;">
<div class="src-wrap" style="max-width:580px;margin:auto;background:#faf7f2;padding:0;border:1px solid #e6e0d8">
  ${header()}
  <div class="src-pad" style="padding:36px 40px 28px">${bodyHtml}</div>
  ${footer(unsubscribeNote)}
</div>
</body>
</html>`;

const badge = (label, color = '#c9a96e') =>
  `<p style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${color};margin:0 0 12px">${label}</p>`;

const h2 = (text) =>
  `<h2 style="font-family:Georgia,serif;font-size:24px;font-weight:600;color:#1a1a18;margin:0 0 20px">${text}</h2>`;

const para = (text) =>
  `<p style="color:#5a5750;line-height:1.8;font-size:14px;margin-bottom:20px">${text}</p>`;

const infoBox = (rows) => `
<div style="background:#f5f0e8;padding:20px 24px;margin-bottom:24px;border-radius:2px">
  <table style="width:100%;font-size:13px;border-collapse:collapse">
    ${rows.map(([label, value]) => `
    <tr>
      <td style="color:#9e9a94;padding:5px 0;width:42%;vertical-align:top">${label}</td>
      <td style="color:#1a1a18;font-weight:500;padding:5px 0">${value}</td>
    </tr>`).join('')}
  </table>
</div>`;

const btn = (text, url) =>
  `<a href="${url}" style="display:inline-block;background:#1a1a18;color:#faf9f7;padding:14px 36px;text-decoration:none;font-size:11px;font-weight:600;letter-spacing:0.18em;text-transform:uppercase;margin-bottom:24px">${text}</a>`;

const otpBox = (otp) => `
<div style="background:#1a1a18;padding:24px;text-align:center;margin:24px 0;border-radius:2px">
  <p style="color:#b8a898;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;margin:0 0 10px">Your One-Time Password</p>
  <div style="font-family:Georgia,serif;font-size:40px;font-weight:700;letter-spacing:0.22em;color:#c9a96e">${otp}</div>
  <p style="color:#5a5750;font-size:11px;margin:10px 0 0">Valid for <strong style="color:#faf9f7">10 minutes</strong> · Do not share with anyone</p>
</div>`;

const divider = () => `<div style="height:1px;background:#e6e0d8;margin:24px 0"></div>`;

module.exports = {
  // ─────────────────────────────────────────────────────────────
  // AUTH: OTP for forgot-password / change-password verification
  // ─────────────────────────────────────────────────────────────
  forgotPasswordOTP: (name, otp) => wrap(`
    ${badge('Password Reset')}
    ${h2(`Hi ${name},`)}
    ${para('We received a request to reset your Shri Ram Clothings account password. Use the OTP below to verify your identity and set a new password.')}
    ${otpBox(otp)}
    ${para('If you did not request this, you can safely ignore this email. Your account remains secure.')}
    ${divider()}
    <p style="color:#b8a898;font-size:12px;margin:0">For security, never share your OTP with anyone — including Shri Ram Clothings support.</p>
  `),

  // ─────────────────────────────────────────────────────────────
  // ADMIN RECOVERY: OTP sent on behalf of user by admin
  // ─────────────────────────────────────────────────────────────
  adminRecoveryOTP: (name, otp, adminNote = '') => wrap(`
    ${badge('Account Recovery · Admin Assisted', '#c9a96e')}
    ${h2(`Hi ${name},`)}
    ${para('A Shri Ram Clothings support administrator has initiated a password reset on your behalf. Use the OTP below to regain access to your account.')}
    ${otpBox(otp)}
    ${adminNote ? `<div style="background:#fff7ed;border-left:3px solid #c9a96e;padding:14px 18px;margin-bottom:20px;border-radius:2px"><p style="color:#5a5750;font-size:13px;margin:0"><strong style="color:#1a1a18;">Note from support:</strong> ${adminNote}</p></div>` : ''}
    ${para(`Use this OTP on the <a href="${SITE}/forgot-password" style="color:#c9a96e">password reset page</a> to set your new password.`)}
    ${divider()}
    <p style="color:#b8a898;font-size:12px;margin:0">If you did not request this, please contact us immediately at <a href="mailto:${SUPPORT_EMAIL}" style="color:#c9a96e">${SUPPORT_EMAIL}</a></p>
  `),

  // ─────────────────────────────────────────────────────────────
  // ADMIN RECOVERY: Magic recovery link sent by admin
  // ─────────────────────────────────────────────────────────────
  adminRecoveryLink: (name, recoveryUrl, expiresIn = '24 hours', adminNote = '') => wrap(`
    ${badge('Account Recovery Link', '#c9a96e')}
    ${h2(`Hi ${name},`)}
    ${para('A Shri Ram Clothings support administrator has generated a secure recovery link for your account. Click the button below to set a new password.')}
    ${adminNote ? `<div style="background:#fff7ed;border-left:3px solid #c9a96e;padding:14px 18px;margin-bottom:20px;border-radius:2px"><p style="color:#5a5750;font-size:13px;margin:0"><strong style="color:#1a1a18;">Note from support:</strong> ${adminNote}</p></div>` : ''}
    ${btn('Reset My Password', recoveryUrl)}
    <p style="color:#9e9a94;font-size:12px;margin-bottom:16px">Or copy this link: <span style="color:#1a1a18;word-break:break-all">${recoveryUrl}</span></p>
    ${infoBox([['Link expires in', expiresIn], ['Use only once', 'Yes — this link is single-use']])}
    ${divider()}
    <p style="color:#b8a898;font-size:12px;margin:0">If you did not request this, please contact us immediately at <a href="mailto:${SUPPORT_EMAIL}" style="color:#c9a96e">${SUPPORT_EMAIL}</a></p>
  `),

  // ─────────────────────────────────────────────────────────────
  // ADMIN RECOVERY: Recovery key delivered to user
  // ─────────────────────────────────────────────────────────────
  adminRecoveryKey: (name, recoveryKey, expiresAt, adminNote = '') => wrap(`
    ${badge('Account Recovery Key', '#c9a96e')}
    ${h2(`Hi ${name},`)}
    ${para('A Shri Ram Clothings support administrator has generated a one-time recovery key for your account. Use this key on the recovery page to access your account and set a new password.')}
    ${adminNote ? `<div style="background:#fff7ed;border-left:3px solid #c9a96e;padding:14px 18px;margin-bottom:20px;border-radius:2px"><p style="color:#5a5750;font-size:13px;margin:0"><strong style="color:#1a1a18;">Note from support:</strong> ${adminNote}</p></div>` : ''}
    <div style="background:#0f172a;padding:24px;text-align:center;margin:24px 0;border-radius:2px">
      <p style="color:#94a3b8;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;margin:0 0 10px">Your Recovery Key</p>
      <div style="font-family:monospace;font-size:18px;font-weight:700;letter-spacing:0.12em;color:#c9a96e;word-break:break-all;padding:0 10px">${recoveryKey}</div>
      <p style="color:#64748b;font-size:11px;margin:10px 0 0">Valid until <strong style="color:#faf9f7">${expiresAt}</strong> · Single use only</p>
    </div>
    ${btn('Use Recovery Key', `${SITE}/recover-account`)}
    ${divider()}
    <p style="color:#b8a898;font-size:12px;margin:0">Keep this key confidential. Never share it with anyone. If you did not request this, contact <a href="mailto:${SUPPORT_EMAIL}" style="color:#c9a96e">${SUPPORT_EMAIL}</a> immediately.</p>
  `),

  // ─────────────────────────────────────────────────────────────
  // ADMIN RECOVERY: Admin force-reset password notification
  // ─────────────────────────────────────────────────────────────
  adminForcedPasswordReset: (name, time, tempPassword = null, adminNote = '') => wrap(`
    ${badge('Security Notice · Password Reset by Admin', '#dc2626')}
    ${h2(`Hi ${name},`)}
    ${para(`Your Shri Ram Clothings account password was reset by a support administrator on <strong style="color:#1a1a18">${time} IST</strong>.`)}
    ${adminNote ? `<div style="background:#fff7ed;border-left:3px solid #c9a96e;padding:14px 18px;margin-bottom:20px;border-radius:2px"><p style="color:#5a5750;font-size:13px;margin:0"><strong style="color:#1a1a18;">Note from support:</strong> ${adminNote}</p></div>` : ''}
    ${tempPassword ? `
    <div style="background:#f5f0e8;padding:20px 24px;margin-bottom:24px;border-radius:2px;border-left:3px solid #c9a96e">
      <p style="color:#9e9a94;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;margin:0 0 8px">Temporary Password</p>
      <p style="font-family:monospace;font-size:18px;font-weight:700;color:#1a1a18;margin:0;letter-spacing:0.1em">${tempPassword}</p>
      <p style="color:#9e9a94;font-size:11px;margin:8px 0 0">Please change this immediately after logging in.</p>
    </div>` : ''}
    ${btn('Sign In Now', `${SITE}/login`)}
    ${divider()}
    <p style="color:#b8a898;font-size:12px;margin:0">If you did not request this reset or believe your account was accessed without your permission, contact us immediately at <a href="mailto:${SUPPORT_EMAIL}" style="color:#c9a96e">${SUPPORT_EMAIL}</a></p>
  `),

  // ─────────────────────────────────────────────────────────────
  // ADMIN RECOVERY: Recovery query submitted confirmation
  // ─────────────────────────────────────────────────────────────
  recoveryQueryConfirm: (name, ticketId, issueType) => wrap(`
    ${badge('Support Ticket Created')}
    ${h2(`Hi ${name},`)}
    ${para(`Your account recovery request has been received. Our support team will review it and reach out to you within 24 hours.`)}
    ${infoBox([
      ['Ticket ID', `#${ticketId}`],
      ['Issue Type', issueType],
      ['Status', 'Open — Under Review'],
      ['Contact', SUPPORT_EMAIL],
    ])}
    ${para('Please keep an eye on your email for updates. You can also mention your Ticket ID when contacting support.')}
    ${divider()}
    <p style="color:#b8a898;font-size:12px;margin:0">Do not share your password or OTPs with anyone claiming to be Shri Ram Clothings support.</p>
  `),

  // ─────────────────────────────────────────────────────────────
  // AUTH: Password changed confirmation
  // ─────────────────────────────────────────────────────────────
  passwordChanged: (name, time) => wrap(`
    ${badge('Security Alert', '#dc2626')}
    ${h2(`Hi ${name},`)}
    ${para(`Your Shri Ram Clothings account password was successfully changed on <strong style="color:#1a1a18">${time} IST</strong>.`)}
    ${para('If you did not make this change, contact us immediately.')}
    ${btn('Contact Support', `mailto:${SUPPORT_EMAIL}`)}
  `),

  // ─────────────────────────────────────────────────────────────
  // SUBSCRIBE: Newsletter subscription confirmed — luxury brand welcome
  // ─────────────────────────────────────────────────────────────
  subscribeConfirm: (email, name) => {
    const firstName = name ? name.split(' ')[0] : null;
    const greeting  = firstName ? `Hi ${firstName},` : 'Hello,';
    const YEAR      = new Date().getFullYear();
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Welcome to Shri Ram Clothings</title></head>
<body style="margin:0;padding:0;background:#f5f0e8;font-family:'Helvetica Neue',Arial,sans-serif;">

<!-- Outer wrapper -->
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f0e8;padding:40px 16px;">
<tr><td align="center">
<table width="100%" style="max-width:560px;" cellpadding="0" cellspacing="0">

  <!-- ── HEADER ── -->
  <tr><td style="background:#1e1b18;padding:28px 40px;text-align:center;">
    <img src="${LOGO_LIGHT_URL}" alt="Shri Ram Clothings" style="height:56px;width:auto;max-width:230px;display:block;margin:0 auto 10px;" />
    <div style="width:40px;height:1px;background:#c9a96e;margin:10px auto 8px;"></div>
    <div style="font-size:9px;letter-spacing:0.28em;color:#c9a96e;text-transform:uppercase;">Style | Comfort | Confidence</div>
  </td></tr>

  <!-- ── HERO BAND ── -->
  <tr><td style="background:#c9a96e;padding:3px 0;"></td></tr>

  <!-- ── MAIN CONTENT ── -->
  <tr><td style="background:#faf9f7;padding:48px 48px 36px;border:1px solid #e6e0d8;border-top:none;">

    <!-- Badge -->
    <p style="font-size:10px;font-weight:600;letter-spacing:0.22em;text-transform:uppercase;color:#c9a96e;margin:0 0 20px;">
      You are now an Insider
    </p>

    <!-- Greeting -->
    <h1 style="font-family:Georgia,serif;font-size:28px;font-weight:600;color:#1a1a18;margin:0 0 20px;line-height:1.25;letter-spacing:-0.01em;">
      ${greeting}<br />
      <span style="font-style:italic;color:#c9a96e;">Welcome to Shri Ram Clothings.</span>
    </h1>

    <!-- Warm message -->
    <p style="font-size:15px;color:#5a5750;line-height:1.85;margin:0 0 24px;">
      You just joined something quiet, intentional and timeless. The Shri Ram Clothings inner circle is where our valued patrons experience our finest ethnic and contemporary collections first.
    </p>
    <p style="font-size:15px;color:#5a5750;line-height:1.85;margin:0 0 32px;">
      We are so glad you are here.
    </p>

    <!-- What to expect box -->
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f0e8;border-left:3px solid #c9a96e;margin-bottom:32px;">
      <tr><td style="padding:24px 28px;">
        <p style="font-size:10px;font-weight:700;letter-spacing:0.2em;text-transform:uppercase;color:#9e9a94;margin:0 0 16px;">What awaits you</p>
        <table cellpadding="0" cellspacing="0">
          <tr>
            <td style="padding:6px 0;vertical-align:top;">
              <span style="display:inline-block;width:20px;color:#c9a96e;font-size:15px;">&#10022;</span>
            </td>
            <td style="padding:6px 0;font-size:14px;color:#2c2c29;line-height:1.6;">
              <strong style="color:#1a1a18;">Early Access</strong> — New drops reach you before they go live
            </td>
          </tr>
          <tr>
            <td style="padding:6px 0;vertical-align:top;">
              <span style="display:inline-block;width:20px;color:#c9a96e;font-size:15px;">&#10022;</span>
            </td>
            <td style="padding:6px 0;font-size:14px;color:#2c2c29;line-height:1.6;">
              <strong style="color:#1a1a18;">Exclusive Offers</strong> — Private sale access and subscriber-only codes
            </td>
          </tr>
          <tr>
            <td style="padding:6px 0;vertical-align:top;">
              <span style="display:inline-block;width:20px;color:#c9a96e;font-size:15px;">&#10022;</span>
            </td>
            <td style="padding:6px 0;font-size:14px;color:#2c2c29;line-height:1.6;">
              <strong style="color:#1a1a18;">Style Stories</strong> — Editorial content crafted for people who appreciate fashion
            </td>
          </tr>
          <tr>
            <td style="padding:6px 0;vertical-align:top;">
              <span style="display:inline-block;width:20px;color:#c9a96e;font-size:15px;">&#10022;</span>
            </td>
            <td style="padding:6px 0;font-size:14px;color:#2c2c29;line-height:1.6;">
              <strong style="color:#1a1a18;">No Noise</strong> — We email only when something is worth your time
            </td>
          </tr>
        </table>
      </td></tr>
    </table>

    <!-- Personal note -->
    <p style="font-size:14px;color:#5a5750;line-height:1.85;margin:0 0 36px;font-style:italic;border-top:1px solid #e6e0d8;padding-top:28px;">
      &ldquo;Every piece at Shri Ram Clothings is designed to bring you confidence, comfort, and timeless elegance. Thank you for letting us into your inbox.&rdquo;
    </p>
    <p style="font-size:13px;color:#9e9a94;margin:0 0 36px;">
      &mdash; The Shri Ram Clothings Team
    </p>

    <!-- CTA Button -->
    <table cellpadding="0" cellspacing="0" style="margin-bottom:32px;">
      <tr>
        <td style="background:#1a1a18;padding:15px 40px;">
          <a href="${SITE}" style="font-size:11px;font-weight:700;letter-spacing:0.2em;text-transform:uppercase;color:#faf9f7;text-decoration:none;white-space:nowrap;">
            Explore the Collection &rarr;
          </a>
        </td>
      </tr>
    </table>

    <!-- Subscribed email note -->
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#f5f0e8;border-radius:2px;margin-bottom:8px;">
      <tr><td style="padding:14px 18px;">
        <p style="font-size:11px;color:#9e9a94;letter-spacing:0.1em;text-transform:uppercase;margin:0 0 4px;">Subscribed as</p>
        <p style="font-size:13px;color:#1a1a18;font-weight:500;margin:0;">${email}</p>
      </td></tr>
    </table>

  </td></tr>

  <!-- ── DIVIDER ── -->
  <tr><td style="background:#c9a96e;padding:1px 0;"></td></tr>

  <!-- ── FOOTER ── -->
  <tr><td style="background:#1e1b18;padding:28px 40px;text-align:center;">
    <p style="font-family:Georgia,serif;font-size:13px;color:#c9a96e;letter-spacing:0.18em;margin:0 0 12px;font-style:italic;">Wear The Elegance.</p>
    <p style="font-size:11px;color:#d6d0c8;letter-spacing:0.06em;margin:0 0 8px;">&copy; ${YEAR} Shri Ram Clothings. All Rights Reserved.</p>
    <p style="font-size:11px;color:#9e9a94;margin:0 0 16px;">
      Technology &amp; Operations Partner: <span style="color:#c9a96e;">Dinesh Global Enterprise Private Limited</span>
    </p>
    <p style="font-size:10px;color:#9e9a94;margin:0;line-height:1.7;">
      You received this because you subscribed at www.shriramclothings.in<br />
      To unsubscribe, reply with &ldquo;UNSUBSCRIBE&rdquo; or email
      <a href="mailto:${SUPPORT_EMAIL}" style="color:#c9a96e;text-decoration:none;">${SUPPORT_EMAIL}</a>
    </p>
  </td></tr>

</table>
</td></tr>
</table>

</body>
</html>`;
  },

  // ─────────────────────────────────────────────────────────────
  // EMPLOYEE: Welcome email with credentials
  // ─────────────────────────────────────────────────────────────
  employeeWelcome: (name, email, password, role, businessName) => wrap(`
    ${badge('Welcome to the Team', '#c9a96e')}
    ${h2(`Hi ${name},`)}
    ${para(`Your employee account at <strong style="color:#1a1a18">Shri Ram Clothings${businessName ? ' — ' + businessName : ''}</strong> has been created. Below are your login credentials. Please change your password after your first login.`)}
    ${infoBox([
      ['Full Name', name],
      ['Email', email],
      ['Temporary Password', `<code style="background:#e6e0d8;padding:2px 8px;font-size:13px;letter-spacing:0.08em;border-radius:2px">${password}</code>`],
      ['Role', role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())],
    ])}
    ${btn('Sign In to Dashboard', SITE + '/login')}
    ${divider()}
    <p style="color:#b8a898;font-size:12px;margin:0">⚠️ For your security, change your password immediately after your first login. Never share your credentials.</p>
  `),

  // ─────────────────────────────────────────────────────────────
  // EMPLOYEE: Offer letter / Welcome letter
  // ─────────────────────────────────────────────────────────────
  employeeOfferLetter: (name, role, businessName, startDate) => {
    const today = new Date().toLocaleDateString('en-IN', { year: 'numeric', month: 'long', day: 'numeric' });
    return wrap(`
      ${badge('Offer Letter', '#c9a96e')}
      <p style="font-size:13px;color:#9e9a94;margin:0 0 20px">Date: ${today}</p>
      ${h2(`Dear ${name},`)}
      ${para(`We are delighted to extend this offer of employment to you for the position of <strong style="color:#1a1a18">${role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}</strong> at <strong style="color:#1a1a18">Shri Ram Clothings${businessName ? ' — ' + businessName : ''}</strong>.`)}
      ${para(`Your joining date is confirmed as <strong style="color:#1a1a18">${startDate || today}</strong>. We believe your skills and experience will be a great asset to our team.`)}
      ${para('At Shri Ram Clothings, we are committed to building a culture of excellence, creativity, and inclusivity. We look forward to your contributions and to supporting your professional growth.')}
      ${infoBox([
        ['Position', role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())],
        ['Organization', `Shri Ram Clothings${businessName ? ' — ' + businessName : ''}`],
        ['Joining Date', startDate || today],
      ])}
      ${para('Please confirm your acceptance by signing in to your dashboard and completing your onboarding steps.')}
      ${btn('Accept & Sign In', SITE + '/login')}
      ${divider()}
      <p style="color:#5a5750;font-size:13px;margin:0">Warmly,<br><strong>The Shri Ram Clothings Team</strong><br>Human Resources</p>
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Welcome / account created
  // ─────────────────────────────────────────────────────────────
  influencerWelcome: (name, email, password, commissionType, commissionRate, personalLink = null, promoCode = null) => {
    const rows = [
      ['Login Email', email],
      ['Temporary Password', `<code style="background:#e6e0d8;padding:2px 8px;font-size:13px;letter-spacing:0.08em;border-radius:2px">${password}</code>`],
      ['Commission Type', commissionType === 'percentage' ? 'Percentage' : 'Fixed'],
      ['Commission Rate', commissionType === 'percentage' ? `${commissionRate}%` : `₹${commissionRate} per order`],
    ];
    if (promoCode) rows.push(['Promo Code', `<strong style="color:#8f6e33">${promoCode}</strong>`]);
    if (personalLink) rows.push(['Personal Referral Link', `<a href="${personalLink}" style="color:#8f6e33;word-break:break-all">${personalLink}</a>`]);
    return wrap(`
      ${badge('Welcome, Brand Ambassador', '#c9a96e')}
      ${h2(`Hi ${name},`)}
      ${para('Congratulations! You have been onboarded as an official Shri Ram Clothings Brand Ambassador. Your influencer account and referral tracking tools are now active.')}
      ${infoBox(rows)}
      ${btn('Go to Influencer Dashboard', SITE + '/influencer/dashboard')}
      ${divider()}
      <p style="color:#b8a898;font-size:12px;margin:0">Please update your password after your first login. Share your personal referral link on Instagram, YouTube & WhatsApp to earn on every order.</p>
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Profile, commission rate, or status updated
  // ─────────────────────────────────────────────────────────────
  influencerProfileUpdated: (name, { status, commissionType, commissionRate, agreementStatus, reason, promoCode } = {}) => {
    const colorMap = { active: '#16a34a', pending: '#d97706', inactive: '#6b7280', suspended: '#dc2626' };
    const rows = [];
    if (status) rows.push(['Account Status', `<strong style="color:${colorMap[status] || '#1a1a18'}">${status.toUpperCase()}</strong>`]);
    if (commissionType && commissionRate !== undefined) {
      rows.push(['Commission Rate', commissionType === 'percentage' ? `${commissionRate}% per order` : `₹${commissionRate} flat per order`]);
    }
    if (agreementStatus) rows.push(['Agreement Status', agreementStatus.toUpperCase()]);
    if (promoCode) rows.push(['Promo Code', promoCode]);
    if (reason) rows.push(['Update Note', reason]);
    return wrap(`
      ${badge('Account Update', colorMap[status] || '#c9a96e')}
      ${h2(`Hi ${name},`)}
      ${para('Your Shri Ram Clothings Brand Ambassador account configuration has been updated by our team.')}
      ${rows.length ? infoBox(rows) : ''}
      ${btn('Open Influencer Portal', SITE + '/influencer/profile')}
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Personal / Referral Link shared
  // ─────────────────────────────────────────────────────────────
  influencerReferralLink: (name, { linkName, shortUrl, destinationUrl, campaignName, commissionLabel, promoCode, customNote } = {}) => {
    const rows = [
      ['Link Name', linkName || 'Personal Referral Link'],
      ['Your Referral Link', `<a href="${shortUrl}" style="color:#8f6e33;font-weight:700;word-break:break-all">${shortUrl}</a>`],
    ];
    if (campaignName) rows.push(['Campaign', campaignName]);
    if (commissionLabel) rows.push(['Commission Rate', commissionLabel]);
    if (promoCode) rows.push(['Promo Code', `<strong>${promoCode}</strong>`]);
    if (destinationUrl) rows.push(['Landing Page', destinationUrl]);
    if (customNote) rows.push(['Message', customNote]);
    return wrap(`
      ${badge('Your Personal Referral Link 🔗', '#c9a96e')}
      ${h2(`Hi ${name},`)}
      ${para('Here is your personalized Shri Ram Clothings referral link. Share it in your bio, reels, stories, YouTube descriptions, or WhatsApp — every order tracked through this link earns you commission.')}
      ${infoBox(rows)}
      ${btn('Manage My Links', SITE + '/influencer/links')}
      ${divider()}
      <p style="color:#b8a898;font-size:12px;margin:0">Tip: Always share the exact short link above so our 30-day attribution window credits your account accurately.</p>
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Campaign assigned / updated
  // ─────────────────────────────────────────────────────────────
  influencerCampaignAssigned: (name, { campaignName, status, commissionType, commissionRate, startDate, endDate, terms, actionLabel } = {}) => {
    const rows = [
      ['Campaign', `<strong>${campaignName}</strong>`],
      ['Status', String(status || 'active').toUpperCase()],
      ['Commission', commissionType === 'percentage' ? `${commissionRate}%` : `₹${commissionRate} per order`],
    ];
    if (startDate || endDate) rows.push(['Campaign Window', `${startDate || 'Now'} → ${endDate || 'Ongoing'}`]);
    if (terms) rows.push(['Terms', terms]);
    return wrap(`
      ${badge(actionLabel || 'Campaign Assignment 📣', '#2563eb')}
      ${h2(`Hi ${name},`)}
      ${para(`You have an update regarding the <strong>${campaignName}</strong> campaign on Shri Ram Clothings.`)}
      ${infoBox(rows)}
      ${btn('View Campaign Links', SITE + '/influencer/links')}
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Payout created / processed
  // ─────────────────────────────────────────────────────────────
  influencerPayout: (name, amount, status, conversionCount, payoutRef, txnRef) => {
    const statusMessages = {
      pending: { badge: 'Payout Initiated', color: '#9e9a94', msg: 'Your payout request has been initiated and is pending approval from the Shri Ram Clothings finance team.' },
      approved: { badge: 'Payout Approved', color: '#2563eb', msg: 'Great news! Your payout has been approved and is being processed.' },
      processing: { badge: 'Payout Processing', color: '#d97706', msg: 'Your payout is currently being processed. Funds will be credited shortly.' },
      paid: { badge: 'Payout Completed ✓', color: '#16a34a', msg: 'Your payout has been successfully processed. The funds have been transferred to your registered payment account.' },
      failed: { badge: 'Payout Failed', color: '#dc2626', msg: 'Unfortunately, your payout could not be processed. Please contact support or verify your payment details.' },
      cancelled: { badge: 'Payout Cancelled', color: '#6b7280', msg: 'This payout batch was cancelled by the finance team. Check your dashboard for details.' },
    };
    const s = statusMessages[status] || statusMessages.pending;
    const rows = [
      ['Amount', `<strong style="color:#1a1a18;font-size:16px">₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>`],
      ['Conversions Included', String(conversionCount)],
      ['Payout Reference', payoutRef || '—'],
    ];
    if (txnRef) rows.push(['Transaction Reference', txnRef]);
    return wrap(`
      ${badge(s.badge, s.color)}
      ${h2(`Hi ${name},`)}
      ${para(s.msg)}
      ${infoBox(rows)}
      ${btn('View Payout Details', SITE + '/influencer/payouts')}
      ${divider()}
      <p style="color:#b8a898;font-size:12px;margin:0">Questions about your payout? Reply to this email or contact ${SUPPORT_EMAIL}</p>
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Withdrawal request update
  // ─────────────────────────────────────────────────────────────
  influencerWithdrawalUpdate: (name, { amount, status, requestId, paymentMethod, txnRef, adminNote, withdrawableAfter } = {}) => {
    const cfg = {
      pending:    { badge: 'Withdrawal Requested', color: '#d97706', msg: 'We have received your withdrawal request and queued it for finance review.' },
      approved:   { badge: 'Withdrawal Approved ✓', color: '#2563eb', msg: 'Your withdrawal request has been approved and is scheduled for transfer.' },
      processing: { badge: 'Withdrawal Processing', color: '#0284c7', msg: 'Your payout transfer is currently processing.' },
      paid:       { badge: 'Withdrawal Paid 🎉', color: '#16a34a', msg: 'Your withdrawal has been transferred to your selected payment account.' },
      rejected:   { badge: 'Withdrawal Rejected', color: '#dc2626', msg: 'Your withdrawal request could not be approved. The requested amount remains in your withdrawable balance.' },
      cancelled:  { badge: 'Withdrawal Cancelled', color: '#6b7280', msg: 'Your withdrawal request has been cancelled.' },
    };
    const s = cfg[status] || cfg.pending;
    const rows = [
      ['Request ID', `#WR-${requestId}`],
      ['Amount', `<strong style="color:#1a1a18;font-size:16px">₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>`],
      ['Method', String(paymentMethod || 'Registered Method').toUpperCase()],
      ['Status', `<strong style="color:${s.color}">${status.toUpperCase()}</strong>`],
    ];
    if (txnRef) rows.push(['Transaction / UTR Ref', `<code>${txnRef}</code>`]);
    if (adminNote) rows.push(['Finance Note', adminNote]);
    if (withdrawableAfter !== undefined) rows.push(['Withdrawable Balance', `₹${Number(withdrawableAfter).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`]);
    return wrap(`
      ${badge(s.badge, s.color)}
      ${h2(`Hi ${name},`)}
      ${para(s.msg)}
      ${infoBox(rows)}
      ${btn('View Financials & Withdrawals', SITE + '/influencer/financials')}
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // ADMIN ALERT: New Influencer Withdrawal Request
  // ─────────────────────────────────────────────────────────────
  adminWithdrawalAlert: ({ influencerName, email, phone, requestId, amount, paymentMethod, availableBalance }) => wrap(`
    ${badge('Finance Action Required', '#d97706')}
    ${h2('New Influencer Withdrawal Request')}
    ${para(`${influencerName} has submitted a commission withdrawal request on Shri Ram Clothings.`)}
    ${infoBox([
      ['Request ID', `#WR-${requestId}`],
      ['Influencer', `${influencerName} (${email})`],
      ['Phone / WhatsApp', phone || '—'],
      ['Requested Amount', `<strong style="color:#1a1a18;font-size:15px">₹${Number(amount).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>`],
      ['Method', String(paymentMethod || 'Not specified').toUpperCase()],
      ['Remaining Withdrawable', `₹${Number(availableBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
    ])}
    ${btn('Review Withdrawals in Admin', SITE + '/admin')}
  `),

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: New commission earned
  // ─────────────────────────────────────────────────────────────
  influencerCommission: (name, commission, orderTotal, orderId, commissionStatus) => wrap(`
    ${badge('Commission Earned 🎉', '#16a34a')}
    ${h2(`Hi ${name},`)}
    ${para('A new order placed via your referral link has been attributed to you.')}
    ${infoBox([
      ['Order Reference', `#${orderId}`],
      ['Order Total', `₹${Number(orderTotal).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
      ['Your Commission', `<strong style="color:#16a34a;font-size:15px">₹${Number(commission).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>`],
      ['Status', commissionStatus.charAt(0).toUpperCase() + commissionStatus.slice(1)],
    ])}
    ${btn('View Conversions', SITE + '/influencer/orders')}
  `),

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Commission status updated
  // ─────────────────────────────────────────────────────────────
  influencerCommissionUpdate: (name, commission, orderId, oldStatus, newStatus, reason = '') => {
    const color = newStatus === 'approved' ? '#16a34a' : ['rejected', 'cancelled', 'reversed'].includes(newStatus) ? '#dc2626' : '#2563eb';
    const rows = [
      ['Order Reference', `#${orderId}`],
      ['Commission Amount', `₹${Number(commission).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
      ['Previous Status', String(oldStatus || 'pending').replace(/_/g, ' ').toUpperCase()],
      ['New Status', `<strong style="color:${color}">${String(newStatus || '').replace(/_/g, ' ').toUpperCase()}</strong>`],
    ];
    if (reason) rows.push(['Note / Reason', reason]);
    return wrap(`
      ${badge('Commission Update', color)}
      ${h2(`Hi ${name},`)}
      ${para(`Your commission for order <strong style="color:#1a1a18">#${orderId}</strong> has been updated.`)}
      ${infoBox(rows)}
      ${btn('View in Dashboard', SITE + '/influencer/orders')}
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Daily Performance & Commission Digest
  // ─────────────────────────────────────────────────────────────
  influencerDailyDigest: (name, { dateLabel, clicks, uniqueVisitors, orders, revenue, commissionToday, approvedBalance, personalLink } = {}) => {
    const rows = [
      ['Date', dateLabel || new Date().toLocaleDateString('en-IN')],
      ['Today Link Clicks', String(Number(clicks || 0).toLocaleString('en-IN'))],
      ['Unique Visitors', String(Number(uniqueVisitors || 0).toLocaleString('en-IN'))],
      ['Attributed Orders', String(Number(orders || 0).toLocaleString('en-IN'))],
      ['Attributed Sales', `₹${Number(revenue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`],
      ['Commission Earned Today', `<strong style="color:#16a34a">₹${Number(commissionToday || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>`],
      ['Withdrawable Approved Balance', `<strong style="color:#8f6e33">₹${Number(approvedBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>`],
    ];
    if (personalLink) rows.push(['Personal Referral Link', `<a href="${personalLink}" style="color:#8f6e33">${personalLink}</a>`]);
    return wrap(`
      ${badge('Daily Performance Update 📊', '#c9a96e')}
      ${h2(`Daily Summary for ${name}`)}
      ${para('Here is your daily Shri Ram Clothings referral performance, commissions, and withdrawable balance snapshot.')}
      ${infoBox(rows)}
      ${btn('Open Live Earnings Dashboard', SITE + '/influencer/earnings')}
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Security / Fraud / Financial Alert
  // ─────────────────────────────────────────────────────────────
  influencerSecurityAlert: (name, { title, message, details = [] } = {}) => wrap(`
    ${badge('Account Security Notice 🔐', '#d97706')}
    ${h2(`Hi ${name},`)}
    ${para(message)}
    ${details.length ? infoBox(details) : ''}
    ${btn('Check Account Settings', SITE + '/influencer/financials')}
  `),

  // ─────────────────────────────────────────────────────────────
  // INFLUENCER: Custom Campaign / Broadcast Update
  // ─────────────────────────────────────────────────────────────
  influencerCustomUpdate: (name, { subject, message, referralUrl, actionLabel, actionUrl } = {}) => wrap(`
    ${badge('Partner Update', '#c9a96e')}
    ${h2(`Hi ${name},`)}
    ${para(String(message || '').replace(/\n/g, '<br/>'))}
    ${referralUrl ? infoBox([['Your Referral Link', `<a href="${referralUrl}" style="color:#8f6e33;font-weight:700">${referralUrl}</a>`]]) : ''}
    ${btn(actionLabel || 'Open Influencer Portal', actionUrl || (SITE + '/influencer/dashboard'))}
  `),

  // ─────────────────────────────────────────────────────────────
  // ORDER: Confirmation email (rich with item table)
  // ─────────────────────────────────────────────────────────────
  orderConfirm: (name, orderId, total, items, address) => {
    const rows = items.map(i => {
      const qty = Number(i.quantity ?? i.qty ?? 1);
      const unitPrice = Number(i.price ?? i.unit_price ?? 0);
      return `
    <tr>
      <td style="padding:10px 14px;border-bottom:1px solid #e6e0d8;font-size:13px;color:#2c2c29">
        ${i.image_url ? `<img src="${i.image_url}" style="width:44px;height:44px;object-fit:cover;border-radius:2px;float:left;margin-right:10px;vertical-align:middle" />` : ''}
        ${i.title} ${i.size ? `<span style="color:#9e9a94;font-size:11px">(${i.size})</span>` : ''}
      </td>
      <td style="padding:10px 14px;border-bottom:1px solid #e6e0d8;text-align:center;color:#5a5750;font-size:13px">×${qty}</td>
      <td style="padding:10px 14px;border-bottom:1px solid #e6e0d8;text-align:right;font-size:13px;color:#1a1a18;font-weight:500">₹${(unitPrice * qty).toLocaleString('en-IN')}</td>
    </tr>`;
    }).join('');
    const addrStr = address ? `${address.address}, ${address.city}, ${address.state} – ${address.pincode}` : '';
    return wrap(`
      ${badge('Order Confirmed ✓', '#16a34a')}
      ${h2(`Hi ${name},`)}
      ${para('Your order has been confirmed. We are preparing your pieces with care.')}
      ${infoBox([['Order Reference', `<strong style="font-family:Georgia,serif;font-size:15px;letter-spacing:0.06em">#${orderId}</strong>`]])}
      <table style="width:100%;border-collapse:collapse;margin-bottom:20px">
        <thead>
          <tr style="background:#f5f0e8">
            <th style="padding:10px 14px;text-align:left;font-size:10px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#5a5750">Item</th>
            <th style="padding:10px 14px;text-align:center;font-size:10px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#5a5750">Qty</th>
            <th style="padding:10px 14px;text-align:right;font-size:10px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#5a5750">Price</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div style="background:#f5f0e8;padding:14px 18px;margin-bottom:20px;display:flex;justify-content:space-between;align-items:center">
        <span style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#5a5750">Total Amount</span>
        <span style="font-size:20px;font-weight:700;color:#1a1a18;font-family:Georgia,serif">₹${Number(total).toLocaleString('en-IN')}</span>
      </div>
      ${addrStr ? infoBox([['Delivery To', addrStr]]) : ''}
      ${btn('Track Your Order', SITE + '/orders')}
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // ORDER: Status update (shipped / delivered / cancelled)
  // ─────────────────────────────────────────────────────────────
  orderStatusUpdate: (name, orderId, status, trackingId, awb, trackingUrl) => {
    const statusConfig = {
      shipped:   { badge: 'Shipped 📦',   color: '#2563eb', msg: 'Great news! Your order has been dispatched and is on its way to you.' },
      delivered: { badge: 'Delivered ✓',  color: '#16a34a', msg: 'Your order has been delivered. We hope you love your new pieces from Shri Ram Clothings.' },
      cancelled: { badge: 'Order Cancelled', color: '#dc2626', msg: 'Your order has been cancelled. If you didn\'t request this or have questions, please contact our support team.' },
      confirmed: { badge: 'Order Confirmed ✓', color: '#16a34a', msg: 'Your order has been confirmed and is being prepared.' },
      processing:{ badge: 'Processing',   color: '#d97706', msg: 'Your order is currently being processed by our team.' },
    };
    const s = statusConfig[status] || statusConfig.processing;
    const rows = [['Order Reference', `#${orderId}`], ['Status', s.badge]];
    if (trackingId) rows.push(['Tracking ID', trackingId]);
    if (awb) rows.push(['AWB Number', awb]);
    const ctaUrl = trackingUrl || (SITE + '/orders');
    return wrap(`
      ${badge(s.badge, s.color)}
      ${h2(`Hi ${name},`)}
      ${para(s.msg)}
      ${infoBox(rows)}
      ${btn(trackingUrl ? 'Track Your Order' : 'View Order Details', ctaUrl)}
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // PRODUCT: Email a product to customer(s)
  // ─────────────────────────────────────────────────────────────
  productEmail: (recipientName, product, message) => {
    const discountedPrice = product.discount_percent > 0
      ? Math.round(product.price * (1 - product.discount_percent / 100))
      : null;
    return wrap(`
      ${badge('Curated For You', '#c9a96e')}
      ${h2(product.title)}
      ${message ? para(message) : para('We thought you\'d love this piece from our latest Shri Ram Clothings collection.')}
      ${product.primary_image ? `
      <div style="text-align:center;margin-bottom:20px">
        <img src="${product.primary_image}" alt="${product.title}" style="max-width:280px;width:100%;height:auto;border-radius:2px;object-fit:cover" />
      </div>` : ''}
      ${infoBox([
        ['Category', product.category_name || '\u2014'],
        ['Price', discountedPrice
          ? `<span style="text-decoration:line-through;color:#9e9a94;margin-right:8px">\u20b9${Number(product.price).toLocaleString('en-IN')}</span><strong style="color:#16a34a">\u20b9${Number(discountedPrice).toLocaleString('en-IN')}</strong> <span style="background:#e6f4ea;color:#16a34a;font-size:10px;padding:2px 6px;border-radius:2px">${product.discount_percent}% OFF</span>`
          : `\u20b9${Number(product.price).toLocaleString('en-IN')}`
        ],
        ...(product.description ? [['Description', product.description.slice(0, 200) + (product.description.length > 200 ? '\u2026' : '')]] : []),
      ])}
      ${btn('View & Shop Now', SITE + '/product/' + product.id)}
      ${divider()}
      <p style="color:#b8a898;font-size:12px;margin:0">You received this because you are a valued Shri Ram Clothings customer. <a href="mailto:${SUPPORT_EMAIL}" style="color:#c9a96e;text-decoration:none">Unsubscribe</a></p>
    `, 'You received this because you are a Shri Ram Clothings customer');
  },

  // ─────────────────────────────────────────────────────────────
  // OFFER: General promotional email
  // ─────────────────────────────────────────────────────────────
  offerEmail: (name, subject, message, ctaText, ctaUrl, type) => {
    const typeConfig = {
      new_launch:  { badge: 'New Collection', color: '#c9a96e' },
      deal:        { badge: 'Special Deal',   color: '#16a34a' },
      offer:       { badge: 'Exclusive Offer',color: '#dc2626' },
      update:      { badge: 'Update',         color: '#2563eb' },
      custom:      { badge: 'From Shri Ram Clothings', color: '#5a5750' },
    };
    const t = typeConfig[type] || typeConfig.custom;
    return wrap(`
      ${badge(t.badge, t.color)}
      ${h2(subject)}
      ${name ? para(`Hi ${name},`) : ''}
      <div style="color:#5a5750;line-height:1.9;font-size:14px;white-space:pre-wrap;margin-bottom:24px">${message}</div>
      ${btn(ctaText || 'Explore Now', ctaUrl || SITE)}
      ${divider()}
      <p style="color:#b8a898;font-size:12px;margin:0">You received this because you are subscribed to Shri Ram Clothings updates. <a href="mailto:${SUPPORT_EMAIL}" style="color:#c9a96e;text-decoration:none">Unsubscribe</a></p>
    `, 'You received this because you are subscribed to Shri Ram Clothings newsletters');
  },

  // ─────────────────────────────────────────────────────────────
  // POS INTEGRATION: Digital Invoice Receipt
  // ─────────────────────────────────────────────────────────────
  posInvoiceReceipt: (customerName, invoiceNumber, invoiceDate, total, items, qrUrl, invoiceUrl) => {
    const itemsHtml = items.map(item => {
      const qty = Number(item.qty ?? item.quantity ?? 1);
      const unitPrice = Number(item.price ?? item.unit_price ?? item.unitPrice ?? 0);
      const rowTotal = item.line_total != null ? Number(item.line_total) : unitPrice * qty;
      return `
      <tr>
        <td style="color:#5a5750;padding:8px 0;border-bottom:1px solid #f5f0e8">
          ${item.name || item.title || item.productName || 'Item'}
          ${qty > 1 ? `<div style="font-size:11px;color:#8c877d;">₹${unitPrice.toFixed(2)} × ${qty}</div>` : ''}
        </td>
        <td style="color:#5a5750;padding:8px 12px;text-align:center;border-bottom:1px solid #f5f0e8">${qty}</td>
        <td style="color:#1a1a18;font-weight:500;padding:8px 0;text-align:right;border-bottom:1px solid #f5f0e8">₹${rowTotal.toFixed(2)}</td>
      </tr>
    `;
    }).join('');

    return wrap(`
      ${badge('Digital Invoice Receipt')}
      ${h2(`Thank You, ${customerName}!`)}
      ${para('Your invoice has been generated successfully. View and download your digital invoice anytime using the link below.')}
      ${btn('View Digital Invoice', invoiceUrl)}
      <p style="color:#9e9a94;font-size:12px;margin-bottom:24px">Or scan the QR code on your printed receipt</p>
      ${infoBox([
        ['Invoice Number', `<strong>${invoiceNumber}</strong>`],
        ['Date', invoiceDate],
        ['Total Amount', `<strong style="color:#c9a96e;font-size:16px">₹${parseFloat(total || 0).toFixed(2)}</strong>`]
      ])}
      <div style="margin-bottom:24px">
        <p style="font-size:13px;font-weight:600;color:#1a1a18;margin:0 0 12px">Items Purchased:</p>
        <table style="width:100%;font-size:13px;border-collapse:collapse">
          <thead>
            <tr>
              <th style="color:#9e9a94;padding:8px 0;text-align:left;border-bottom:2px solid #e6e0d8">Item</th>
              <th style="color:#9e9a94;padding:8px 12px;text-align:center;border-bottom:2px solid #e6e0d8">Qty</th>
              <th style="color:#9e9a94;padding:8px 0;text-align:right;border-bottom:2px solid #e6e0d8">Price</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>
      </div>
      ${divider()}
      <p style="color:#b8a898;font-size:12px;margin:0">Your digital invoice is accessible 24/7. No login required — just click the link above or scan the QR code.</p>
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // POS INTEGRATION: Payment Confirmation with Invoice Link
  // ─────────────────────────────────────────────────────────────
  posPaymentConfirmation: (customerName, invoiceNumber, paymentMode, amount, invoiceUrl) => wrap(`
    ${badge('Payment Confirmed')}
    ${h2(`Payment Received!`)}
    ${para(`Hi ${customerName}, we've received your payment successfully. Your invoice is ready to view.`)}
    ${infoBox([
      ['Invoice Number', `<strong>${invoiceNumber}</strong>`],
      ['Payment Method', paymentMode],
      ['Amount Paid', `<strong style="color:#28a745;font-size:16px">₹${parseFloat(amount || 0).toFixed(2)}</strong>`]
    ])}
    ${btn('View Invoice & Receipt', invoiceUrl)}
    ${divider()}
    <p style="color:#b8a898;font-size:12px;margin:0">Need help? Contact us at <a href="mailto:${SUPPORT_EMAIL}" style="color:#c9a96e">${SUPPORT_EMAIL}</a></p>
  `),

  // ─────────────────────────────────────────────────────────────
  // POS INTEGRATION: Invoice Summary for Admin/Manager
  // ─────────────────────────────────────────────────────────────
  posDailySalesSummary: (date, totalInvoices, totalRevenue, topItems, invoiceListUrl) => {
    const topItemsHtml = topItems.slice(0, 5).map((item, idx) => `
      <tr>
        <td style="color:#5a5750;padding:8px 0">${idx + 1}. ${item.name}</td>
        <td style="color:#1a1a18;font-weight:500;padding:8px 0;text-align:right">${item.quantity} units</td>
      </tr>
    `).join('');

    return wrap(`
      ${badge('Daily Sales Summary')}
      ${h2(`Sales Report: ${date}`)}
      ${para('Here\'s your daily sales summary from all POS devices:')}
      ${infoBox([
        ['Total Invoices', `<strong>${totalInvoices}</strong>`],
        ['Total Revenue', `<strong style="color:#28a745;font-size:18px">₹${parseFloat(totalRevenue || 0).toFixed(2)}</strong>`],
        ['Average Bill Value', `₹${(totalRevenue / totalInvoices).toFixed(2)}`]
      ])}
      <div style="margin-bottom:24px">
        <p style="font-size:13px;font-weight:600;color:#1a1a18;margin:0 0 12px">Top Selling Items:</p>
        <table style="width:100%;font-size:13px;border-collapse:collapse">
          ${topItemsHtml}
        </table>
      </div>
      ${btn('View All Invoices', invoiceListUrl)}
      ${divider()}
      <p style="color:#b8a898;font-size:12px;margin:0">This is an automated summary. View detailed analytics in your admin dashboard.</p>
    `);
  },

  // ─────────────────────────────────────────────────────────────
  // ORDER INVOICE: Responsive HTML Invoice Email (Zero-Overlap)
  // Used by both automatic delivery & manual email send
  // ─────────────────────────────────────────────────────────────
  orderInvoiceEmail: (order, company = {}, baseUrl = SITE) => {
    const cleanBase = String(baseUrl || SITE).split(',')[0].trim().replace(/\/$/, '');
    const items = Array.isArray(order.items) ? order.items : [];
    const subtotal = Number(order.subtotal || 0);
    const discount = Number(order.discount_amount || 0);
    const taxAmt   = Number(order.tax_amount || 0);
    const shipping = Number(order.delivery_charge || 0);
    const total    = Number(order.total || 0);

    const isPaid = order.payment_status === 'paid';
    const isCOD  = (order.payment_method || '').toLowerCase() === 'cod';
    const statusLabel = isPaid ? 'Paid' : isCOD ? 'Cash On Delivery' : 'Pending';
    const statusColor = isPaid ? '#2e7d32' : '#92400e';
    const statusBg    = isPaid ? '#e8f5e9' : '#fef3c7';
    const payMethod   = isCOD ? 'COD' : (order.payment_method || 'Online').toUpperCase();
    const orderDate   = order.created_at
      ? new Date(order.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      : '-';
    const deliveryAddr = [
      order.address,
      order.landmark,
      order.city,
      order.state ? `${order.state} - ${order.pincode || ''}` : order.pincode,
    ].filter(Boolean).join(', ');
    const isPosOrder = String(order.sales_channel || '').toUpperCase() === 'POS' || Boolean(order.pos_sale_id || order.counter_name || order.billing_counter_address);
    const storeName = order.resolved_store_name || order.store_name || company.company_name || 'Shri Ram Clothings';
    const counterName = order.resolved_counter_name || order.counter_name || order.pos_device_code || 'Main Billing Counter';
    const counterAddr = order.resolved_billing_counter_address || order.billing_counter_address || [company.address_line1 || company.address, company.city, company.state, company.pincode].filter(Boolean).join(', ');
    const isSameOrLegacyPosAddr =
      !deliveryAddr ||
      /in-store purchase \(pos counter\)/i.test(deliveryAddr) ||
      (counterAddr && counterAddr.toLowerCase().includes(String(order.address || '').trim().toLowerCase()));
    const customerAddressHtml = isPosOrder && isSameOrLegacyPosAddr
      ? `In-Store Counter Purchase`
      : deliveryAddr;

    const deliveryAddrBlock = isPosOrder ? `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:20px;">
        <tr>
          <td style="width:48%;background:#f5f0e8;padding:14px 16px;border-left:3px solid #c9a96e;vertical-align:top;">
            <div style="font-size:10px;font-weight:700;color:#8f6e33;letter-spacing:0.14em;text-transform:uppercase;margin-bottom:6px;">Bill To (Customer)</div>
            <div style="font-size:14px;font-weight:700;color:#1e1b18;">${order.full_name || order.user_name || 'Customer'}</div>
            ${order.mobile ? `<div style="font-size:12px;color:#5a5750;margin-top:3px;">${order.mobile}</div>` : ''}
            ${customerAddressHtml ? `<div style="font-size:12px;color:#5a5750;margin-top:3px;line-height:1.5;word-break:break-word;">${customerAddressHtml}</div>` : ''}
          </td>
          <td style="width:4%;"></td>
          <td style="width:48%;background:#f5f0e8;padding:14px 16px;border-left:3px solid #1e1b18;vertical-align:top;">
            <div style="font-size:10px;font-weight:700;color:#8f6e33;letter-spacing:0.14em;text-transform:uppercase;margin-bottom:6px;">Billing Counter &amp; Store</div>
            <div style="font-size:14px;font-weight:700;color:#1e1b18;">${storeName}</div>
            <div style="font-size:12px;font-weight:600;color:#8f6e33;margin-top:3px;">Counter: ${counterName}</div>
            ${counterAddr ? `<div style="font-size:12px;color:#5a5750;margin-top:3px;line-height:1.5;word-break:break-word;">${counterAddr}</div>` : ''}
          </td>
        </tr>
      </table>
    ` : `
      <div style="background:#f5f0e8;padding:16px 18px;margin-bottom:20px;border-left:3px solid #c9a96e;">
        <div style="font-size:10px;font-weight:700;color:#8f6e33;letter-spacing:0.14em;text-transform:uppercase;margin-bottom:6px;">Deliver To</div>
        <div style="font-size:14px;font-weight:700;color:#1e1b18;">${order.full_name || order.user_name || 'Customer'}</div>
        ${order.mobile ? `<div style="font-size:12px;color:#5a5750;margin-top:3px;">${order.mobile}</div>` : ''}
        ${deliveryAddr ? `<div style="font-size:12px;color:#5a5750;margin-top:3px;line-height:1.5;word-break:break-word;">${deliveryAddr}</div>` : ''}
      </div>
    `;

    const itemsRows = items.map((item) => {
      const qty = Number(item.quantity ?? item.qty ?? 1);
      const unitPrice = Number(
        item.price ??
        item.unit_price ??
        item.unitPrice ??
        (qty > 0 && item.line_total != null ? Number(item.line_total) / qty : 0)
      );
      const rowTotal = unitPrice * qty;
      const metaParts = [
        item.color ? `Colour: ${item.color}` : null,
        item.size ? `Size: ${item.size}` : null,
        item.sku ? `SKU: ${item.sku}` : null,
      ].filter(Boolean);
      return `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e6e0d8;font-size:13px;color:#1e1b18;vertical-align:top;word-break:break-word;">
          <strong>${item.title || item.name || 'Product'}</strong>
          ${metaParts.length ? `<div style="font-size:11px;color:#7a7267;margin-top:2px;">${metaParts.join(' &middot; ')}</div>` : ''}
        </td>
        <td style="padding:10px 6px;border-bottom:1px solid #e6e0d8;font-size:13px;color:#1e1b18;text-align:center;vertical-align:top;white-space:nowrap;">${qty}</td>
        <td style="padding:10px 6px;border-bottom:1px solid #e6e0d8;font-size:13px;color:#5a5750;text-align:right;vertical-align:top;white-space:nowrap;">Rs. ${unitPrice.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e6e0d8;font-size:13px;font-weight:600;color:#1e1b18;text-align:right;vertical-align:top;white-space:nowrap;">Rs. ${rowTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>
    `;
    }).join('');

    return wrap(`
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border-bottom:2px solid #1e1b18;padding-bottom:16px;margin-bottom:20px;">
        <tr>
          <td style="width:48%;vertical-align:top;padding-right:12px;">
            <div style="font-size:10px;letter-spacing:0.18em;text-transform:uppercase;color:#8f6e33;font-weight:700;margin-bottom:4px;">Commercial Invoice</div>
            <div style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#1e1b18;line-height:1.2;">${order.invoice_number || ''}</div>
            <div style="font-size:12px;color:#6d665c;margin-top:6px;">Thank you for shopping with ${company.company_name || 'Shri Ram Clothings'}</div>
          </td>
          <td style="width:52%;vertical-align:top;">
            <table width="100%" cellpadding="3" cellspacing="0" border="0" style="font-size:12px;">
              <tr>
                <td style="color:#7a7267;text-align:right;white-space:nowrap;">Order ID :</td>
                <td style="color:#1e1b18;font-weight:600;text-align:right;word-break:break-all;">#${order.order_id || ''}</td>
              </tr>
              <tr>
                <td style="color:#7a7267;text-align:right;white-space:nowrap;">Date :</td>
                <td style="color:#1e1b18;text-align:right;white-space:nowrap;">${orderDate}</td>
              </tr>
              ${isPosOrder ? `
              <tr>
                <td style="color:#7a7267;text-align:right;white-space:nowrap;">Billing Counter :</td>
                <td style="color:#1e1b18;font-weight:600;text-align:right;word-break:break-word;">${counterName}</td>
              </tr>` : ''}
              <tr>
                <td style="color:#7a7267;text-align:right;white-space:nowrap;">Payment :</td>
                <td style="color:#1e1b18;text-align:right;white-space:nowrap;">${payMethod}</td>
              </tr>
              <tr>
                <td style="color:#7a7267;text-align:right;white-space:nowrap;">Status :</td>
                <td style="text-align:right;"><span style="display:inline-block;background:${statusBg};color:${statusColor};font-size:10px;font-weight:700;padding:2px 8px;border-radius:3px;">${statusLabel}</span></td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      ${deliveryAddrBlock}

      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;border-collapse:collapse;margin-bottom:16px;">
        <thead>
          <tr style="background:#1e1b18;">
            <th style="width:44%;padding:10px 8px;font-size:11px;color:#faf7f2;font-weight:600;text-align:left;">Product</th>
            <th style="width:12%;padding:10px 6px;font-size:11px;color:#faf7f2;font-weight:600;text-align:center;">Qty</th>
            <th style="width:22%;padding:10px 6px;font-size:11px;color:#faf7f2;font-weight:600;text-align:right;">Unit Price</th>
            <th style="width:22%;padding:10px 8px;font-size:11px;color:#faf7f2;font-weight:600;text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${itemsRows}
        </tbody>
      </table>

      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:24px;">
        <tr>
          <td style="padding:5px 8px;font-size:13px;color:#5a5750;">Subtotal</td>
          <td style="padding:5px 8px;font-size:13px;color:#1e1b18;text-align:right;white-space:nowrap;">Rs. ${subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>
        ${discount > 0 ? `
        <tr>
          <td style="padding:5px 8px;font-size:13px;color:#5a5750;">Discount</td>
          <td style="padding:5px 8px;font-size:13px;color:#b93829;font-weight:600;text-align:right;white-space:nowrap;">- Rs. ${discount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>` : ''}
        ${taxAmt > 0 ? `
        <tr>
          <td style="padding:5px 8px;font-size:13px;color:#5a5750;">Applicable Tax</td>
          <td style="padding:5px 8px;font-size:13px;color:#1e1b18;text-align:right;white-space:nowrap;">Rs. ${taxAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>` : ''}
        <tr>
          <td style="padding:5px 8px;font-size:13px;color:#5a5750;">Shipping Charges</td>
          <td style="padding:5px 8px;font-size:13px;color:#1e1b18;text-align:right;white-space:nowrap;">${shipping === 0 ? 'FREE' : 'Rs. ' + shipping.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>
        <tr style="background:#1e1b18;">
          <td style="padding:12px 10px;font-size:14px;font-weight:700;color:#faf7f2;">Grand Total</td>
          <td style="padding:12px 10px;font-size:15px;font-weight:700;color:#c9a96e;text-align:right;white-space:nowrap;">Rs. ${total.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>
      </table>

      <div style="background:#f5f0e8;padding:18px 20px;text-align:center;border:1px solid #e6e0d8;">
        <p style="font-size:12px;color:#5a5750;margin:0 0 14px;line-height:1.6;">
          Your official PDF invoice is attached to this email. You can also view or download it online anytime.
        </p>
        ${order.invoice_token ? `<a href="${cleanBase}/invoice/${order.invoice_token}" style="display:inline-block;background:#1e1b18;color:#faf7f2;padding:12px 28px;text-decoration:none;font-size:11px;font-weight:700;letter-spacing:0.15em;text-transform:uppercase;margin-bottom:10px;">View Invoice Online</a>` : ''}
        <div style="font-size:11px;color:#7a7267;margin-top:6px;">
          Manage orders at <a href="${cleanBase}/orders" style="color:#8f6e33;font-weight:600;text-decoration:none;">My Orders</a>
          ${company.phone ? ` &bull; Support: ${company.phone}` : ''}
        </div>
      </div>
    `);
  },
};
