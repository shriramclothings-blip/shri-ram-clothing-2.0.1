/**
 * ADITI 4.0 — CompanionMemoryService
 * Local persistent memory for companion mood, energy, interaction history & preferences.
 */
(function () {
  const KEY = 'aditi_companion_memory_v4';

  class CompanionMemoryService {
    constructor() {
      this.data = this._load();
    }

    _load() {
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) return JSON.parse(raw);
      } catch (e) {}
      return {
        interactions: 0,
        energy: 85,
        moodScore: 78,
        lastActivity: 'IDLE',
        recentActivities: [],
        lastInteractionTs: Date.now()
      };
    }

    _save() {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data));
      } catch (e) {}
    }

    recordActivity(activity) {
      this.data.lastActivity = activity;
      this.data.recentActivities.push(activity);
      if (this.data.recentActivities.length > 6) {
        this.data.recentActivities.shift();
      }
      if (activity === 'SLEEPING') this.data.energy = Math.min(100, this.data.energy + 12);
      else if (activity === 'RUNNING' || activity === 'DANCING') this.data.energy = Math.max(15, this.data.energy - 5);
      this._save();
    }

    recordInteraction(deltaMood = 3) {
      this.data.interactions += 1;
      this.data.moodScore = Math.max(10, Math.min(100, this.data.moodScore + deltaMood));
      this.data.lastInteractionTs = Date.now();
      this._save();
    }

    wasRecentlyDone(activity) {
      return this.data.recentActivities.slice(-2).includes(activity);
    }

    getSummary() {
      return { ...this.data };
    }
  }

  window.CompanionMemoryService = CompanionMemoryService;
})();
