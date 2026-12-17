/**
 * Persistent On-Device WhatsApp Engine for Shri Ram Clothings Desktop POS
 * Powered by @whiskeysockets/baileys@7.2.3
 *
 * Auth files live in `app.getPath('userData')/wa-device-auth/`
 * (`%APPDATA%\Shri Ram Clothings POS\wa-device-auth\`), outside installation
 * binaries so pairings survive every app reopen AND every OTA/NSIS update
 * without requiring QR rescanning.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const pino = require('pino');
const QRCode = require('qrcode');

let _baileysMod = null;
async function getBaileys() {
  if (!_baileysMod) {
    _baileysMod = await import('@whiskeysockets/baileys');
  }
  return _baileysMod;
}

class LocalPosWhatsApp {
  constructor({ userDataDir, logFn, onStatusChange }) {
    this.authDir = path.join(userDataDir, 'wa-device-auth');
    this.log = typeof logFn === 'function' ? logFn : () => {};
    this.onStatusChange = typeof onStatusChange === 'function' ? onStatusChange : () => {};

    this.sock = null;
    this.saveCreds = null;
    this.state = 'disconnected'; // disconnected | connecting | qr_generated | connected | reconnecting
    this.readyForMessages = false;
    this.phoneNumber = null;
    this.qrCode = null;
    this.qrGeneratedAt = null;
    this.lastError = null;
    this.connectedAt = null;
    this.reconnectTimer = null;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 8;
    this._connectLock = false;
  }

  hasSavedCredentials() {
    try {
      return fs.existsSync(path.join(this.authDir, 'creds.json'));
    } catch (_) {
      return false;
    }
  }

  getStatus() {
    let filesCount = 0;
    try {
      if (fs.existsSync(this.authDir)) {
        filesCount = fs.readdirSync(this.authDir).length;
      }
    } catch (_) {}

    return {
      state: this.state,
      status: this.state,
      readyForMessages: Boolean(this.readyForMessages && this.state === 'connected'),
      phoneNumber: this.phoneNumber,
      qrCode: this.qrCode,
      qrGeneratedAt: this.qrGeneratedAt,
      lastError: this.lastError,
      connectedAt: this.connectedAt,
      persistedOnDevice: true,
      hasSavedSession: this.hasSavedCredentials(),
      sessionFilesCount: filesCount,
      authDir: this.authDir,
      runtimeEngine: 'electron_local_baileys_7.2.3',
    };
  }

  _emit() {
    try {
      this.onStatusChange(this.getStatus());
    } catch (_) {}
  }

  _clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  _destroySocket() {
    if (this.sock) {
      try {
        this.sock.ev.removeAllListeners();
      } catch (_) {}
      try {
        this.sock.end(undefined);
      } catch (_) {}
      this.sock = null;
    }
    this.readyForMessages = false;
  }

  _wipeAuthFolder() {
    try {
      if (fs.existsSync(this.authDir)) {
        fs.rmSync(this.authDir, { recursive: true, force: true });
      }
    } catch (err) {
      this.log('warn', 'Failed wiping wa-device-auth folder', { err: err.message });
    }
  }

  async autoRestoreIfPaired() {
    if (this.hasSavedCredentials()) {
      this.log('info', 'Saved local POS WhatsApp credentials found — auto-restoring connection...');
      return this.connect();
    }
    return this.getStatus();
  }

  async connect({ fresh = false } = {}) {
    if (this._connectLock && !fresh) {
      return this.getStatus();
    }
    this._connectLock = true;
    this._clearReconnectTimer();

    try {
      this._destroySocket();
      if (fresh) {
        this._wipeAuthFolder();
        this.phoneNumber = null;
        this.reconnectAttempts = 0;
      }

      if (!fs.existsSync(this.authDir)) {
        fs.mkdirSync(this.authDir, { recursive: true });
      }

      this.state = 'connecting';
      this.lastError = null;
      this.qrCode = null;
      this._emit();

      const mod = await getBaileys();
      const makeWASocket = mod.makeWASocket || mod.default;
      const {
        useMultiFileAuthState,
        fetchLatestBaileysVersion,
        makeCacheableSignalKeyStore,
        DisconnectReason,
        Browsers,
      } = mod;

      const { state, saveCreds } = await useMultiFileAuthState(this.authDir);
      this.saveCreds = saveCreds;

      let version = [2, 3000, 1058448691];
      try {
        const fetched = await Promise.race([
          fetchLatestBaileysVersion(),
          new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000)),
        ]);
        if (Array.isArray(fetched?.version)) {
          version = fetched.version;
        }
      } catch (_) {}

      const baileysLogger = pino({ level: 'silent' });
      const sock = makeWASocket({
        version,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, baileysLogger),
        },
        browser: Browsers.windows('Desktop'),
        logger: baileysLogger,
        markOnlineOnConnect: false,
        syncFullHistory: false,
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,
        retryRequestDelayMs: 500,
        maxMsgRetryCount: 5,
        fireInitQueries: true,
        enableAutoSessionRecreation: true,
        enableRecentMessageCache: true,
        generateHighQualityLinkPreview: false,
        getMessage: async () => undefined,
      });

      this.sock = sock;

      sock.ev.on('creds.update', async () => {
        try {
          if (this.saveCreds) await this.saveCreds();
        } catch (err) {
          this.log('warn', 'Local WA saveCreds error', { err: err.message });
        }
      });

      sock.ev.on('connection.update', async (update) => {
        if (this.sock !== sock) return; // stale socket guard
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          try {
            const qrUrl = await QRCode.toDataURL(qr);
            this.qrCode = qrUrl;
            this.qrGeneratedAt = new Date().toISOString();
            this.state = 'qr_generated';
            this.lastError = null;
            this._emit();
          } catch (err) {
            this.lastError = `QR failed: ${err.message}`;
            this._emit();
          }
        }

        if (connection === 'open') {
          this.reconnectAttempts = 0;
          this.state = 'connected';
          this.qrCode = null;
          this.lastError = null;
          this.connectedAt = new Date().toISOString();
          this.phoneNumber = sock.user?.id?.split(':')[0]?.split('@')[0] || this.phoneNumber;
          try {
            if (this.saveCreds) await this.saveCreds();
          } catch (_) {}
          this.log('info', 'Local POS WhatsApp connected', { phoneNumber: this.phoneNumber });
          this._emit();

          setTimeout(() => {
            if (this.sock === sock && this.state === 'connected') {
              this.readyForMessages = true;
              this._emit();
            }
          }, 1200);
        }

        if (connection === 'close') {
          const statusCode = lastDisconnect?.error?.output?.statusCode;
          const errMsg = lastDisconnect?.error?.message || 'Connection closed';
          this.readyForMessages = false;

          if (statusCode === DisconnectReason.loggedOut || statusCode === 401) {
            this.log('warn', 'Local POS WhatsApp logged out from phone — clearing saved session', { statusCode });
            this._destroySocket();
            this._wipeAuthFolder();
            this.state = 'disconnected';
            this.phoneNumber = null;
            this.qrCode = null;
            this.lastError = 'Device unlinked from phone WhatsApp. Click Generate QR to pair again.';
            this._emit();
            return;
          }

          if (statusCode === 515 && this.qrCode && !this.hasSavedCredentials()) {
            this.reconnectAttempts = 0;
            this._destroySocket();
            this.state = 'reconnecting';
            this._emit();
            this.reconnectTimer = setTimeout(() => this.connect(), 2500);
            return;
          }

          if (this.reconnectAttempts < this.maxReconnectAttempts && (this.hasSavedCredentials() || statusCode === 515)) {
            this.reconnectAttempts += 1;
            const backoffMs = Math.min(30000, 2000 * this.reconnectAttempts);
            this.state = 'reconnecting';
            this.lastError = `Reconnecting (${errMsg}, attempt ${this.reconnectAttempts})...`;
            this._destroySocket();
            this._emit();
            this.reconnectTimer = setTimeout(() => this.connect(), backoffMs);
          } else {
            this.state = 'disconnected';
            this.lastError = `${errMsg}${statusCode ? ` (code ${statusCode})` : ''}`;
            this._destroySocket();
            this._emit();
          }
        }
      });

      return this.getStatus();
    } catch (err) {
      this.state = 'disconnected';
      this.lastError = err.message;
      this._emit();
      return this.getStatus();
    } finally {
      this._connectLock = false;
    }
  }

  async resetAndGenerateQr() {
    return this.connect({ fresh: true });
  }

  async disconnect({ clearSession = true } = {}) {
    this._clearReconnectTimer();
    const s = this.sock;
    if (clearSession && s) {
      try {
        await s.logout();
      } catch (_) {}
    }
    this._destroySocket();
    if (clearSession) {
      this._wipeAuthFolder();
      this.phoneNumber = null;
      this.qrCode = null;
    }
    this.state = 'disconnected';
    this.lastError = null;
    this._emit();
    return this.getStatus();
  }

  formatPhoneNumber(rawPhone) {
    let cleaned = String(rawPhone || '').replace(/\D/g, '').replace(/^0+/, '');
    if (!cleaned) return '';
    if (cleaned.length === 10) cleaned = '91' + cleaned;
    return cleaned;
  }

  async _waitReadyAndValidate(recipientPhone) {
    if (!this.sock || this.state !== 'connected') {
      throw Object.assign(new Error('This POS device WhatsApp is not connected.'), { code: 'DEVICE_WA_NOT_CONNECTED' });
    }
    if (!this.readyForMessages) {
      for (let i = 0; i < 8; i++) {
        await new Promise((r) => setTimeout(r, 400));
        if (this.readyForMessages || this.state !== 'connected') break;
      }
      if (this.state !== 'connected') {
        throw Object.assign(new Error('POS device WhatsApp disconnected before send.'), { code: 'DEVICE_WA_NOT_CONNECTED' });
      }
    }

    const phone = this.formatPhoneNumber(recipientPhone);
    if (!phone || phone.length < 10) {
      throw new Error(`Invalid recipient phone number: "${recipientPhone}"`);
    }

    const myRawId = this.sock.user?.id || '';
    const myPhone = myRawId.split(':')[0].split('@')[0];
    if (myPhone && phone.slice(-10) === myPhone.slice(-10)) {
      throw new Error(`Cannot send WhatsApp message to your own paired number (+${phone}). Enter a customer's number.`);
    }

    let targetJid = `${phone}@s.whatsapp.net`;
    try {
      if (typeof this.sock.onWhatsApp === 'function') {
        const res = await this.sock.onWhatsApp(`+${phone}`);
        const first = Array.isArray(res) ? res[0] : null;
        if (first && first.exists === false) {
          throw Object.assign(new Error(`+${phone} is not registered on WhatsApp.`), { code: 'NOT_ON_WHATSAPP' });
        }
        if (first?.jid && !first.jid.endsWith('@lid')) {
          targetJid = first.jid;
        }
      }
    } catch (e) {
      if (e?.code === 'NOT_ON_WHATSAPP') throw e;
    }

    return { phone, targetJid, senderPhone: this.phoneNumber || myPhone || null };
  }

  async sendText({ phone, message }) {
    const { phone: cleanPhone, targetJid, senderPhone } = await this._waitReadyAndValidate(phone);
    const sent = await this.sock.sendMessage(targetJid, { text: String(message || '').trim() });
    return {
      success: true,
      modeUsed: 'device_own',
      messageId: sent?.key?.id || null,
      senderPhone,
      recipient: cleanPhone,
    };
  }

  async sendDocument({ phone, base64Pdf, fileName = 'Invoice.pdf', caption = '' }) {
    const { phone: cleanPhone, targetJid, senderPhone } = await this._waitReadyAndValidate(phone);
    const pdfBuf = Buffer.from(String(base64Pdf || ''), 'base64');
    if (!pdfBuf.length) {
      throw new Error('Empty PDF payload received for WhatsApp attachment.');
    }

    let sent = null;
    let documentAttached = true;
    let fallbackTextSent = false;
    let mediaError = null;

    try {
      sent = await this.sock.sendMessage(targetJid, {
        document: pdfBuf,
        mimetype: 'application/pdf',
        fileName,
        caption,
      });
    } catch (err) {
      mediaError = err?.message || 'PDF upload failed';
      if (caption) {
        sent = await this.sock.sendMessage(targetJid, { text: caption });
        documentAttached = false;
        fallbackTextSent = true;
      } else {
        throw err;
      }
    }

    return {
      success: true,
      modeUsed: 'device_own',
      messageId: sent?.key?.id || null,
      senderPhone,
      recipient: cleanPhone,
      documentAttached,
      fallbackTextSent,
      mediaError,
    };
  }
}

module.exports = { LocalPosWhatsApp };
