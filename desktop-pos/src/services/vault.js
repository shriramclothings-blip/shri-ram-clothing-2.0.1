// Abstraction over Electron safeStorage IPC (with browser fallback for dev preview)
const hasElectron = typeof window !== 'undefined' && Boolean(window.posDesktop);

export const vault = {
  async get(key, fallback = null) {
    try {
      if (hasElectron) {
        const val = await window.posDesktop.vaultGet(key);
        return val === null || val === undefined ? fallback : val;
      }
      const raw = localStorage.getItem(`src_pos_${key}`);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },

  async set(key, value) {
    try {
      if (hasElectron) {
        return await window.posDesktop.vaultSet(key, value);
      }
      localStorage.setItem(`src_pos_${key}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },

  async del(key) {
    try {
      if (hasElectron) {
        return await window.posDesktop.vaultDelete(key);
      }
      localStorage.removeItem(`src_pos_${key}`);
      return true;
    } catch {
      return false;
    }
  },

  isDesktop: hasElectron,
};
