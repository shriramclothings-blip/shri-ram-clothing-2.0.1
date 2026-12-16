import { api, setDeviceCredentials, getDeviceCredentials } from './api';
import { vault } from './vault';

async function getInstallationTelemetry(appInfo) {
  if (appInfo?.telemetry) return appInfo.telemetry;
  // Browser dev preview fallback: persistent random UUID in localStorage (never single hardware ID)
  let instId = await vault.get('permanent_installation_id', null);
  if (!instId) {
    const rand = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    instId = `INST-${rand.toUpperCase()}`;
    await vault.set('permanent_installation_id', instId);
  }
  return {
    installation_id: instId,
    device_fingerprint: appInfo?.fingerprint || instId,
    hostname: appInfo?.hostname || 'WIN-POS-TERMINAL',
    os_name: 'Windows',
    os_version: navigator.platform || 'Win32',
    cpu_arch: 'x64',
    processor_info: `${navigator.hardwareConcurrency || 4} Logical Cores`,
    ram_gb: navigator.deviceMemory || 8,
    storage_gb: null,
    app_version: appInfo?.version || '1.0.0',
  };
}

export async function ensureDeviceRegistered(appInfo) {
  const telemetry = await getInstallationTelemetry(appInfo);
  const existingVault = await vault.get('pos_device_identity', {});

  try {
    const res = await api.post('/pos/enterprise/devices/auto-register', {
      ...telemetry,
      device_name: existingVault?.device_name || `${telemetry.hostname}-POS`,
    });
    const dev = res.data?.device || {};
    const mergedCreds = {
      id: dev.id,
      device_code: dev.device_code || existingVault.device_code,
      installation_id: dev.installation_id || telemetry.installation_id,
      device_name: dev.device_name || existingVault.device_name,
      status: dev.status || 'pending',
      store_id: dev.store_id || null,
      store_name: dev.store_name || null,
      counter_id: dev.counter_id || null,
      counter_name: dev.counter_name || null,
      required_update_version: dev.required_update_version || null,
      force_update: Boolean(dev.force_update),
      device_key: res.data?.device_key || existingVault?.device_key || null,
    };
    await vault.set('pos_device_identity', mergedCreds);
    setDeviceCredentials(mergedCreds);
    return mergedCreds;
  } catch (err) {
    if (existingVault?.installation_id) {
      setDeviceCredentials(existingVault);
      return existingVault;
    }
    return { installation_id: telemetry.installation_id, status: 'offline_unregistered' };
  }
}

export async function sendDeviceHeartbeat(appInfo, { syncCompleted = false } = {}) {
  const creds = getDeviceCredentials();
  if (!creds?.installation_id) return null;
  const telemetry = await getInstallationTelemetry(appInfo);
  const res = await api.post('/pos/enterprise/devices/heartbeat', {
    ...telemetry,
    sync_completed: syncCompleted,
  });
  const updated = {
    ...creds,
    status: res.data?.status || creds.status,
    store_id: res.data?.store_id ?? creds.store_id,
    counter_id: res.data?.counter_id ?? creds.counter_id,
    required_update_version: res.data?.required_update_version || null,
    force_update: Boolean(res.data?.force_update),
    latest_release: res.data?.latest_release || null,
    force_sync_requested: Boolean(res.data?.force_sync_requested),
  };
  await vault.set('pos_device_identity', updated);
  setDeviceCredentials(updated);
  return updated;
}
