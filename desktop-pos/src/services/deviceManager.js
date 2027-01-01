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
    app_version: appInfo?.version || '1.0.12',
  };
}

export async function ensureDeviceRegistered(appInfo, { rebindKey = false } = {}) {
  const telemetry = await getInstallationTelemetry(appInfo);
  const existingVault = await vault.get('pos_device_identity', {});

  try {
    const res = await api.post('/pos/enterprise/devices/auto-register', {
      ...telemetry,
      device_name: existingVault?.device_name || `${telemetry.hostname}-POS`,
      rebind_key: Boolean(rebindKey),
      current_key_prefix: existingVault?.device_key ? String(existingVault.device_key).slice(0, 10) : (existingVault?.api_key_prefix || null),
    });
    const dev = res.data?.device || {};
    const mergedCreds = {
      id: dev.id,
      device_code: dev.device_code || existingVault.device_code,
      installation_id: dev.installation_id || telemetry.installation_id,
      device_fingerprint: dev.device_fingerprint || telemetry.device_fingerprint,
      device_name: dev.device_name || existingVault.device_name,
      status: dev.status || 'pending',
      api_key_prefix: dev.api_key_prefix || existingVault.api_key_prefix || null,
      store_id: dev.store_id || null,
      store_name: dev.store_name || null,
      store_code: dev.store_code || null,
      store_address: dev.store_address || null,
      store_city: dev.store_city || null,
      store_state: dev.store_state || null,
      store_pincode: dev.store_pincode || null,
      store_phone: dev.store_phone || null,
      counter_id: dev.counter_id || null,
      counter_code: dev.counter_code || null,
      counter_name: dev.counter_name || null,
      counter_billing_address: dev.counter_billing_address || null,
      counter_city: dev.counter_city || null,
      counter_state: dev.counter_state || null,
      counter_pincode: dev.counter_pincode || null,
      counter_phone: dev.counter_phone || null,
      required_update_version: dev.required_update_version || null,
      force_update: Boolean(dev.force_update),
      device_key: res.data?.device_key || existingVault?.device_key || null,
      key_rebound: Boolean(res.data?.key_rebound),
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

export async function rebindDeviceCredential(appInfo) {
  return await ensureDeviceRegistered(appInfo, { rebindKey: true });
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
    store_name: res.data?.store_name ?? creds.store_name,
    store_code: res.data?.store_code ?? creds.store_code,
    store_address: res.data?.store_address ?? creds.store_address,
    store_city: res.data?.store_city ?? creds.store_city,
    store_state: res.data?.store_state ?? creds.store_state,
    store_pincode: res.data?.store_pincode ?? creds.store_pincode,
    store_phone: res.data?.store_phone ?? creds.store_phone,
    counter_id: res.data?.counter_id ?? creds.counter_id,
    counter_code: res.data?.counter_code ?? creds.counter_code,
    counter_name: res.data?.counter_name ?? creds.counter_name,
    counter_billing_address: res.data?.counter_billing_address ?? creds.counter_billing_address,
    counter_city: res.data?.counter_city ?? creds.counter_city,
    counter_state: res.data?.counter_state ?? creds.counter_state,
    counter_pincode: res.data?.counter_pincode ?? creds.counter_pincode,
    counter_phone: res.data?.counter_phone ?? creds.counter_phone,
    required_update_version: res.data?.required_update_version || null,
    force_update: Boolean(res.data?.force_update),
    latest_release: res.data?.latest_release || null,
    force_sync_requested: Boolean(res.data?.force_sync_requested),
  };
  await vault.set('pos_device_identity', updated);
  setDeviceCredentials(updated);
  return updated;
}
