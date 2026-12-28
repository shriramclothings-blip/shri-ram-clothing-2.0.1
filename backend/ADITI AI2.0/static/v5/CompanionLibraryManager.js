/**
 * ADITI 5.0 — CompanionLibraryManager
 * Fetches dynamically inspected 3D model metadata (VRM / GLB / GLTF / FBX) from /api/v5/library,
 * caches metadata only (NEVER loads all meshes into RAM!), and provides safe asset resolution.
 */

export class CompanionLibraryManager {
  constructor() {
    this.models = [];
    this.loadedAt = 0;
  }

  async refresh(force = false) {
    if (!force && this.models.length > 0 && Date.now() - this.loadedAt < 30000) {
      return this.models;
    }
    try {
      const res = await fetch('/api/v5/library');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      this.models = Array.isArray(data.models) ? data.models : [];
      this.loadedAt = Date.now();
    } catch (e) {
      console.warn('[CompanionLibrary] Failed to fetch library:', e);
    }
    return this.models;
  }

  getById(id) {
    return this.models.find((m) => m.id === id) || null;
  }

  getPath(id) {
    const found = this.getById(id);
    if (found) return found.path;
    return `/companion/assets/characters/${encodeURIComponent(id || 'ADITI-avtar.vrm')}`;
  }
}
