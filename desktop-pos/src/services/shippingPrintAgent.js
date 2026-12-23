import { api } from './api';
import { vault } from './vault';

const PENDING_ACKS_KEY = 'shipping_pending_print_acks';
const RECENT_PRINTED_KEY = 'shipping_recent_printed_job_ids';
const PRINT_AGENT_SETTINGS_KEY = 'shipping_print_agent_prefs';

const inFlightJobs = new Set();

export async function getPrintAgentPrefs() {
  return await vault.get(PRINT_AGENT_SETTINGS_KEY, {
    autoPrintEnabled: true,
    silentPrint: true,
    defaultPrinterName: '',
    printerProfiles: {},
  });
}

export async function savePrintAgentPrefs(prefs) {
  const cur = await getPrintAgentPrefs();
  const next = { ...cur, ...(prefs || {}) };
  await vault.set(PRINT_AGENT_SETTINGS_KEY, next);
  return next;
}

export async function getPendingPrintAcks() {
  const list = await vault.get(PENDING_ACKS_KEY, []);
  return Array.isArray(list) ? list : [];
}

async function queueOfflinePrintAck(jobId, payload) {
  const cur = await getPendingPrintAcks();
  const next = cur.filter((x) => Number(x.job_id) !== Number(jobId));
  next.push({ job_id: jobId, payload, queued_at: new Date().toISOString() });
  await vault.set(PENDING_ACKS_KEY, next);
}

export async function flushPendingPrintAcks() {
  const list = await getPendingPrintAcks();
  if (!list.length) return { flushed: 0, remaining: 0 };
  const remaining = [];
  let flushed = 0;

  for (const item of list) {
    try {
      await api.post(`/shipping/print-jobs/${item.job_id}/ack`, item.payload);
      flushed++;
    } catch {
      remaining.push(item);
    }
  }
  await vault.set(PENDING_ACKS_KEY, remaining);
  return { flushed, remaining: remaining.length };
}

async function wasRecentlyPrintedLocally(jobId) {
  const ids = await vault.get(RECENT_PRINTED_KEY, []);
  return Array.isArray(ids) && ids.includes(Number(jobId));
}

async function markPrintedLocally(jobId) {
  const ids = await vault.get(RECENT_PRINTED_KEY, []);
  const next = [Number(jobId), ...(Array.isArray(ids) ? ids.filter((x) => x !== Number(jobId)) : [])].slice(0, 120);
  await vault.set(RECENT_PRINTED_KEY, next);
}

export async function detectLocalWindowsPrinters() {
  if (!window.posDesktop?.listPrinters) return [];
  try {
    const raw = await window.posDesktop.listPrinters();
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export async function syncPosPrintersToBackend(deviceCode) {
  if (!deviceCode) return [];
  const local = await detectLocalWindowsPrinters();
  const prefs = await getPrintAgentPrefs();

  const payloadPrinters = local.map((p) => {
    const savedProfile = prefs.printerProfiles?.[p.name] || {};
    const isErrorStatus = typeof p.status === 'number' && p.status !== 0;
    return {
      printer_name: p.name,
      profile_name: savedProfile.profile_name || `${p.name} Profile`,
      driver_name: p.description || p.displayName || 'Windows Spooler',
      supported_presets: savedProfile.supported_presets || ['standard_100x150', 'small_100x75', 'large_150x100', 'xl_150x200', 'mini_50x25', 'qr_square_75x75', 'qr_square_50x50'],
      default_for_presets: savedProfile.default_for_presets || [],
      orientation: savedProfile.orientation || 'portrait',
      margin_mm: savedProfile.margin_mm ?? 2,
      gap_mm: savedProfile.gap_mm ?? 2,
      print_density: savedProfile.print_density ?? 8,
      auto_print_enabled: savedProfile.auto_print_enabled !== false,
      is_default: savedProfile.is_default ?? Boolean(p.isDefault),
      status: isErrorStatus ? 'error' : 'online',
    };
  });

  if (!payloadPrinters.length) return [];
  try {
    const res = await api.post('/shipping/printers/register', {
      device_code: deviceCode,
      printers: payloadPrinters,
    });
    return res.data?.printers || [];
  } catch {
    return [];
  }
}

async function sendAckWithOfflineFallback(jobId, payload) {
  try {
    await api.post(`/shipping/print-jobs/${jobId}/ack`, payload);
    return true;
  } catch (err) {
    if (!err.response) {
      await queueOfflinePrintAck(jobId, payload);
    }
    return false;
  }
}

export async function executeLocalPrintJob(job, { silent = true, explicitDeviceName = '' } = {}) {
  const jobId = Number(job.id);
  if (!window.posDesktop?.printHtml) {
    return { ok: false, error: 'Desktop Electron printer bridge unavailable in browser mode' };
  }
  if (inFlightJobs.has(jobId)) {
    return { ok: false, skipped: true, error: 'Print job already in flight' };
  }
  if (await wasRecentlyPrintedLocally(jobId)) {
    return { ok: false, skipped: true, error: 'Duplicate local print prevented' };
  }

  inFlightJobs.add(jobId);
  try {
    const prefs = await getPrintAgentPrefs();
    const installedPrinters = await detectLocalWindowsPrinters();
    const preferredPrinter = explicitDeviceName || job.printer_name || prefs.defaultPrinterName || '';

    // Verify printer presence if a specific printer was targeted
    let resolvedPrinterObj = null;
    if (preferredPrinter) {
      resolvedPrinterObj = installedPrinters.find((p) => p.name === preferredPrinter) || null;
      if (!resolvedPrinterObj) {
        const errMsg = `Target printer "${preferredPrinter}" is disconnected or not installed on this PC`;
        await sendAckWithOfflineFallback(jobId, {
          status: 'failed',
          confirmation_level: 'printer_disconnected',
          error_message: errMsg,
          printer_name: preferredPrinter,
        });
        return { ok: false, error: errMsg };
      }
    } else if (installedPrinters.length > 0) {
      resolvedPrinterObj = installedPrinters.find((p) => p.isDefault) || installedPrinters[0];
    }

    if (!resolvedPrinterObj) {
      const errMsg = 'No connected printer detected on this Windows terminal';
      await sendAckWithOfflineFallback(jobId, {
        status: 'failed',
        confirmation_level: 'not_configured',
        error_message: errMsg,
      });
      return { ok: false, error: errMsg };
    }

    await api.post(`/shipping/print-jobs/${jobId}/ack`, {
      status: 'processing',
      printer_name: resolvedPrinterObj.name,
    }).catch(() => {});

    let html = job.html;
    let dims = job.dims;
    if (!html && job.label_id) {
      const renderRes = await api.get(`/shipping/labels/${job.label_id}/render`);
      html = renderRes.data?.html;
      dims = renderRes.data?.dims;
    }
    if (!html) throw new Error('Rendered shipping label HTML payload missing');

    const wMm = Number(dims?.width_mm || job.width_mm || 100);
    const hMm = Number(dims?.height_mm || job.height_mm || 150);

    const printRes = await window.posDesktop.printHtml({
      html,
      deviceName: resolvedPrinterObj.name,
      silent: Boolean(silent),
      copies: Number(job.copies || 1),
      pageType: 'shipping-label',
      labelWidthMm: wMm,
      labelHeightMm: hMm,
      orientation: job.orientation || dims?.orientation || (wMm > hMm ? 'landscape' : 'portrait'),
    });

    if (!printRes?.success) {
      const errMsg = printRes?.error || 'Windows spooler rejected or cancelled print job';
      await sendAckWithOfflineFallback(jobId, {
        status: 'failed',
        confirmation_level: 'spool_error',
        error_message: errMsg,
        printer_name: resolvedPrinterObj.name,
      });
      return { ok: false, error: errMsg };
    }

    await markPrintedLocally(jobId);
    await sendAckWithOfflineFallback(jobId, {
      status: 'printed',
      confirmation_level: 'spool_confirmed',
      printer_name: resolvedPrinterObj.name,
    });
    return { ok: true, printer_name: resolvedPrinterObj.name };
  } catch (err) {
    await sendAckWithOfflineFallback(jobId, {
      status: 'failed',
      confirmation_level: 'error',
      error_message: err?.message || 'Unexpected POS print failure',
    });
    return { ok: false, error: err?.message || 'Unexpected POS print failure' };
  } finally {
    inFlightJobs.delete(jobId);
  }
}

export async function pollAndAutoPrintShippingJobs({ deviceCode, notify } = {}) {
  const prefs = await getPrintAgentPrefs();
  if (!prefs.autoPrintEnabled) return { processed: 0, printed: 0, failed: 0 };

  await flushPendingPrintAcks().catch(() => {});

  const res = await api.get('/shipping/print-jobs/pending-for-device', {
    params: { device_code: deviceCode || undefined, include_unassigned: true },
  });
  const jobs = res.data?.jobs || [];
  let printed = 0;
  let failed = 0;

  for (const job of jobs) {
    // Auto-print background worker prints only 'auto' or queued jobs automatically unless manual trigger
    const out = await executeLocalPrintJob(job, { silent: prefs.silentPrint !== false });
    if (out.ok) printed++;
    else if (!out.skipped) failed++;
  }

  if (printed > 0 && notify) {
    notify('success', `POS Print Agent printed ${printed} shipping label(s) automatically.`);
  }
  if (failed > 0 && notify) {
    notify('error', `${failed} shipping print job(s) failed — inspect Shipping & Labels -> Print Queue.`);
  }
  return { processed: jobs.length, printed, failed };
}
