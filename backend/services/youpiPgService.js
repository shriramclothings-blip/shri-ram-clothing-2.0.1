/**
 * YouPI-PG V2 Service Engine — Integrated into Shri Ram Clothings
 *
 * Dual-mode architecture:
 *  - builtin:  Runs natively inside Shri Ram Clothings backend + PostgreSQL
 *              with zero extra servers required! Provides dynamic vector SVG QR,
 *              single-slot FIFO queue, dual server-authoritative timers (5:00 + 0:30),
 *              Android Observer APK HMAC ingestion, SMS/Gmail alert ingestion,
 *              customer UTR claim submission, cashier till desk confirmation,
 *              and HDFC/SBI/ICICI/Axis bank statement CSV reconciliation.
 *  - external: Connects seamlessly to a self-hosted https://github.com/gxurav1710/YouPI-PG.git
 *              instance via POST /api/v1/payments and verifies raw-body HMAC-SHA256 webhooks.
 */

'use strict';

const crypto = require('crypto');
const axios = require('axios');
const { pool } = require('../config/db');
const realtime = require('../realtime');
const core = require('./youpiPgCore');
const { adjustVariantStock } = require('./SizeManagementService');
const { attributeConversion } = require('../controllers/influencerController');
const { sendOrderEmail } = require('../controllers/authController');
const { sendPushToUser, notifyAdminNewOrder, notifyAdminPaymentFailed } = require('../controllers/notificationController');
const { sendOrderConfirmation } = require('../utils/whatsappNotifications');
const { getOrCreateTrackingLink } = require('./orderTrackingService');
const { sendInvoiceAutomatically } = require('./automaticInvoiceDelivery');
const { sendMail } = require('./mailService');
const { sellerNewOrder } = require('./sellerEmailTemplates');
const { getBrandByBusinessId, runWithTenantBrand } = require('./tenantBrandContext');

let invalidateCache = null;
try { invalidateCache = require('./cacheService').invalidate; } catch {}

let _schemaReady = false;
let _schemaPromise = null;
let _sweeperTimer = null;

const DEFAULT_SETTINGS = Object.freeze({
  enabled: true,
  mode: 'builtin', // 'builtin' | 'external'
  payee_vpa: '',
  payee_name: 'Shri Ram Clothings',
  mcc: '5651', // Family Clothing Stores (NPCI MCC)
  app_name: 'Shri Ram Clothings',
  primary_color: '#1a1a18',
  accent_color: '#c9a96e',
  logo_url: 'https://shriramclothings.in/logo.png',
  support_email: 'support@shriramclothings.in',
  support_phone: '+917984626447',
  trust_badge_text: 'Shri Ram Clothings Verified Direct UPI',
  footer_guarantee: '100% Secure Direct-to-Bank UPI · Zero Gateway Fee',
  hide_powered_by: true,
  active_window_sec: 300,      // 5 minutes payment timer
  processing_window_sec: 30,   // 30 seconds verification timer
  late_grace_sec: 1800,        // 30 minutes late observation window
  single_slot_queue_enabled: true,
  allow_utr_submission: true,
  require_manual_review: true, // Safe default: UTR claims wait for admin bank verification
  auto_confirm_on_observer: false, // Toggleable by admin (OBSERVED_SUCCESS -> paid automatically when SMS/Gmail matches)
  pos_enabled: true,
  pos_cash_enabled: true,
  pos_card_enabled: true,
  android_observer_enabled: true,
  sms_observer_enabled: true,
  gmail_alert_enabled: true,
  android_enrollment_secret: '',
  observer_bearer_token: '',
  external_api_url: '',
  external_portal_url: '',
  external_merchant_id: '',
  external_api_key: '',
  external_webhook_secret: '',
  external_method: 'MANUAL_UPI', // 'MANUAL_UPI' | 'UPI'
  daily_txn_warning_limit: 20,
  receiving_accounts: [],
});

const SECRET_FIELDS = [
  'android_enrollment_secret',
  'observer_bearer_token',
  'external_api_key',
  'external_webhook_secret',
];

function emitRealtime(businessId, event, payload) {
  try {
    const io = realtime.get?.();
    if (!io) return;
    const room = `business:${businessId || 1}`;
    io.to(room).emit(event, payload);
    if (payload?.sessionId) {
      io.to(`youpi:${payload.sessionId}`).emit(event, payload);
    }
    // Also broadcast global session update for customer checkout sockets
    if (event === 'youpi:session_updated' && payload?.sessionId) {
      io.emit(`youpi:session:${payload.sessionId}`, payload);
    }
  } catch {}
}

function generateSecret(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Ensures all YouPI-PG PostgreSQL tables and src_orders columns exist.
 * Idempotent and safe to run on every server boot.
 */
async function ensureSchema() {
  if (_schemaReady) return;
  if (_schemaPromise) return _schemaPromise;

  _schemaPromise = (async () => {
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS src_youpi_settings (
          id SERIAL PRIMARY KEY,
          business_id INTEGER UNIQUE,
          enabled BOOLEAN NOT NULL DEFAULT TRUE,
          mode VARCHAR(20) NOT NULL DEFAULT 'builtin',
          payee_vpa VARCHAR(160) DEFAULT '',
          payee_name VARCHAR(120) DEFAULT 'Shri Ram Clothings',
          mcc VARCHAR(10) DEFAULT '5651',
          app_name VARCHAR(120) DEFAULT 'Shri Ram Clothings',
          primary_color VARCHAR(20) DEFAULT '#1a1a18',
          accent_color VARCHAR(20) DEFAULT '#c9a96e',
          logo_url TEXT DEFAULT 'https://shriramclothings.in/logo.png',
          support_email VARCHAR(160) DEFAULT 'support@shriramclothings.in',
          support_phone VARCHAR(40) DEFAULT '+917984626447',
          trust_badge_text VARCHAR(180) DEFAULT 'Shri Ram Clothings Verified Direct UPI',
          footer_guarantee VARCHAR(220) DEFAULT '100% Secure Direct-to-Bank UPI · Zero Gateway Fee',
          hide_powered_by BOOLEAN NOT NULL DEFAULT TRUE,
          active_window_sec INTEGER NOT NULL DEFAULT 300,
          processing_window_sec INTEGER NOT NULL DEFAULT 30,
          late_grace_sec INTEGER NOT NULL DEFAULT 1800,
          single_slot_queue_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          allow_utr_submission BOOLEAN NOT NULL DEFAULT TRUE,
          require_manual_review BOOLEAN NOT NULL DEFAULT TRUE,
          auto_confirm_on_observer BOOLEAN NOT NULL DEFAULT FALSE,
          pos_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          pos_cash_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          pos_card_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          android_observer_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          sms_observer_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          gmail_alert_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          android_enrollment_secret VARCHAR(160) DEFAULT '',
          observer_bearer_token VARCHAR(160) DEFAULT '',
          external_api_url TEXT DEFAULT '',
          external_portal_url TEXT DEFAULT '',
          external_merchant_id VARCHAR(160) DEFAULT '',
          external_api_key TEXT DEFAULT '',
          external_webhook_secret TEXT DEFAULT '',
          external_method VARCHAR(24) DEFAULT 'MANUAL_UPI',
          daily_txn_warning_limit INTEGER NOT NULL DEFAULT 20,
          receiving_accounts JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS src_youpi_sessions (
          id VARCHAR(64) PRIMARY KEY,
          business_id INTEGER NOT NULL DEFAULT 1,
          source VARCHAR(30) NOT NULL DEFAULT 'website',
          order_id INTEGER,
          order_ref VARCHAR(120) NOT NULL,
          user_id INTEGER,
          customer_name VARCHAR(160),
          customer_phone VARCHAR(40),
          customer_email VARCHAR(160),
          amount_paise BIGINT NOT NULL,
          currency VARCHAR(8) NOT NULL DEFAULT 'INR',
          method VARCHAR(30) NOT NULL DEFAULT 'UPI',
          status VARCHAR(32) NOT NULL DEFAULT 'INITIATED',
          settlement_state VARCHAR(32) NOT NULL DEFAULT 'NOT_RECONCILED',
          queue_position INTEGER NOT NULL DEFAULT 0,
          payee_vpa VARCHAR(160),
          payee_name VARCHAR(120),
          upi_uri TEXT,
          customer_utr VARCHAR(64),
          observed_utr VARCHAR(64),
          verification_level INTEGER NOT NULL DEFAULT 0,
          verification_sources JSONB NOT NULL DEFAULT '[]'::jsonb,
          verification_tag VARCHAR(64) DEFAULT 'UNVERIFIED',
          return_url TEXT,
          external_payment_id VARCHAR(120),
          external_checkout_url TEXT,
          delivery_id VARCHAR(120),
          admin_note TEXT,
          rejection_reason TEXT,
          reviewed_by INTEGER,
          reviewed_at TIMESTAMPTZ,
          activated_at TIMESTAMPTZ,
          expires_at TIMESTAMPTZ,
          processing_expires_at TIMESTAMPTZ,
          completed_at TIMESTAMPTZ,
          metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_youpi_sessions_status ON src_youpi_sessions(business_id, status);
        CREATE INDEX IF NOT EXISTS idx_youpi_sessions_order_ref ON src_youpi_sessions(order_ref);
        CREATE INDEX IF NOT EXISTS idx_youpi_sessions_order_id ON src_youpi_sessions(order_id);
        CREATE INDEX IF NOT EXISTS idx_youpi_sessions_vpa_active ON src_youpi_sessions(payee_vpa, status);
        CREATE INDEX IF NOT EXISTS idx_youpi_sessions_amount ON src_youpi_sessions(amount_paise, status);
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS src_youpi_observations (
          id VARCHAR(64) PRIMARY KEY,
          business_id INTEGER NOT NULL DEFAULT 1,
          source VARCHAR(40) NOT NULL,
          sender VARCHAR(160),
          raw_text TEXT,
          parsed_amount_paise BIGINT,
          parsed_utr VARCHAR(64),
          sender_vpa VARCHAR(160),
          cluster_hash VARCHAR(128) UNIQUE,
          attribution_status VARCHAR(32) NOT NULL DEFAULT 'UNATTRIBUTED',
          matched_session_id VARCHAR(64),
          device_id VARCHAR(64),
          observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_youpi_obs_created ON src_youpi_observations(business_id, created_at DESC);
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS src_youpi_devices (
          id VARCHAR(64) PRIMARY KEY,
          business_id INTEGER NOT NULL DEFAULT 1,
          device_name VARCHAR(120) NOT NULL,
          device_model VARCHAR(120),
          device_secret VARCHAR(160) NOT NULL,
          is_active BOOLEAN NOT NULL DEFAULT TRUE,
          last_heartbeat_at TIMESTAMPTZ,
          last_observation_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS src_youpi_webhook_deliveries (
          delivery_id VARCHAR(128) PRIMARY KEY,
          event VARCHAR(64),
          order_ref VARCHAR(120),
          payment_id VARCHAR(120),
          payload JSONB,
          received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);

      await client.query(`
        CREATE TABLE IF NOT EXISTS src_youpi_audit_logs (
          id BIGSERIAL PRIMARY KEY,
          business_id INTEGER NOT NULL DEFAULT 1,
          session_id VARCHAR(64),
          actor_type VARCHAR(32) NOT NULL DEFAULT 'SYSTEM',
          actor_id INTEGER,
          event_type VARCHAR(64) NOT NULL,
          details JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_youpi_audit_session ON src_youpi_audit_logs(session_id, created_at DESC);
      `);

      // Add safe YouPI tracking columns to src_orders
      await client.query(`
        ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS youpi_session_id VARCHAR(64);
        ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS youpi_utr VARCHAR(64);
        ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS youpi_status VARCHAR(40);
        ALTER TABLE src_orders ADD COLUMN IF NOT EXISTS youpi_settlement_state VARCHAR(40);
      `);

      // Safely expand src_orders.payment_status CHECK constraint to support verification statuses
      await client.query(`
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'src_orders_payment_status_check') THEN
            ALTER TABLE src_orders DROP CONSTRAINT src_orders_payment_status_check;
          END IF;
          ALTER TABLE src_orders
            ADD CONSTRAINT src_orders_payment_status_check
            CHECK (payment_status IN ('pending', 'paid', 'unpaid', 'failed', 'pending_verification', 'under_investigation', 'rejected', 'refunded'));
        EXCEPTION WHEN OTHERS THEN
          NULL;
        END $$;
      `);

      // Seed default row for business_id = 1 with freshly generated observer secrets if empty
      const envFallback = {
        payee_vpa: (process.env.YOUPI_PAYEE_VPA || process.env.DEFAULT_PAYEE_VPA || '').trim(),
        payee_name: (process.env.YOUPI_PAYEE_NAME || 'Shri Ram Clothings').trim(),
        external_api_url: (process.env.YOUPI_API_URL || '').trim(),
        external_portal_url: (process.env.YOUPI_PORTAL_URL || '').trim(),
        external_merchant_id: (process.env.YOUPI_MERCHANT_ID || '').trim(),
        external_api_key: (process.env.YOUPI_MERCHANT_API_KEY || '').trim(),
        external_webhook_secret: (process.env.YOUPI_WEBHOOK_SECRET || '').trim(),
        android_enrollment_secret: (process.env.ANDROID_ENROLLMENT_SECRET || generateSecret(24)).trim(),
        observer_bearer_token: (process.env.YOUPI_OBSERVER_TOKEN || generateSecret(24)).trim(),
      };
      await client.query(
        `INSERT INTO src_youpi_settings (
          business_id, payee_vpa, payee_name, android_enrollment_secret, observer_bearer_token,
          external_api_url, external_portal_url, external_merchant_id, external_api_key, external_webhook_secret
        ) VALUES (1, $1, $2, $3, $4, $5, $6, $7, $8, $9)
        ON CONFLICT (business_id) DO NOTHING`,
        [
          envFallback.payee_vpa, envFallback.payee_name,
          envFallback.android_enrollment_secret, envFallback.observer_bearer_token,
          envFallback.external_api_url, envFallback.external_portal_url,
          envFallback.external_merchant_id, envFallback.external_api_key, envFallback.external_webhook_secret,
        ]
      );

      _schemaReady = true;
      startSweeper();
      console.log('✅ YouPI-PG V2 PostgreSQL schema initialized');
    } catch (err) {
      _schemaPromise = null;
      console.error('❌ YouPI-PG schema init error:', err.message);
      throw err;
    } finally {
      client.release();
    }
  })();

  return _schemaPromise;
}

async function audit(clientOrPool, { businessId = 1, sessionId = null, actorType = 'SYSTEM', actorId = null, eventType, details = {} }) {
  try {
    await (clientOrPool || pool).query(
      `INSERT INTO src_youpi_audit_logs (business_id, session_id, actor_type, actor_id, event_type, details)
       VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
      [businessId, sessionId, actorType, actorId, eventType, JSON.stringify(details || {})]
    );
  } catch {}
}

/**
 * Fetches full settings for a business (env variables act as safe fallbacks when DB fields are blank).
 */
async function getSettings(businessId = 1) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const res = await pool.query('SELECT * FROM src_youpi_settings WHERE business_id = $1 LIMIT 1', [biz]);
  const row = res.rows[0] || {};

  // Build strict tenant-isolated defaults (NEVER copy Shri Ram Clothings branding onto another tenant!)
  let tenantDefaults = { ...DEFAULT_SETTINGS };
  if (biz !== 1) {
    const brand = await getBrandByBusinessId(biz);
    tenantDefaults = {
      ...DEFAULT_SETTINGS,
      business_id: biz,
      payee_vpa: '',
      payee_name: brand.name,
      mcc: '5999',
      app_name: brand.name,
      primary_color: brand.primaryColor || '#0F2142',
      accent_color: brand.accentColor || '#9D174D',
      logo_url: brand.logoUrl || '',
      support_email: brand.email,
      support_phone: brand.phone,
      trust_badge_text: `${brand.name} Verified Direct UPI`,
      footer_guarantee: '100% Secure Online UPI Payment · Zero Gateway Fee',
      hide_powered_by: true,
    };
  }

  const merged = { ...tenantDefaults, ...row };

  // Apply env fallbacks ONLY for primary tenant (so tenant VPAs/secrets stay strictly isolated)
  if (biz === 1 && !merged.payee_vpa && (process.env.YOUPI_PAYEE_VPA || process.env.DEFAULT_PAYEE_VPA)) {
    merged.payee_vpa = (process.env.YOUPI_PAYEE_VPA || process.env.DEFAULT_PAYEE_VPA).trim();
  }
  if (!merged.external_api_url && biz === 1 && process.env.YOUPI_API_URL) {
    merged.external_api_url = process.env.YOUPI_API_URL.trim();
  }
  if (!merged.external_portal_url && biz === 1 && process.env.YOUPI_PORTAL_URL) {
    merged.external_portal_url = process.env.YOUPI_PORTAL_URL.trim();
  }
  if (!merged.external_merchant_id && biz === 1 && process.env.YOUPI_MERCHANT_ID) {
    merged.external_merchant_id = process.env.YOUPI_MERCHANT_ID.trim();
  }
  if (!merged.external_api_key && biz === 1 && process.env.YOUPI_MERCHANT_API_KEY) {
    merged.external_api_key = process.env.YOUPI_MERCHANT_API_KEY.trim();
  }
  if (!merged.external_webhook_secret && biz === 1 && process.env.YOUPI_WEBHOOK_SECRET) {
    merged.external_webhook_secret = process.env.YOUPI_WEBHOOK_SECRET.trim();
  }
  if (!merged.android_enrollment_secret) {
    merged.android_enrollment_secret = generateSecret(24);
  }
  if (!merged.observer_bearer_token) {
    merged.observer_bearer_token = generateSecret(24);
  }
  if (!Array.isArray(merged.receiving_accounts)) {
    merged.receiving_accounts = [];
  }
  return merged;
}

/**
 * Returns safe public branding & checkout settings (NO secrets ever leaked).
 */
async function getPublicConfig(businessId = 1) {
  const s = await getSettings(businessId);
  const health = await getObserverHealth(businessId);
  const isReady = s.mode === 'external'
    ? Boolean(s.external_api_url && s.external_merchant_id && s.external_api_key)
    : core.isValidVpa(s.payee_vpa);

  return {
    enabled: Boolean(s.enabled) && isReady,
    configured: isReady,
    mode: s.mode,
    payeeName: s.payee_name || s.app_name || 'Online Store',
    branding: {
      appName: s.app_name || s.payee_name || 'Online Store',
      primaryColor: s.primary_color || '#0F2142',
      accentColor: s.accent_color || '#9D174D',
      logoUrl: s.logo_url !== undefined ? s.logo_url : '',
      supportEmail: s.support_email || '',
      supportPhone: s.support_phone || '',
      trustBadgeText: s.trust_badge_text || `${s.app_name || 'Verified'} Direct UPI`,
      footerGuarantee: s.footer_guarantee || '100% Secure Online UPI Payment · Zero Gateway Fee',
      hidePoweredBy: s.hide_powered_by !== false,
    },
    timers: {
      activeWindowSec: Number(s.active_window_sec) || 300,
      processingWindowSec: Number(s.processing_window_sec) || 30,
    },
    features: {
      allowUtrSubmission: Boolean(s.allow_utr_submission),
      requireManualReview: Boolean(s.require_manual_review),
      singleSlotQueue: Boolean(s.single_slot_queue_enabled),
      posEnabled: Boolean(s.pos_enabled),
      posCashEnabled: Boolean(s.pos_cash_enabled),
      posCardEnabled: Boolean(s.pos_card_enabled),
    },
    providers: core.UPI_PROVIDERS,
    serverHealth: health,
  };
}

/**
 * Computes active receiving VPA (uses primary active entry from receiving_accounts if present, else payee_vpa).
 */
function resolveActiveVpa(settings) {
  const accounts = Array.isArray(settings.receiving_accounts) ? settings.receiving_accounts : [];
  const activeAcc = accounts.find((a) => a && a.isActive !== false && core.isValidVpa(a.upiId || a.vpa));
  if (activeAcc) {
    return {
      vpa: String(activeAcc.upiId || activeAcc.vpa).trim(),
      payeeName: String(activeAcc.payeeName || settings.payee_name || settings.app_name || 'Online Store').trim(),
      mcc: String(activeAcc.mcc || settings.mcc || '5999').trim(),
    };
  }
  return {
    vpa: String(settings.payee_vpa || '').trim(),
    payeeName: String(settings.payee_name || settings.app_name || 'Online Store').trim(),
    mcc: String(settings.mcc || '5999').trim(),
  };
}

/**
 * Saves admin configuration updates safely (preserves masked/empty secrets).
 */
async function updateSettings(businessId = 1, patch = {}, actorId = null) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const current = await getSettings(biz);

  const next = { ...current };
  const allowedBooleans = [
    'enabled', 'hide_powered_by', 'single_slot_queue_enabled', 'allow_utr_submission',
    'require_manual_review', 'auto_confirm_on_observer', 'pos_enabled', 'pos_cash_enabled',
    'pos_card_enabled', 'android_observer_enabled', 'sms_observer_enabled', 'gmail_alert_enabled',
  ];
  const allowedStrings = [
    'mode', 'payee_vpa', 'payee_name', 'mcc', 'app_name', 'primary_color', 'accent_color',
    'logo_url', 'support_email', 'support_phone', 'trust_badge_text', 'footer_guarantee',
    'external_api_url', 'external_portal_url', 'external_merchant_id', 'external_method',
  ];
  const allowedInts = [
    'active_window_sec', 'processing_window_sec', 'late_grace_sec', 'daily_txn_warning_limit',
  ];

  for (const k of allowedBooleans) {
    if (patch[k] !== undefined) next[k] = patch[k] === true || patch[k] === 'true';
  }
  for (const k of allowedStrings) {
    if (patch[k] !== undefined && patch[k] !== null) next[k] = String(patch[k]).trim();
  }
  for (const k of allowedInts) {
    if (patch[k] !== undefined && Number.isFinite(Number(patch[k]))) {
      next[k] = Math.max(10, Math.min(86400, Math.round(Number(patch[k]))));
    }
  }
  for (const sk of SECRET_FIELDS) {
    if (typeof patch[sk] === 'string' && patch[sk].trim() && !patch[sk].includes('••••')) {
      next[sk] = patch[sk].trim();
    }
  }
  if (patch.regenerate_enrollment_secret === true) {
    next.android_enrollment_secret = generateSecret(24);
  }
  if (patch.regenerate_observer_token === true) {
    next.observer_bearer_token = generateSecret(24);
  }
  if (Array.isArray(patch.receiving_accounts)) {
    next.receiving_accounts = patch.receiving_accounts
      .filter((a) => a && (a.upiId || a.vpa))
      .map((a, idx) => ({
        id: a.id || `acc_${idx + 1}_${Date.now()}`,
        upiId: String(a.upiId || a.vpa).trim(),
        payeeName: String(a.payeeName || next.payee_name || 'Shri Ram Clothings').trim(),
        mcc: String(a.mcc || next.mcc || '5651').trim(),
        isActive: a.isActive !== false,
        dailyLimit: Number(a.dailyLimit || 20),
      }));
  }

  if (next.mode !== 'builtin' && next.mode !== 'external') next.mode = 'builtin';
  if (next.payee_vpa && !core.isValidVpa(next.payee_vpa)) {
    throw Object.assign(new Error(`Invalid UPI ID (VPA): ${next.payee_vpa}. Format must be like shriramclothings@okaxis`), { status: 400 });
  }
  if (next.external_api_url) next.external_api_url = next.external_api_url.replace(/\/+$/, '');
  if (next.external_portal_url) next.external_portal_url = next.external_portal_url.replace(/\/+$/, '');

  await pool.query(
    `INSERT INTO src_youpi_settings (
      business_id, enabled, mode, payee_vpa, payee_name, mcc, app_name, primary_color, accent_color,
      logo_url, support_email, support_phone, trust_badge_text, footer_guarantee, hide_powered_by,
      active_window_sec, processing_window_sec, late_grace_sec, single_slot_queue_enabled,
      allow_utr_submission, require_manual_review, auto_confirm_on_observer,
      pos_enabled, pos_cash_enabled, pos_card_enabled,
      android_observer_enabled, sms_observer_enabled, gmail_alert_enabled,
      android_enrollment_secret, observer_bearer_token,
      external_api_url, external_portal_url, external_merchant_id, external_api_key, external_webhook_secret,
      external_method, daily_txn_warning_limit, receiving_accounts, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,
      $23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38::jsonb,NOW()
    )
    ON CONFLICT (business_id) DO UPDATE SET
      enabled=EXCLUDED.enabled, mode=EXCLUDED.mode, payee_vpa=EXCLUDED.payee_vpa,
      payee_name=EXCLUDED.payee_name, mcc=EXCLUDED.mcc, app_name=EXCLUDED.app_name,
      primary_color=EXCLUDED.primary_color, accent_color=EXCLUDED.accent_color,
      logo_url=EXCLUDED.logo_url, support_email=EXCLUDED.support_email, support_phone=EXCLUDED.support_phone,
      trust_badge_text=EXCLUDED.trust_badge_text, footer_guarantee=EXCLUDED.footer_guarantee,
      hide_powered_by=EXCLUDED.hide_powered_by, active_window_sec=EXCLUDED.active_window_sec,
      processing_window_sec=EXCLUDED.processing_window_sec, late_grace_sec=EXCLUDED.late_grace_sec,
      single_slot_queue_enabled=EXCLUDED.single_slot_queue_enabled,
      allow_utr_submission=EXCLUDED.allow_utr_submission,
      require_manual_review=EXCLUDED.require_manual_review,
      auto_confirm_on_observer=EXCLUDED.auto_confirm_on_observer,
      pos_enabled=EXCLUDED.pos_enabled, pos_cash_enabled=EXCLUDED.pos_cash_enabled,
      pos_card_enabled=EXCLUDED.pos_card_enabled,
      android_observer_enabled=EXCLUDED.android_observer_enabled,
      sms_observer_enabled=EXCLUDED.sms_observer_enabled,
      gmail_alert_enabled=EXCLUDED.gmail_alert_enabled,
      android_enrollment_secret=EXCLUDED.android_enrollment_secret,
      observer_bearer_token=EXCLUDED.observer_bearer_token,
      external_api_url=EXCLUDED.external_api_url, external_portal_url=EXCLUDED.external_portal_url,
      external_merchant_id=EXCLUDED.external_merchant_id, external_api_key=EXCLUDED.external_api_key,
      external_webhook_secret=EXCLUDED.external_webhook_secret, external_method=EXCLUDED.external_method,
      daily_txn_warning_limit=EXCLUDED.daily_txn_warning_limit,
      receiving_accounts=EXCLUDED.receiving_accounts, updated_at=NOW()`,
    [
      biz, next.enabled, next.mode, next.payee_vpa, next.payee_name, next.mcc, next.app_name,
      next.primary_color, next.accent_color, next.logo_url, next.support_email, next.support_phone,
      next.trust_badge_text, next.footer_guarantee, next.hide_powered_by,
      next.active_window_sec, next.processing_window_sec, next.late_grace_sec,
      next.single_slot_queue_enabled, next.allow_utr_submission, next.require_manual_review,
      next.auto_confirm_on_observer, next.pos_enabled, next.pos_cash_enabled, next.pos_card_enabled,
      next.android_observer_enabled, next.sms_observer_enabled, next.gmail_alert_enabled,
      next.android_enrollment_secret, next.observer_bearer_token,
      next.external_api_url, next.external_portal_url, next.external_merchant_id,
      next.external_api_key, next.external_webhook_secret, next.external_method,
      next.daily_txn_warning_limit, JSON.stringify(next.receiving_accounts),
    ]
  );

  // Keep src_homepage_settings payment_youpi_enabled in sync for Checkout.jsx!
  try {
    await pool.query(
      `INSERT INTO src_homepage_settings (business_id, key, value, updated_at)
       VALUES ($1, 'payment_youpi_enabled', $2, NOW())
       ON CONFLICT (business_id, key) DO UPDATE SET value = $2, updated_at = NOW()`,
      [biz, next.enabled ? 'true' : 'false']
    );
  } catch {}

  await audit(pool, { businessId: biz, actorType: 'ADMIN', actorId, eventType: 'SETTINGS_UPDATED', details: { mode: next.mode, enabled: next.enabled, payee_vpa: next.payee_vpa } });
  return next;
}

/**
 * Computes real-time 3-tier observer health (GREEN / YELLOW / RED).
 */
async function getObserverHealth(businessId = 1) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  let androidHealthy = false;
  let gmailHealthy = false;
  let smsHealthy = false;
  try {
    const devRes = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM src_youpi_devices
       WHERE business_id = $1 AND is_active = TRUE AND last_heartbeat_at >= NOW() - INTERVAL '5 minutes'`,
      [biz]
    );
    androidHealthy = (devRes.rows[0]?.cnt || 0) > 0;

    const obsRes = await pool.query(
      `SELECT source, MAX(created_at) AS last_at FROM src_youpi_observations
       WHERE business_id = $1 AND created_at >= NOW() - INTERVAL '24 hours'
       GROUP BY source`,
      [biz]
    );
    for (const r of obsRes.rows) {
      if (r.source === 'GMAIL') gmailHealthy = true;
      if (r.source === 'SMS_GATEWAY' || r.source === 'GOOGLE_MESSAGES') smsHealthy = true;
    }
  } catch {}

  const anySms = androidHealthy || smsHealthy;
  if (anySms && gmailHealthy) {
    return { status: 'WORKING', tier: 'GREEN', label: 'Auto-Verify Online', androidHealthy, smsHealthy: anySms, gmailHealthy };
  }
  if (anySms || gmailHealthy) {
    return { status: 'BUSY', tier: 'YELLOW', label: 'Partial Auto-Verify', androidHealthy, smsHealthy: anySms, gmailHealthy };
  }
  return { status: 'MANUAL', tier: 'YELLOW', label: 'Manual UTR Verification Active', androidHealthy: false, smsHealthy: false, gmailHealthy: false };
}

/**
 * Atomic Single-Slot FIFO Queue Promotion.
 * When an active/processing session terminates, promote the oldest QUEUED session on the same VPA.
 */
async function promoteNextInQueue(client, businessId, payeeVpa, activeWindowSec = 300) {
  if (!payeeVpa) return null;
  const activeCheck = await client.query(
    `SELECT id FROM src_youpi_sessions
     WHERE business_id = $1 AND payee_vpa = $2 AND status IN ('ACTIVE', 'PROCESSING')
     LIMIT 1`,
    [businessId, payeeVpa]
  );
  if (activeCheck.rows.length > 0) return null;

  const nextRes = await client.query(
    `SELECT * FROM src_youpi_sessions
     WHERE business_id = $1 AND payee_vpa = $2 AND status = 'QUEUED'
     ORDER BY queue_position ASC, created_at ASC
     LIMIT 1 FOR UPDATE`,
    [businessId, payeeVpa]
  );
  if (!nextRes.rows.length) return null;

  const nextSession = nextRes.rows[0];
  const expiresAt = new Date(Date.now() + activeWindowSec * 1000);
  await client.query(
    `UPDATE src_youpi_sessions
     SET status = 'ACTIVE', queue_position = 0, activated_at = NOW(), expires_at = $1, updated_at = NOW()
     WHERE id = $2`,
    [expiresAt, nextSession.id]
  );

  // Re-number remaining queued sessions
  await client.query(
    `WITH ranked AS (
       SELECT id, ROW_NUMBER() OVER (ORDER BY queue_position ASC, created_at ASC) AS rn
       FROM src_youpi_sessions
       WHERE business_id = $1 AND payee_vpa = $2 AND status = 'QUEUED'
     )
     UPDATE src_youpi_sessions s SET queue_position = r.rn, updated_at = NOW()
     FROM ranked r WHERE s.id = r.id`,
    [businessId, payeeVpa]
  );

  emitRealtime(businessId, 'youpi:session_updated', { sessionId: nextSession.id, status: 'ACTIVE', expiresAt: expiresAt.toISOString() });
  emitRealtime(businessId, 'youpi:queue_updated', { payeeVpa });
  return nextSession;
}

/**
 * Server-authoritative expiration sweeper (runs every 5s).
 */
async function sweepExpiredSessions() {
  try {
    const expiredActive = await pool.query(
      `UPDATE src_youpi_sessions
       SET status = 'EXPIRED', updated_at = NOW()
       WHERE status = 'ACTIVE' AND expires_at IS NOT NULL AND expires_at <= NOW()
       RETURNING id, business_id, payee_vpa, order_id, order_ref`
    );
    const failedProc = await pool.query(
      `UPDATE src_youpi_sessions
       SET status = 'FAILED', updated_at = NOW()
       WHERE status = 'PROCESSING' AND processing_expires_at IS NOT NULL AND processing_expires_at <= NOW()
       RETURNING id, business_id, payee_vpa, order_id, order_ref`
    );

    const touched = [...expiredActive.rows, ...failedProc.rows];
    if (!touched.length) return;

    const client = await pool.connect();
    try {
      for (const row of touched) {
        const s = await getSettings(row.business_id);
        await promoteNextInQueue(client, row.business_id, row.payee_vpa, Number(s.active_window_sec) || 300);
        if (row.order_id) {
          const newStatus = expiredActive.rows.some((x) => x.id === row.id) ? 'EXPIRED' : 'FAILED';
          await client.query(
            `UPDATE src_orders SET youpi_status = $1, updated_at = NOW() WHERE id = $2 AND payment_status IN ('pending', 'unpaid')`,
            [newStatus, row.order_id]
          ).catch(() => {});
          emitRealtime(row.business_id, 'youpi:session_updated', { sessionId: row.id, orderRef: row.order_ref, status: newStatus });
        }
      }
    } finally {
      client.release();
    }
  } catch {}
}

function startSweeper() {
  if (_sweeperTimer) return;
  _sweeperTimer = setInterval(sweepExpiredSessions, 5000);
  if (typeof _sweeperTimer.unref === 'function') _sweeperTimer.unref();
}

/**
 * Formats a DB session row into a clean customer-safe API view.
 */
async function serializeSession(session, settings, { includeQrSvg = false } = {}) {
  const now = Date.now();
  let timeRemainingSeconds = 0;
  if (session.status === 'ACTIVE' && session.expires_at) {
    timeRemainingSeconds = Math.max(0, Math.ceil((new Date(session.expires_at).getTime() - now) / 1000));
  } else if (session.status === 'PROCESSING' && session.processing_expires_at) {
    timeRemainingSeconds = Math.max(0, Math.ceil((new Date(session.processing_expires_at).getTime() - now) / 1000));
  } else if (session.status === 'QUEUED') {
    timeRemainingSeconds = Math.max(60, Number(session.queue_position || 1) * 90);
  }

  const amountPaise = BigInt(session.amount_paise || 0);
  const upiUri = session.upi_uri || null;
  let qrSvg = null;
  if (includeQrSvg && upiUri && session.status === 'ACTIVE') {
    try {
      qrSvg = await core.buildQrSvg(upiUri, {
        dark: settings.primary_color || '#1a1a18',
        light: '#ffffff',
        margin: 2,
        width: 260,
      });
    } catch {}
  }

  const intentLinks = upiUri && core.isValidVpa(session.payee_vpa)
    ? core.UPI_PROVIDERS.map((p) => ({
        ...p,
        intentUri: core.buildUpiIntentUri({
          payeeVpa: session.payee_vpa,
          payeeName: session.payee_name || settings.payee_name || settings.app_name || 'Online Store',
          amountPaise,
          transactionRef: session.order_ref,
          mcc: settings.mcc,
          packageName: p.packageName,
        }),
      }))
    : [];

  return {
    sessionId: session.id,
    paymentId: session.id,
    source: session.source,
    orderId: session.order_id,
    orderRef: session.order_ref,
    amount: core.toRupeesString(amountPaise),
    amountPaise: amountPaise.toString(),
    currency: session.currency || 'INR',
    method: session.method,
    status: session.status,
    settlementState: session.settlement_state,
    queuePosition: Number(session.queue_position || 0),
    payeeVpa: session.payee_vpa,
    payeeName: session.payee_name || settings.payee_name || settings.app_name || 'Online Store',
    upiUri: session.status === 'ACTIVE' ? upiUri : null,
    qrSvg,
    intentLinks,
    customerUtr: session.customer_utr || null,
    observedUtr: session.observed_utr || null,
    verificationLevel: Number(session.verification_level || 0),
    verificationSources: session.verification_sources || [],
    verificationTag: session.verification_tag || 'UNVERIFIED',
    timeRemainingSeconds,
    expiresAt: session.expires_at ? new Date(session.expires_at).toISOString() : null,
    processingExpiresAt: session.processing_expires_at ? new Date(session.processing_expires_at).toISOString() : null,
    serverNow: new Date().toISOString(),
    isTerminal: core.TERMINAL_STATUSES.has(session.status),
    externalCheckoutUrl: session.external_checkout_url || null,
    rejectionReason: session.rejection_reason || null,
    branding: {
      appName: settings.app_name || settings.payee_name || 'Online Store',
      primaryColor: settings.primary_color || '#0F2142',
      accentColor: settings.accent_color || '#9D174D',
      logoUrl: settings.logo_url !== undefined ? settings.logo_url : '',
      supportEmail: settings.support_email || '',
      supportPhone: settings.support_phone || '',
      trustBadgeText: settings.trust_badge_text || `${settings.app_name || 'Verified'} Direct UPI`,
      footerGuarantee: settings.footer_guarantee || '100% Secure Online UPI Payment · Zero Gateway Fee',
      hidePoweredBy: settings.hide_powered_by !== false,
    },
    allowUtrSubmission: Boolean(settings.allow_utr_submission),
    mode: settings.mode,
    returnUrl: session.return_url || null,
  };
}

/**
 * Creates a YouPI-PG session (supports both built-in engine & external YouPI-PG server).
 */
async function createPaymentSession({
  businessId = 1,
  source = 'website',
  orderId = null,
  orderRef,
  userId = null,
  customerName = null,
  customerPhone = null,
  customerEmail = null,
  amountRupees,
  currency = 'INR',
  method = 'UPI',
  returnUrl = null,
  metadata = {},
  bypassQueue = false,
}) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const settings = await getSettings(biz);
  if (!settings.enabled) {
    throw Object.assign(new Error('YouPI-PG Direct UPI payments are currently disabled in Admin Settings.'), { status: 400 });
  }

  const amountPaise = core.toPaise(amountRupees);
  const sessionId = 'yp_' + crypto.randomUUID().replace(/-/g, '').slice(0, 24);
  const activeVpa = resolveActiveVpa(settings);

  // ── EXTERNAL YouPI-PG SERVER MODE ──────────────────────────────────────────
  if (settings.mode === 'external' && settings.external_api_url && settings.external_merchant_id && settings.external_api_key) {
    const reqMethod = method === 'UPI' ? (settings.external_method || 'MANUAL_UPI') : method;
    const apiBase = settings.external_api_url.replace(/\/+$/, '');
    const idempotencyKey = `src_${orderRef}_${amountPaise.toString()}`;
    const extRes = await axios.post(
      `${apiBase}/api/v1/payments`,
      {
        orderId: orderRef,
        amount: core.toRupeesString(amountPaise),
        currency,
        method: reqMethod,
        ...(returnUrl ? { returnUrl } : {}),
        customer: { name: customerName, email: customerEmail, mobileNumber: customerPhone },
        metadata: { ...metadata, source, businessId: biz, srOrderId: orderId },
      },
      {
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'X-Merchant-Id': settings.external_merchant_id,
          'X-Merchant-Key': settings.external_api_key,
          'Idempotency-Key': idempotencyKey,
        },
      }
    );

    const ext = extRes.data || {};
    const checkoutUrl = ext.checkoutUrl || (settings.external_portal_url ? `${settings.external_portal_url}/checkout/${ext.paymentId}` : null);
    const insertRes = await pool.query(
      `INSERT INTO src_youpi_sessions (
        id, business_id, source, order_id, order_ref, user_id, customer_name, customer_phone, customer_email,
        amount_paise, currency, method, status, settlement_state, queue_position,
        payee_vpa, payee_name, external_payment_id, external_checkout_url, return_url, metadata
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'NOT_RECONCILED',0,$14,$15,$16,$17,$18,$19::jsonb)
      RETURNING *`,
      [
        sessionId, biz, source, orderId, orderRef, userId, customerName, customerPhone, customerEmail,
        amountPaise.toString(), currency, reqMethod, ext.status || 'INITIATED',
        activeVpa.vpa || null, activeVpa.payeeName, ext.paymentId || null, checkoutUrl,
        returnUrl, JSON.stringify({ ...metadata, mode: 'external' }),
      ]
    );
    if (orderId) {
      await pool.query(
        `UPDATE src_orders SET youpi_session_id=$1, youpi_status=$2, youpi_settlement_state='NOT_RECONCILED', updated_at=NOW() WHERE id=$3`,
        [sessionId, ext.status || 'INITIATED', orderId]
      ).catch(() => {});
    }
    await audit(pool, { businessId: biz, sessionId, eventType: 'EXTERNAL_SESSION_CREATED', details: { externalPaymentId: ext.paymentId, orderRef } });
    return serializeSession(insertRes.rows[0], settings, { includeQrSvg: false });
  }

  // ── BUILT-IN NATIVE YouPI-PG ENGINE MODE ───────────────────────────────────
  if (!core.isValidVpa(activeVpa.vpa)) {
    throw Object.assign(
      new Error('YouPI-PG Payee UPI ID (VPA) is not configured yet. Please set it in Admin → Payment Settings → YouPI-PG Setup.'),
      { status: 400 }
    );
  }

  const upiUri = core.buildUpiUri({
    payeeVpa: activeVpa.vpa,
    payeeName: activeVpa.payeeName,
    amountPaise,
    transactionRef: orderRef,
    mcc: activeVpa.mcc,
    currency,
  });

  const activeWindowSec = Number(settings.active_window_sec) || 300;
  const isCounterCashCard = method === 'CASH_COUNTER' || method === 'CARD_COUNTER';
  const useQueue = Boolean(settings.single_slot_queue_enabled) && !bypassQueue && !isCounterCashCard;

  const client = await pool.connect();
  let session;
  try {
    await client.query('BEGIN');
    let status = 'ACTIVE';
    let queuePosition = 0;
    let activatedAt = new Date();
    let expiresAt = new Date(Date.now() + activeWindowSec * 1000);

    if (useQueue) {
      // Check active slot atomically using advisory lock scoped to business + VPA
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`youpi_slot:${biz}:${activeVpa.vpa}`]);
      const busyRes = await client.query(
        `SELECT id FROM src_youpi_sessions
         WHERE business_id = $1 AND payee_vpa = $2 AND status IN ('ACTIVE', 'PROCESSING')
         AND (expires_at IS NULL OR expires_at > NOW() OR processing_expires_at > NOW())
         LIMIT 1`,
        [biz, activeVpa.vpa]
      );
      if (busyRes.rows.length > 0) {
        const posRes = await client.query(
          `SELECT COALESCE(MAX(queue_position), 0)::int + 1 AS next_pos
           FROM src_youpi_sessions WHERE business_id = $1 AND payee_vpa = $2 AND status = 'QUEUED'`,
          [biz, activeVpa.vpa]
        );
        status = 'QUEUED';
        queuePosition = posRes.rows[0].next_pos;
        activatedAt = null;
        expiresAt = null;
      }
    }

    const insertRes = await client.query(
      `INSERT INTO src_youpi_sessions (
        id, business_id, source, order_id, order_ref, user_id, customer_name, customer_phone, customer_email,
        amount_paise, currency, method, status, settlement_state, queue_position,
        payee_vpa, payee_name, upi_uri, return_url, activated_at, expires_at, metadata
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'NOT_RECONCILED',$14,$15,$16,$17,$18,$19,$20,$21::jsonb)
      RETURNING *`,
      [
        sessionId, biz, source, orderId, orderRef, userId, customerName, customerPhone, customerEmail,
        amountPaise.toString(), currency, method, status, queuePosition,
        activeVpa.vpa, activeVpa.payeeName, upiUri, returnUrl, activatedAt, expiresAt,
        JSON.stringify({ ...metadata, mode: 'builtin' }),
      ]
    );
    session = insertRes.rows[0];

    if (orderId) {
      await client.query(
        `UPDATE src_orders SET youpi_session_id=$1, youpi_status=$2, youpi_settlement_state='NOT_RECONCILED', updated_at=NOW() WHERE id=$3`,
        [sessionId, status, orderId]
      ).catch(() => {});
    }

    await audit(client, { businessId: biz, sessionId, eventType: 'SESSION_CREATED', details: { source, orderRef, amountPaise: amountPaise.toString(), status, queuePosition } });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  emitRealtime(biz, 'youpi:session_updated', { sessionId: session.id, orderRef, status: session.status, queuePosition: session.queue_position });
  if (source !== 'website') {
    emitRealtime(biz, 'youpi:counter_pending', { sessionId: session.id, orderRef, amount: core.toRupeesString(amountPaise), method, status: session.status });
  }
  return serializeSession(session, settings, { includeQrSvg: true });
}

/**
 * Transitions ACTIVE -> PROCESSING (starts decoupled 30s server-authoritative verification window).
 */
async function markPaymentDone(sessionId) {
  await ensureSchema();
  const sRes = await pool.query('SELECT * FROM src_youpi_sessions WHERE id = $1 LIMIT 1', [sessionId]);
  if (!sRes.rows.length) throw Object.assign(new Error('Payment session not found'), { status: 404 });
  const session = sRes.rows[0];
  const settings = await getSettings(session.business_id);

  if (core.TERMINAL_STATUSES.has(session.status)) {
    return serializeSession(session, settings, { includeQrSvg: true });
  }
  if (session.status === 'QUEUED') {
    throw Object.assign(new Error('Please wait for your turn in the queue before paying.'), { status: 409 });
  }
  if (session.status === 'PROCESSING') {
    return serializeSession(session, settings, { includeQrSvg: false });
  }

  const procSec = Number(settings.processing_window_sec) || 30;
  const procExpires = new Date(Date.now() + procSec * 1000);
  const up = await pool.query(
    `UPDATE src_youpi_sessions
     SET status = 'PROCESSING', processing_expires_at = $1, updated_at = NOW()
     WHERE id = $2 RETURNING *`,
    [procExpires, sessionId]
  );
  await audit(pool, { businessId: session.business_id, sessionId, actorType: 'CUSTOMER', eventType: 'PAYMENT_DONE_CLICKED', details: { procExpires } });
  emitRealtime(session.business_id, 'youpi:session_updated', { sessionId, orderRef: session.order_ref, status: 'PROCESSING', processingExpiresAt: procExpires.toISOString() });
  return serializeSession(up.rows[0], settings, { includeQrSvg: false });
}

/**
 * Customer submits a 12-digit UTR / UPI reference number as a payment claim.
 * Moves session -> MANUAL_REVIEW and order -> pending_verification (NEVER auto-marks paid without bank review!).
 */
async function submitCustomerUtr(sessionId, rawUtr) {
  await ensureSchema();
  const utr = String(rawUtr || '').trim();
  if (!core.isValidUtr(utr)) {
    throw Object.assign(new Error('Please enter a valid 12-digit UTR / UPI reference number (6-35 alphanumeric chars).'), { status: 400 });
  }

  const client = await pool.connect();
  let updated;
  try {
    await client.query('BEGIN');
    const sRes = await client.query('SELECT * FROM src_youpi_sessions WHERE id = $1 FOR UPDATE', [sessionId]);
    if (!sRes.rows.length) throw Object.assign(new Error('Payment session not found'), { status: 404 });
    const session = sRes.rows[0];
    const settings = await getSettings(session.business_id);

    if (['RECONCILED', 'SUCCESS', 'OBSERVED_SUCCESS'].includes(session.status)) {
      await client.query('COMMIT');
      return serializeSession(session, settings, { includeQrSvg: false });
    }

    const up = await client.query(
      `UPDATE src_youpi_sessions
       SET customer_utr = $1, status = 'MANUAL_REVIEW', verification_tag = 'UTR_CLAIMED_PENDING_REVIEW',
           completed_at = COALESCE(completed_at, NOW()), updated_at = NOW()
       WHERE id = $2 RETURNING *`,
      [utr, sessionId]
    );
    updated = up.rows[0];

    if (session.order_id) {
      await client.query(
        `UPDATE src_orders
         SET payment_status = 'pending_verification', youpi_utr = $1, youpi_status = 'MANUAL_REVIEW',
             youpi_settlement_state = 'NOT_RECONCILED', updated_at = NOW()
         WHERE id = $2 AND payment_status NOT IN ('paid')`,
        [utr, session.order_id]
      );
    }

    // Record manual UTR observation
    await client.query(
      `INSERT INTO src_youpi_observations (id, business_id, source, raw_text, parsed_amount_paise, parsed_utr, attribution_status, matched_session_id)
       VALUES ($1,$2,'MANUAL_UTR',$3,$4,$5,'ATTRIBUTED',$6)`,
      ['obs_' + crypto.randomUUID().slice(0, 16), session.business_id, `Customer submitted UTR: ${utr}`, session.amount_paise, utr, sessionId]
    );

    await promoteNextInQueue(client, session.business_id, session.payee_vpa, Number(settings.active_window_sec) || 300);
    await audit(client, { businessId: session.business_id, sessionId, actorType: 'CUSTOMER', eventType: 'UTR_SUBMITTED', details: { utr } });
    await client.query('COMMIT');

    // Notify admin non-blocking
    notifyAdminNewOrder({
      orderId: `${session.order_ref} (UTR Claim: ${utr})`,
      customerName: session.customer_name || 'Customer',
      total: Number(core.toRupeesString(session.amount_paise)),
      paymentMethod: 'youpi_upi (VERIFY)',
      itemCount: 1,
    }).catch(() => {});

    emitRealtime(session.business_id, 'youpi:session_updated', { sessionId, orderRef: session.order_ref, status: 'MANUAL_REVIEW', customerUtr: utr });
    emitRealtime(session.business_id, 'youpi:admin_review_needed', { sessionId, orderRef: session.order_ref, utr, amount: core.toRupeesString(session.amount_paise) });
    return serializeSession(updated, settings, { includeQrSvg: false });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Cancels a session and immediately promotes the next queued buyer.
 */
async function cancelSession(sessionId, reason = 'Customer cancelled checkout') {
  await ensureSchema();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const sRes = await client.query('SELECT * FROM src_youpi_sessions WHERE id = $1 FOR UPDATE', [sessionId]);
    if (!sRes.rows.length) throw Object.assign(new Error('Payment session not found'), { status: 404 });
    const session = sRes.rows[0];
    const settings = await getSettings(session.business_id);

    if (core.TERMINAL_STATUSES.has(session.status)) {
      await client.query('COMMIT');
      return serializeSession(session, settings, { includeQrSvg: false });
    }

    const up = await client.query(
      `UPDATE src_youpi_sessions
       SET status = 'CANCELLED', rejection_reason = $1, completed_at = NOW(), updated_at = NOW()
       WHERE id = $2 RETURNING *`,
      [String(reason).slice(0, 200), sessionId]
    );
    if (session.order_id) {
      await client.query(
        `UPDATE src_orders SET youpi_status = 'CANCELLED', updated_at = NOW() WHERE id = $1 AND payment_status IN ('pending', 'unpaid')`,
        [session.order_id]
      ).catch(() => {});
    }
    await promoteNextInQueue(client, session.business_id, session.payee_vpa, Number(settings.active_window_sec) || 300);
    await audit(client, { businessId: session.business_id, sessionId, actorType: 'CUSTOMER', eventType: 'SESSION_CANCELLED', details: { reason } });
    await client.query('COMMIT');

    emitRealtime(session.business_id, 'youpi:session_updated', { sessionId, orderRef: session.order_ref, status: 'CANCELLED' });
    return serializeSession(up.rows[0], settings, { includeQrSvg: false });
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Atomic Website Order Fulfillment Hook (reuses Shri Ram Clothings' exact Paytm fulfillment flow!).
 * Idempotent: if order is already 'paid', returns cleanly without double-deducting stock.
 */
async function fulfillWebsiteOrder(orderId, { utr = null, sessionId = null, settlementState = 'RECONCILED', sourceLabel = 'YouPI-PG Direct UPI' } = {}) {
  if (!orderId) return { skipped: true };
  const client = await pool.connect();
  let order = null;
  let itemsRows = [];
  try {
    await client.query('BEGIN');
    const oRes = await client.query('SELECT * FROM src_orders WHERE id = $1 FOR UPDATE', [orderId]);
    if (!oRes.rows.length) {
      await client.query('ROLLBACK');
      return { skipped: true, reason: 'ORDER_NOT_FOUND' };
    }
    order = oRes.rows[0];
    if (order.payment_status === 'paid') {
      await client.query('COMMIT');
      return { alreadyPaid: true, order };
    }

    await client.query(
      `UPDATE src_orders
       SET payment_status = 'paid', status = 'confirmed',
           youpi_session_id = COALESCE($1, youpi_session_id),
           youpi_utr = COALESCE($2, youpi_utr),
           youpi_status = 'RECONCILED',
           youpi_settlement_state = $3,
           updated_at = NOW()
       WHERE id = $4`,
      [sessionId, utr, settlementState, order.id]
    );

    const itemsRes = await client.query('SELECT * FROM src_order_items WHERE order_id = $1', [order.id]);
    itemsRows = itemsRes.rows;
    for (const item of itemsRows) {
      await adjustVariantStock(client, {
        variantId: item.variant_id,
        delta: -Number(item.quantity),
        reason: 'youpi_upi_order_paid',
        referenceType: 'order',
        referenceId: order.order_id,
        actorId: order.user_id || null,
      });
    }

    if (order.coupon_code) {
      await client.query('UPDATE src_coupons SET used_count = used_count + 1 WHERE code = $1', [order.coupon_code]);
    }
    await client.query(
      `UPDATE src_employee_benefit_transactions SET payment_status = 'paid', updated_at = NOW() WHERE order_id = $1`,
      [order.id]
    ).catch(() => {});

    await client.query(
      `INSERT INTO src_notifications (user_id, message, type) VALUES ($1,$2,'order') ON CONFLICT DO NOTHING`,
      [order.user_id, `Order #${order.order_id} payment verified! Total: ₹${order.total}${utr ? ` · UTR: ${utr}` : ''}`]
    ).catch(() => {});

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  // Non-blocking post-commit side effects
  if (invalidateCache) invalidateCache('products:*').catch(() => {});
  try {
    const io = realtime.get?.();
    if (io) {
      const room = `business:${order.business_id || 1}`;
      io.to(room).emit('stock:updated', {
        source: 'WEBSITE',
        order_id: order.order_id,
        variants: itemsRows.map((it) => ({ product_id: it.product_id, variant_id: it.variant_id, delta: -Number(it.quantity) })),
        updated_at: new Date().toISOString(),
      });
      io.to(room).emit('order:created', {
        source: 'WEBSITE',
        order_id: order.order_id,
        total: order.total,
        status: 'confirmed',
        created_at: new Date().toISOString(),
      });
    }
  } catch {}

  try {
    const ShippingOrch = require('./ShippingOrchestratorService');
    ShippingOrch.emitShippingEvent('shipping:order_received', { order_id: order.id, order_code: order.order_id, total: order.total });
    ShippingOrch.triggerAutoPrintIfEligible('order_received', { orderId: order.id, actorId: order.user_id || null }).catch(() => {});
  } catch {}

  attributeConversion(order.id, order.total, order.inf_session_token, null).catch(() => {});

  const orderBrand = await getBrandByBusinessId(order.business_id || 1).catch(() => null);
  pool.query('SELECT name, email FROM src_users WHERE id = $1', [order.user_id]).then((userRes) => {
    const custName = userRes.rows[0]?.name || order.full_name || 'Customer';
    const custEmail = userRes.rows[0]?.email || order.email;
    const runBranded = (fn) => (orderBrand ? runWithTenantBrand(orderBrand, fn) : fn());
    runBranded(() => {
      if (custEmail) sendOrderEmail(custEmail, custName, order.order_id, order.total, itemsRows).catch(() => {});

      notifyAdminNewOrder({
        orderId: order.order_id,
        customerName: custName,
        total: order.total,
        paymentMethod: sourceLabel,
        itemCount: itemsRows.length,
      }).catch(() => {});

      try {
        const bizSvc = require('./businessEventService');
        bizSvc.recordBusinessEvent({
          idempotencyKey: `order.created:${order.id}`,
          eventType: 'order.created',
          source: 'website',
          title: `New Paid Order — #${order.order_id}`,
          message: `${custName} · ₹${bizSvc.formatCurrency(order.total)} · Paid via ${sourceLabel}${utr ? ` (UTR ${utr})` : ''}`,
          entityType: 'order',
          entityId: String(order.order_id),
          actorUserId: order.user_id || null,
          metadata: { businessId: order.business_id || 1, dbOrderId: order.id, total: order.total, paymentMethod: 'youpi_upi', utr },
        }).catch(() => {});
      } catch {}
    });
  }).catch(() => {});

  // Notify sellers
  pool.query(
    `SELECT soi.*, u.email AS seller_email, u.name AS seller_name
     FROM src_seller_order_items soi
     JOIN src_seller_profiles sp ON sp.id = soi.seller_id
     JOIN src_users u ON u.id = sp.user_id
     WHERE soi.order_id = $1`,
    [order.id]
  ).then((sRes) => {
    const brandName = orderBrand?.shortName || 'Shri Ram Clothings';
    const runBranded = (fn) => (orderBrand ? runWithTenantBrand(orderBrand, fn) : fn());
    for (const item of sRes.rows) {
      runBranded(() => sendMail(
        item.seller_email,
        `New Order Received – #${order.order_id} | ${brandName}`,
        sellerNewOrder(item.seller_name, {
          order_id: order.order_id, title: item.title, size: item.size,
          quantity: item.quantity, line_total: item.line_total, seller_payout: item.seller_payout,
          order_date: new Date(),
        }),
        [],
        orderBrand ? { brand: orderBrand } : {}
      ).catch(() => {}));
    }
  }).catch(() => {});

  sendPushToUser(order.user_id, {
    title: 'Payment Verified — Order Confirmed',
    body: `Order #${order.order_id} is confirmed! Total: ₹${order.total}`,
    icon: orderBrand?.logoUrl || '/logo.png',
    badge: orderBrand?.logoUrl || '/logo.png',
    data: { url: '/orders' },
    tag: `order-${order.order_id}`,
  }).catch(() => {});

  getOrCreateTrackingLink(order.id).then((link) => {
    const { getPublicBackendUrl, getPublicSiteUrl } = require('../utils/publicUrls');
    const siteBase = (orderBrand && !orderBrand.isPrimary) ? orderBrand.website : getPublicSiteUrl();
    const trackingUrl = link.utm_slug ? `${getPublicBackendUrl()}/t/${link.utm_slug}` : `${siteBase}/order-track/${link.token}`;
    sendOrderConfirmation(order.id, order.user_id, trackingUrl).catch(() => {});
  }).catch(() => {
    sendOrderConfirmation(order.id, order.user_id).catch(() => {});
  });

  // Auto-generate & send invoice
  setTimeout(async () => {
    try {
      const { generateAndSaveInvoice } = require('../controllers/invoiceController');
      const gen = await generateAndSaveInvoice(order.id);
      if (gen.success) await sendInvoiceAutomatically(order.id, order.user_id);
    } catch {}
  }, 1500);

  return { fulfilled: true, order };
}

/**
 * Admin bank-review decision for a payment session (verified / rejected / under_investigation).
 */
async function adminDecideSession(sessionId, { decision, note = '', utr = null, actorId = null }) {
  await ensureSchema();
  const valid = ['verified', 'rejected', 'under_investigation'];
  if (!valid.includes(decision)) {
    throw Object.assign(new Error(`Invalid decision. Use one of: ${valid.join(', ')}`), { status: 400 });
  }
  if (decision === 'rejected' && !String(note || '').trim()) {
    throw Object.assign(new Error('A rejection reason is required.'), { status: 400 });
  }

  const client = await pool.connect();
  let session;
  try {
    await client.query('BEGIN');
    const sRes = await client.query('SELECT * FROM src_youpi_sessions WHERE id = $1 FOR UPDATE', [sessionId]);
    if (!sRes.rows.length) throw Object.assign(new Error('Payment session not found'), { status: 404 });
    session = sRes.rows[0];
    const settings = await getSettings(session.business_id);

    const effectiveUtr = utr || session.observed_utr || session.customer_utr || null;
    if (decision === 'verified') {
      const up = await client.query(
        `UPDATE src_youpi_sessions
         SET status = 'RECONCILED', settlement_state = 'RECONCILED',
             observed_utr = COALESCE($1, observed_utr),
             verification_tag = 'ADMIN_BANK_VERIFIED',
             admin_note = $2, reviewed_by = $3, reviewed_at = NOW(), completed_at = COALESCE(completed_at, NOW()),
             updated_at = NOW()
         WHERE id = $4 RETURNING *`,
        [effectiveUtr, note || 'Verified against bank statement/app', actorId, sessionId]
      );
      session = up.rows[0];
      await promoteNextInQueue(client, session.business_id, session.payee_vpa, Number(settings.active_window_sec) || 300);
    } else if (decision === 'under_investigation') {
      const up = await client.query(
        `UPDATE src_youpi_sessions
         SET status = 'MANUAL_REVIEW', verification_tag = 'UNDER_INVESTIGATION',
             admin_note = $1, reviewed_by = $2, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $3 RETURNING *`,
        [note || 'Under bank investigation', actorId, sessionId]
      );
      session = up.rows[0];
      if (session.order_id) {
        await client.query(
          `UPDATE src_orders SET payment_status = 'under_investigation', youpi_status = 'MANUAL_REVIEW', updated_at = NOW() WHERE id = $1 AND payment_status != 'paid'`,
          [session.order_id]
        );
      }
    } else if (decision === 'rejected') {
      const up = await client.query(
        `UPDATE src_youpi_sessions
         SET status = 'FAILED', rejection_reason = $1, admin_note = $1,
             reviewed_by = $2, reviewed_at = NOW(), completed_at = NOW(), updated_at = NOW()
         WHERE id = $3 RETURNING *`,
        [note, actorId, sessionId]
      );
      session = up.rows[0];
      if (session.order_id) {
        await client.query(
          `UPDATE src_orders SET payment_status = 'rejected', youpi_status = 'FAILED', updated_at = NOW() WHERE id = $1 AND payment_status != 'paid'`,
          [session.order_id]
        );
        notifyAdminPaymentFailed?.({ orderId: session.order_ref, amount: core.toRupeesString(session.amount_paise), reason: note })?.catch?.(() => {});
      }
      await promoteNextInQueue(client, session.business_id, session.payee_vpa, Number(settings.active_window_sec) || 300);
    }

    await audit(client, { businessId: session.business_id, sessionId, actorType: 'ADMIN', actorId, eventType: `ADMIN_${decision.toUpperCase()}`, details: { note, utr: effectiveUtr } });
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if (decision === 'verified' && session.order_id && session.source === 'website') {
    await fulfillWebsiteOrder(session.order_id, {
      utr: session.observed_utr || session.customer_utr,
      sessionId: session.id,
      settlementState: 'RECONCILED',
      sourceLabel: 'YouPI-PG Direct UPI',
    });
  }

  emitRealtime(session.business_id, 'youpi:session_updated', {
    sessionId: session.id,
    orderRef: session.order_ref,
    status: session.status,
    settlementState: session.settlement_state,
    utr: session.observed_utr || session.customer_utr,
  });

  const settings = await getSettings(session.business_id);
  return serializeSession(session, settings, { includeQrSvg: false });
}

/**
 * Processes incoming bank SMS / Android notification / Gmail credit observation.
 * Deduplicates by cluster_hash, increments verification level (L1 -> L2 -> L3),
 * and deterministically matches exact amount_paise against ACTIVE / PROCESSING / recent late sessions.
 */
async function ingestObservation({ businessId = 1, source = 'ANDROID_OBSERVER', text, sender = null, timestamp = null, deviceId = null, simulate = false }) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const parsed = core.parseBankSms({ text, sender, timestamp });
  if (!parsed) {
    return { parsed: false, reason: 'NOT_A_CREDIT_ALERT' };
  }
  if (simulate) {
    return {
      parsed: true,
      simulate: true,
      amount: parsed.amount,
      amountPaise: parsed.amountPaise.toString(),
      utr: parsed.bankReferenceNumber,
      senderVpa: parsed.senderVpa,
    };
  }

  const settings = await getSettings(biz);
  const activeVpa = resolveActiveVpa(settings);
  const clusterHash = core.computeClusterHash({
    vpa: activeVpa.vpa,
    amountPaise: parsed.amountPaise,
    utr: parsed.bankReferenceNumber,
    observedAt: parsed.observedAt,
  });

  const obsId = 'obs_' + crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  const client = await pool.connect();
  let matchedSession = null;
  let shouldFulfill = false;
  try {
    await client.query('BEGIN');

    // Deduplicate identical alerts arriving across multiple observers
    const dupCheck = await client.query('SELECT * FROM src_youpi_observations WHERE cluster_hash = $1 LIMIT 1', [clusterHash]);
    if (dupCheck.rows.length > 0) {
      const existing = dupCheck.rows[0];
      if (existing.matched_session_id) {
        await client.query(
          `UPDATE src_youpi_sessions
           SET verification_level = LEAST(3, verification_level + 1),
               verification_sources = (
                 SELECT jsonb_agg(DISTINCT v)
                 FROM jsonb_array_elements_text(verification_sources || jsonb_build_array($1::text)) v
               ),
               updated_at = NOW()
           WHERE id = $2`,
          [source, existing.matched_session_id]
        );
      }
      await client.query('COMMIT');
      return { parsed: true, duplicate: true, matchedSessionId: existing.matched_session_id, amount: parsed.amount, utr: parsed.bankReferenceNumber };
    }

    // Match deterministically:
    // Priority 1: ACTIVE or PROCESSING session with exact amount_paise
    const activeMatch = await client.query(
      `SELECT * FROM src_youpi_sessions
       WHERE business_id = $1 AND amount_paise = $2
         AND status IN ('PROCESSING', 'ACTIVE')
       ORDER BY CASE status WHEN 'PROCESSING' THEN 0 ELSE 1 END, created_at ASC
       FOR UPDATE`,
      [biz, parsed.amountPaise.toString()]
    );

    let attributionStatus = 'UNATTRIBUTED';
    if (activeMatch.rows.length === 1) {
      matchedSession = activeMatch.rows[0];
      attributionStatus = 'ATTRIBUTED';
    } else if (activeMatch.rows.length > 1) {
      // Fail-closed: ambiguous if multiple active sessions share identical amount
      attributionStatus = 'AMBIGUOUS';
      for (const s of activeMatch.rows) {
        await client.query(
          `UPDATE src_youpi_sessions SET status = 'MANUAL_REVIEW', verification_tag = 'AMBIGUOUS_DUPLICATE_AMOUNT', updated_at = NOW() WHERE id = $1`,
          [s.id]
        );
      }
    } else {
      // Priority 2: UTR match on MANUAL_REVIEW session
      if (parsed.bankReferenceNumber) {
        const utrMatch = await client.query(
          `SELECT * FROM src_youpi_sessions
           WHERE business_id = $1 AND amount_paise = $2 AND status = 'MANUAL_REVIEW'
             AND (customer_utr = $3 OR observed_utr = $3)
           LIMIT 1 FOR UPDATE`,
          [biz, parsed.amountPaise.toString(), parsed.bankReferenceNumber]
        );
        if (utrMatch.rows.length === 1) {
          matchedSession = utrMatch.rows[0];
          attributionStatus = 'ATTRIBUTED';
        }
      }
    }

    await client.query(
      `INSERT INTO src_youpi_observations (
        id, business_id, source, sender, raw_text, parsed_amount_paise, parsed_utr,
        sender_vpa, cluster_hash, attribution_status, matched_session_id, device_id, observed_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [
        obsId, biz, source, sender, parsed.rawText, parsed.amountPaise.toString(),
        parsed.bankReferenceNumber, parsed.senderVpa, clusterHash, attributionStatus,
        matchedSession?.id || null, deviceId, parsed.observedAt,
      ]
    );

    if (deviceId) {
      await client.query(
        `UPDATE src_youpi_devices SET last_observation_at = NOW(), last_heartbeat_at = NOW() WHERE id = $1`,
        [deviceId]
      ).catch(() => {});
    }

    if (matchedSession) {
      const autoConfirm = Boolean(settings.auto_confirm_on_observer);
      const nextStatus = autoConfirm ? 'RECONCILED' : 'OBSERVED_SUCCESS';
      const nextSettlement = autoConfirm ? 'RECONCILED' : 'NOT_RECONCILED';
      const up = await client.query(
        `UPDATE src_youpi_sessions
         SET status = $1, settlement_state = $2,
             observed_utr = COALESCE($3, observed_utr),
             verification_level = LEAST(3, GREATEST(1, verification_level + 1)),
             verification_sources = (
               SELECT jsonb_agg(DISTINCT v)
               FROM jsonb_array_elements_text(verification_sources || jsonb_build_array($4::text)) v
             ),
             verification_tag = $5,
             completed_at = COALESCE(completed_at, NOW()),
             updated_at = NOW()
         WHERE id = $6 RETURNING *`,
        [nextStatus, nextSettlement, parsed.bankReferenceNumber, source, `OBSERVER_${source}_MATCH`, matchedSession.id]
      );
      matchedSession = up.rows[0];
      shouldFulfill = autoConfirm && matchedSession.order_id && matchedSession.source === 'website';

      if (!autoConfirm && matchedSession.order_id) {
        await client.query(
          `UPDATE src_orders
           SET payment_status = 'pending_verification', youpi_utr = COALESCE($1, youpi_utr),
               youpi_status = 'OBSERVED_SUCCESS', youpi_settlement_state = 'NOT_RECONCILED', updated_at = NOW()
           WHERE id = $2 AND payment_status != 'paid'`,
          [parsed.bankReferenceNumber, matchedSession.order_id]
        ).catch(() => {});
      }

      await promoteNextInQueue(client, biz, matchedSession.payee_vpa, Number(settings.active_window_sec) || 300);
      await audit(client, { businessId: biz, sessionId: matchedSession.id, actorType: 'OBSERVER', eventType: 'OBSERVATION_MATCHED', details: { source, amount: parsed.amount, utr: parsed.bankReferenceNumber, autoConfirm } });
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  if (matchedSession) {
    emitRealtime(biz, 'youpi:session_updated', {
      sessionId: matchedSession.id,
      orderRef: matchedSession.order_ref,
      status: matchedSession.status,
      settlementState: matchedSession.settlement_state,
      utr: matchedSession.observed_utr || matchedSession.customer_utr,
    });
    if (shouldFulfill) {
      await fulfillWebsiteOrder(matchedSession.order_id, {
        utr: matchedSession.observed_utr || parsed.bankReferenceNumber,
        sessionId: matchedSession.id,
        settlementState: 'RECONCILED',
        sourceLabel: `YouPI-PG (${source})`,
      });
    }
  }

  return {
    parsed: true,
    duplicate: false,
    matchedSessionId: matchedSession?.id || null,
    matchedOrderRef: matchedSession?.order_ref || null,
    status: matchedSession?.status || 'UNATTRIBUTED',
    amount: parsed.amount,
    utr: parsed.bankReferenceNumber,
  };
}

/**
 * Reconciles uploaded bank statement CSV (HDFC/SBI/ICICI/Axis/generic INR).
 * Matches strictly on 12-digit UTR + exact integer amount_paise -> RECONCILED + fulfills website order!
 */
async function reconcileBankStatementCsv(businessId = 1, csvText, actorId = null) {
  await ensureSchema();
  const biz = Number(businessId) || 1;
  const parsed = core.parseStatementCsv(csvText);
  if (parsed.error) {
    throw Object.assign(new Error(parsed.error === 'STATEMENT_TOO_LARGE' ? 'CSV exceeds 2000 row limit.' : 'Unsupported CSV format. Header must include Date, Narration/Description, and Deposit/Credit column.'), { status: 400 });
  }

  const credits = parsed.lines.filter((l) => l.direction === 'CREDIT' && l.utr);
  const results = { totalRows: parsed.lines.length, creditRowsWithUtr: credits.length, matched: [], unmatched: [] };

  for (const line of credits) {
    const matchRes = await pool.query(
      `SELECT * FROM src_youpi_sessions
       WHERE business_id = $1 AND amount_paise = $2
         AND (customer_utr = $3 OR observed_utr = $3)
         AND status IN ('MANUAL_REVIEW', 'OBSERVED_SUCCESS', 'PROCESSING', 'ACTIVE', 'FAILED', 'EXPIRED')
       LIMIT 1`,
      [biz, line.amountPaise, line.utr]
    );
    if (matchRes.rows.length === 1) {
      const s = matchRes.rows[0];
      await adminDecideSession(s.id, {
        decision: 'verified',
        utr: line.utr,
        note: `Bank CSV reconciled (${line.bookedOn})`,
        actorId,
      });
      results.matched.push({ sessionId: s.id, orderRef: s.order_ref, amount: core.toRupeesString(line.amountPaise), utr: line.utr, bookedOn: line.bookedOn });
    } else {
      results.unmatched.push({ amount: core.toRupeesString(line.amountPaise), utr: line.utr, bookedOn: line.bookedOn, narration: line.narration.slice(0, 80) });
    }
  }
  return results;
}

/**
 * Handles signed webhooks from an external YouPI-PG V2 server (rawBody HMAC-SHA256 verified!).
 */
async function handleExternalWebhook({ rawBodyBuffer, headers }) {
  await ensureSchema();
  const settings = await getSettings(1);
  const secret = settings.external_webhook_secret || process.env.YOUPI_WEBHOOK_SECRET || '';
  const signature = headers['x-gateway-signature'] || '';
  const signatureV2 = headers['x-gateway-signature-v2'] || '';
  const timestamp = headers['x-gateway-timestamp'] || '';
  const deliveryId = headers['x-gateway-delivery-id'] || '';

  const sigCheck = core.verifyWebhookSignatures({ rawBodyBuffer, secret, signature, signatureV2, timestamp });
  if (!sigCheck.ok) {
    throw Object.assign(new Error(sigCheck.reason), { status: 401 });
  }

  const payload = JSON.parse(rawBodyBuffer.toString('utf8'));
  const event = String(payload.event || headers['x-gateway-event'] || '').toUpperCase();
  const effectiveDeliveryId = deliveryId || payload.deliveryId || null;

  if (effectiveDeliveryId) {
    const dup = await pool.query('SELECT delivery_id FROM src_youpi_webhook_deliveries WHERE delivery_id = $1 LIMIT 1', [effectiveDeliveryId]);
    if (dup.rows.length > 0) {
      return { received: true, duplicate: true };
    }
    await pool.query(
      `INSERT INTO src_youpi_webhook_deliveries (delivery_id, event, order_ref, payment_id, payload)
       VALUES ($1,$2,$3,$4,$5::jsonb) ON CONFLICT (delivery_id) DO NOTHING`,
      [effectiveDeliveryId, event, payload.orderId || null, payload.paymentId || null, JSON.stringify(payload)]
    );
  }

  const sRes = await pool.query(
    `SELECT * FROM src_youpi_sessions WHERE order_ref = $1 OR external_payment_id = $2 ORDER BY created_at DESC LIMIT 1`,
    [payload.orderId || '', payload.paymentId || '']
  );
  if (!sRes.rows.length) {
    return { received: true, unmatched: true };
  }
  const session = sRes.rows[0];

  // Validate amount consistency
  if (payload.amountPaise && String(payload.amountPaise) !== String(session.amount_paise)) {
    throw Object.assign(new Error('WEBHOOK_AMOUNT_MISMATCH'), { status: 409 });
  }

  const utr = payload.utr || payload.bankReferenceNumber || null;
  const settlementState = payload.settlementState || (event === 'RECONCILED' ? 'RECONCILED' : 'NOT_RECONCILED');

  await pool.query(
    `UPDATE src_youpi_sessions
     SET status = $1, settlement_state = $2,
         observed_utr = COALESCE($3, observed_utr),
         verification_tag = COALESCE($4, verification_tag),
         delivery_id = COALESCE($5, delivery_id),
         completed_at = CASE WHEN $1 IN ('RECONCILED','OBSERVED_SUCCESS','SUCCESS','FAILED','EXPIRED','CANCELLED') THEN NOW() ELSE completed_at END,
         updated_at = NOW()
     WHERE id = $6`,
    [event, settlementState, utr, payload.verificationTag || null, effectiveDeliveryId, session.id]
  );

  // Per YouPI-PG V2 contract:
  //  - RECONCILED (UPI, settlementState === 'RECONCILED'): fulfill!
  //  - OBSERVED_SUCCESS: mark pending_verification (or fulfill ONLY if admin opted in to auto_confirm_on_observer)
  //  - MANUAL_REVIEW: hold as pending_verification for admin bank check
  const bizSettings = await getSettings(session.business_id);
  const canAutoFulfill =
    (event === 'RECONCILED' && settlementState === 'RECONCILED') ||
    (event === 'OBSERVED_SUCCESS' && Boolean(bizSettings.auto_confirm_on_observer));

  if (canAutoFulfill && session.order_id && session.source === 'website') {
    await fulfillWebsiteOrder(session.order_id, {
      utr,
      sessionId: session.id,
      settlementState,
      sourceLabel: 'YouPI-PG Direct UPI',
    });
  } else if (session.order_id && ['MANUAL_REVIEW', 'OBSERVED_SUCCESS'].includes(event)) {
    await pool.query(
      `UPDATE src_orders SET payment_status = 'pending_verification', youpi_utr = COALESCE($1, youpi_utr), youpi_status = $2, youpi_settlement_state = $3, updated_at = NOW() WHERE id = $4 AND payment_status != 'paid'`,
      [utr, event, settlementState, session.order_id]
    ).catch(() => {});
  } else if (session.order_id && ['FAILED', 'EXPIRED', 'CANCELLED'].includes(event)) {
    await pool.query(
      `UPDATE src_orders SET youpi_status = $1, updated_at = NOW() WHERE id = $2 AND payment_status IN ('pending', 'unpaid')`,
      [event, session.order_id]
    ).catch(() => {});
  }

  emitRealtime(session.business_id, 'youpi:session_updated', {
    sessionId: session.id, orderRef: session.order_ref, status: event, settlementState, utr,
  });
  return { received: true, sessionId: session.id, event };
}

/**
 * Generates tenant-branded printable HTML countertop acrylic QR stand (A5/A4).
 */
async function buildBrandedStandHtml(businessId = 1, { amount = null, mode = '02', label = 'Scan & Pay via Any UPI App' } = {}) {
  const biz = Number(businessId) || 1;
  const s = await getSettings(biz);
  const activeVpa = resolveActiveVpa(s);
  if (!core.isValidVpa(activeVpa.vpa)) {
    throw Object.assign(new Error('Please configure a valid Payee UPI ID (VPA) first.'), { status: 400 });
  }
  const amountPaise = amount ? core.toPaise(amount) : null;
  const upiUri = core.buildStandUpiUri({
    payeeVpa: activeVpa.vpa,
    payeeName: activeVpa.payeeName,
    amountPaise,
    merchantCategoryCode: activeVpa.mcc,
    mode: amountPaise ? '04' : mode,
  });
  const isPrimary = biz === 1;
  const primary = s.primary_color || (isPrimary ? '#1a1a18' : '#0F2142');
  const accent = s.accent_color || (isPrimary ? '#c9a96e' : '#9D174D');
  const bg = isPrimary ? '#f5f0e8' : '#f1f5f9';
  const cardBg = isPrimary ? '#faf9f6' : '#ffffff';
  const qrSvg = await core.buildQrSvg(upiUri, { dark: primary, light: '#ffffff', width: 320, margin: 2 });
  const appName = s.app_name || s.payee_name || 'Online Store';
  const initial = String(appName).trim().charAt(0).toUpperCase() || 'S';
  const phone = s.support_phone || '';
  const email = s.support_email || '';

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${appName} — Official UPI QR Stand</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800;900&display=swap');
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:'Inter',sans-serif;background:${bg};display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px}
  .stand{width:400px;background:${cardBg};border:2px solid ${primary};border-radius:20px;overflow:hidden;box-shadow:0 24px 60px rgba(15,33,66,.16);text-align:center}
  .hdr{background:${primary};color:#ffffff;padding:26px 22px 22px;border-bottom:4px solid ${accent}}
  .emblem{width:48px;height:48px;margin:0 auto 10px;border-radius:12px;background:#fff;color:${primary};font-size:24px;font-weight:900;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,.18)}
  .brand{font-size:22px;font-weight:900;letter-spacing:.04em;text-transform:uppercase}
  .sub{font-size:11px;font-weight:600;letter-spacing:.18em;text-transform:uppercase;color:${isPrimary ? accent : '#f9a8d4'};margin-top:6px}
  .body{padding:24px 22px 20px}
  .accept-pill{display:inline-flex;align-items:center;gap:6px;background:${isPrimary ? '#fef9e7' : '#fdf2f8'};color:${isPrimary ? '#7c5c20' : accent};border:1px solid ${isPrimary ? '#e6d3ad' : '#fbcfe8'};padding:5px 12px;border-radius:99px;font-size:11px;font-weight:700;margin-bottom:16px}
  .qr-box{display:inline-block;padding:14px;background:#fff;border:2px solid #e2e8f0;border-radius:16px;box-shadow:0 6px 20px rgba(15,33,66,.06)}
  .qr-box svg{display:block;width:240px;height:240px}
  .amt{font-size:28px;font-weight:900;color:${primary};margin-top:14px;letter-spacing:-.02em}
  .vpa{margin-top:14px;font-size:13px;font-weight:700;color:${primary};background:#f1f5f9;display:inline-block;padding:8px 16px;border-radius:99px;border:1px solid #cbd5e1;font-family:monospace}
  .apps{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin-top:16px}
  .app-chip{font-size:10px;font-weight:700;padding:4px 9px;border-radius:6px;background:#f8fafc;border:1px solid #e2e8f0;color:#334155}
  .contact{margin-top:14px;font-size:11px;color:#64748b;line-height:1.5}
  .ftr{background:${primary};color:#ffffff;padding:12px 16px;font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
  .partner{padding:8px 16px;background:#f8fafc;font-size:9.5px;color:#64748b;border-top:1px solid #e2e8f0}
  @media print{body{background:#fff;padding:0}.stand{box-shadow:none;margin:0 auto}.no-print{display:none}}
  .print-btn{margin-top:18px;padding:11px 26px;background:${primary};color:#fff;border:none;border-radius:10px;cursor:pointer;font-weight:700;font-size:13px}
</style></head><body>
<div>
  <div class="stand">
    <div class="hdr">
      ${s.logo_url ? `<img src="${s.logo_url}" alt="${appName}" style="max-height:46px;max-width:190px;object-fit:contain;margin:0 auto 10px;display:block;border-radius:6px;background:#fff;padding:4px 8px">` : `<div class="emblem">${initial}</div>`}
      <div class="brand">${appName}</div>
      <div class="sub">${label}</div>
    </div>
    <div class="body">
      <div class="accept-pill">✓ Instant Zero-Fee Online UPI Payment</div>
      <div class="qr-box">${qrSvg}</div>
      ${amountPaise ? `<div class="amt">₹${core.toRupeesString(amountPaise)}</div>` : ''}
      <div><div class="vpa">${activeVpa.vpa}</div></div>
      <div class="apps">
        <span class="app-chip">Google Pay</span>
        <span class="app-chip">PhonePe</span>
        <span class="app-chip">Paytm</span>
        <span class="app-chip">BHIM</span>
        <span class="app-chip">Amazon Pay</span>
        <span class="app-chip">CRED</span>
      </div>
      ${(phone || email) ? `<div class="contact">${[phone ? `Support: ${phone}` : '', email].filter(Boolean).join(' · ')}</div>` : ''}
    </div>
    <div class="ftr">${s.trust_badge_text || `${appName} Verified Direct UPI`}</div>
    <div class="partner">Technology Partner &amp; Platform Managed by Dinesh Global Enterprises Pvt. Ltd.</div>
  </div>
  <div class="no-print" style="text-align:center"><button class="print-btn" onclick="window.print()">🖨 Print Counter QR Stand</button></div>
</div></body></html>`;
}

module.exports = {
  DEFAULT_SETTINGS,
  SECRET_FIELDS,
  ensureSchema,
  getSettings,
  getPublicConfig,
  updateSettings,
  resolveActiveVpa,
  getObserverHealth,
  createPaymentSession,
  serializeSession,
  markPaymentDone,
  submitCustomerUtr,
  cancelSession,
  fulfillWebsiteOrder,
  adminDecideSession,
  ingestObservation,
  reconcileBankStatementCsv,
  handleExternalWebhook,
  buildBrandedStandHtml,
  sweepExpiredSessions,
};
