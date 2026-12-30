// Unified Bidirectional Sync Bridge for Shri Ram Clothings Customer Facing Display (CFD)
// Works seamlessly across:
//   1. Electron Multi-Monitor IPC (HDMI / USB-C / USB DisplayLink)
//   2. BroadcastChannel (same-origin browser windows / tabs)
//   3. localStorage storage events (universal fallback)

const CHANNEL_NAME = 'src-cfd-sync-v1';
const STORAGE_KEY_STATE = 'src_cfd_last_state_v1';
const STORAGE_KEY_ACTION = 'src_cfd_last_action_v1';

let _bc = null;
function getChannel() {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!_bc) {
    try { _bc = new BroadcastChannel(CHANNEL_NAME); } catch { _bc = null; }
  }
  return _bc;
}

export function playCfdChime(type = 'success') {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = type === 'success' ? [523.25, 659.25, 783.99] : type === 'alert' ? [660, 880] : [587.33];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.11 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.11);
      osc.stop(ctx.currentTime + i * 0.11 + 0.36);
    });
  } catch {}
}

export function pushCfdState(state) {
  const payload = { ...state, _ts: Date.now() };
  try { localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(payload)); } catch {}
  try { getChannel()?.postMessage({ kind: 'state', payload }); } catch {}
  try { window.posDesktop?.customerDisplay?.pushState(payload); } catch {}
}

export async function getLastCfdState() {
  try {
    const fromIpc = await window.posDesktop?.customerDisplay?.getLastState();
    if (fromIpc) return fromIpc;
  } catch {}
  try {
    const raw = localStorage.getItem(STORAGE_KEY_STATE);
    if (raw) return JSON.parse(raw);
  } catch {}
  return null;
}

export function subscribeCfdState(onState) {
  const unsubs = [];

  // 1. Electron IPC
  if (window.posDesktop?.customerDisplay?.onState) {
    unsubs.push(window.posDesktop.customerDisplay.onState((payload) => {
      if (payload) onState(payload);
    }));
  }

  // 2. BroadcastChannel
  const bc = getChannel();
  if (bc) {
    const bcHandler = (ev) => {
      if (ev.data?.kind === 'state' && ev.data?.payload) onState(ev.data.payload);
    };
    bc.addEventListener('message', bcHandler);
    unsubs.push(() => bc.removeEventListener('message', bcHandler));
  }

  // 3. localStorage event fallback
  const stHandler = (ev) => {
    if (ev.key === STORAGE_KEY_STATE && ev.newValue) {
      try { onState(JSON.parse(ev.newValue)); } catch {}
    }
  };
  window.addEventListener('storage', stHandler);
  unsubs.push(() => window.removeEventListener('storage', stHandler));

  return () => unsubs.forEach((fn) => { try { fn(); } catch {} });
}

export function sendCfdCustomerAction(action) {
  const payload = { ...action, _id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, _ts: Date.now() };
  try { localStorage.setItem(STORAGE_KEY_ACTION, JSON.stringify(payload)); } catch {}
  try { getChannel()?.postMessage({ kind: 'action', payload }); } catch {}
  try { window.posDesktop?.customerDisplay?.sendCustomerAction(payload); } catch {}
}

export function subscribeCfdCustomerActions(onAction) {
  const seen = new Set();
  const deliver = (payload) => {
    if (!payload) return;
    if (payload._id) {
      if (seen.has(payload._id)) return;
      seen.add(payload._id);
      if (seen.size > 120) {
        const first = seen.values().next().value;
        seen.delete(first);
      }
    }
    onAction(payload);
  };

  const unsubs = [];
  if (window.posDesktop?.customerDisplay?.onCustomerAction) {
    unsubs.push(window.posDesktop.customerDisplay.onCustomerAction(deliver));
  }
  const bc = getChannel();
  if (bc) {
    const bcHandler = (ev) => {
      if (ev.data?.kind === 'action' && ev.data?.payload) deliver(ev.data.payload);
    };
    bc.addEventListener('message', bcHandler);
    unsubs.push(() => bc.removeEventListener('message', bcHandler));
  }
  const stHandler = (ev) => {
    if (ev.key === STORAGE_KEY_ACTION && ev.newValue) {
      try { deliver(JSON.parse(ev.newValue)); } catch {}
    }
  };
  window.addEventListener('storage', stHandler);
  unsubs.push(() => window.removeEventListener('storage', stHandler));

  return () => unsubs.forEach((fn) => { try { fn(); } catch {} });
}
