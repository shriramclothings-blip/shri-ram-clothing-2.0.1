/**
 * ADITI 5.0 — VirtualLifeStudio
 * Unifies Mode B (Multi-Agent Conversation Studio), Mode C (Virtual Family Mode),
 * and the Companion Library / Personality / Consent / Memory / Safety dashboards.
 */

import { CompanionLibraryManager } from './CompanionLibraryManager.js';
import { CompanionVoiceController } from './VoiceController.js';
import { DualVRMStage } from './DualVRMStage.js';

const PERSONALITY_LABELS = {
  confidence: 'Confidence', empathy: 'Empathy', curiosity: 'Curiosity',
  patience: 'Patience', friendliness: 'Friendliness', humour: 'Humour',
  emotionalSensitivity: 'Sensitivity', sociability: 'Sociability',
  assertiveness: 'Assertiveness', stubbornness: 'Stubbornness',
  introversion: 'Introversion', extroversion: 'Extroversion',
  playfulness: 'Playfulness', independence: 'Independence', affection: 'Affection',
};

const REGION_LABELS = {
  head: 'Head', hair: 'Hair', face: 'Face', shoulders: 'Shoulders',
  upperArms: 'Upper Arms', forearms: 'Forearms', hands: 'Hands',
  chest: 'Chest', back: 'Back', waist: 'Waist', legs: 'Legs', feet: 'Feet',
};

class VirtualLifeStudio {
  constructor() {
    this.library = new CompanionLibraryManager();
    this.state = null;
    this.models = [];
    this.activeTab = null;
    this.editingCompanionId = 'companion_b';
    this.studioStage = null;
    this.familyStage = null;
    this.libraryStage = null;
    this.familyAutoTimer = null;
    this.voice = new CompanionVoiceController({
      onSpeakingChange: (cid, speaking, text) => {
        this.studioStage?.setSpeaking(cid, speaking, text);
        this.familyStage?.setSpeaking(cid, speaking, text);
        const sub = document.getElementById('v5-studio-subtitle');
        const fsub = document.getElementById('v5-family-subtitle');
        if (speaking && text) {
          const comp = this.getCompanion(cid);
          const line = `${comp ? comp.name : cid}: ${text}`;
          if (sub) { sub.textContent = line; sub.classList.add('visible'); }
          if (fsub) { fsub.textContent = line; fsub.classList.add('visible'); }
        } else {
          if (sub) sub.classList.remove('visible');
          if (fsub) fsub.classList.remove('visible');
        }
      },
      onLevel: (cid, amp) => {
        this.studioStage?.setAudioLevel(cid, amp);
        this.familyStage?.setAudioLevel(cid, amp);
      }
    });
  }

  getCompanion(id) {
    return this.state?.companions?.find((c) => c.id === id) || null;
  }

  async init() {
    await this.refreshState();
    this.models = await this.library.refresh(true);
    this._bindControls();
    this.renderAll();
  }

  async refreshState() {
    try {
      const res = await fetch('/api/v5/state');
      if (res.ok) this.state = await res.json();
    } catch (e) {
      console.warn('[ADITI 5] state fetch warning:', e);
    }
  }

  onTabActivated(mode) {
    this.activeTab = mode;
    // Pause unused WebGL stages so GPU stays ultra-cool!
    this.studioStage?.setPaused(mode !== 'studio');
    this.familyStage?.setPaused(mode !== 'family');
    this.libraryStage?.setPaused(mode !== 'library');

    if (mode === 'studio') {
      this._ensureStudioStage();
      this.renderStudio();
    } else if (mode === 'family') {
      this._ensureFamilyStage();
      this.renderFamily();
    } else if (mode === 'library') {
      this._ensureLibraryStage();
      this.renderLibrary();
    }
  }

  _ensureStudioStage() {
    if (this.studioStage) {
      this.studioStage.resize();
      return;
    }
    const el = document.getElementById('v5-studio-viewport');
    if (!el) return;
    this.studioStage = new DualVRMStage(el, {
      onTouch: (cid, region) => this.handleBodyTouch(cid, region),
      onStatus: (slot, txt) => {
        const b = document.getElementById(slot === 'A' ? 'v5-studio-badge-a' : 'v5-studio-badge-b');
        if (b && txt !== 'Ready') b.textContent = txt;
        else this._refreshBadges();
      }
    });
    this._syncStageModels(this.studioStage);
  }

  _ensureFamilyStage() {
    if (this.familyStage) {
      this.familyStage.resize();
      return;
    }
    const el = document.getElementById('v5-family-viewport');
    if (!el) return;
    this.familyStage = new DualVRMStage(el, {
      onTouch: (cid, region) => this.handleBodyTouch(cid, region),
      onStatus: () => this._refreshBadges()
    });
    this._syncStageModels(this.familyStage);
  }

  _ensureLibraryStage() {
    if (this.libraryStage) {
      this.libraryStage.resize();
      return;
    }
    const el = document.getElementById('v5-library-preview');
    if (!el) return;
    this.libraryStage = new DualVRMStage(el, {
      singleMode: true,
      onTouch: (cid, region) => this.handleBodyTouch(cid, region)
    });
    const comp = this.getCompanion(this.editingCompanionId) || this.state?.companions?.[0];
    if (comp) this.libraryStage.loadActor('A', comp.modelFile, comp.id);
  }

  _syncStageModels(stage) {
    if (!stage || !this.state?.companions?.length) return;
    const ca = this.getCompanion('companion_a') || this.state.companions[0];
    const cb = this.getCompanion('companion_b') || this.state.companions[1] || ca;
    stage.loadActor('A', ca.modelFile, ca.id);
    if (!stage.singleMode) stage.loadActor('B', cb.modelFile, cb.id);
    this._refreshBadges();
  }

  _refreshBadges() {
    const ca = this.getCompanion('companion_a');
    const cb = this.getCompanion('companion_b');
    if (ca) {
      const e = ca.emotion?.label || 'Relaxation';
      const a1 = document.getElementById('v5-studio-badge-a');
      const a2 = document.getElementById('v5-family-badge-a');
      if (a1) a1.textContent = `${ca.name} • ${e}`;
      if (a2) a2.textContent = `${ca.name} • ${ca.currentActivity} • ${e}`;
    }
    if (cb) {
      const e = cb.emotion?.label || 'Relaxation';
      const b1 = document.getElementById('v5-studio-badge-b');
      const b2 = document.getElementById('v5-family-badge-b');
      if (b1) b1.textContent = `${cb.name} • ${e}`;
      if (b2) b2.textContent = `${cb.name} • ${cb.currentActivity} • ${e}`;
    }
  }

  async handleBodyTouch(companionId, region) {
    try {
      const res = await fetch('/api/v5/touch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companionId, region })
      });
      const data = await res.json();
      if (data.blocked || !data.result) return;
      const r = data.result;
      const comp = this.getCompanion(companionId);
      if (comp && r.emotion) comp.emotion = r.emotion;

      for (const st of [this.studioStage, this.familyStage, this.libraryStage]) {
        st?.setEmotion(companionId, r.emotion_primary, r.emotion_secondary, r.violation ? 0.9 : 0.78);
        st?.triggerGesture(companionId, r.gesture, 3.2);
      }
      this._refreshBadges();
      this.voice.speak(companionId, r.line, { ...(comp?.voice || {}), prosody: r.emotion?.prosody }, r.emotion_primary || 'relaxation');
      this._appendSubtitleLog({
        speaker_id: companionId,
        speaker_name: `${r.companion_name} [${region} • ${r.category}]`,
        text: r.line,
        emotion: r.emotion
      });
    } catch (e) {}
  }

  handleWsEvent(msg) {
    if (!msg || msg.type !== 'vl_event') return;
    if (msg.event === 'conversation_turn' && msg.turn) {
      const t = msg.turn;
      if (this.state?.conversation) {
        this.state.conversation.transcript = [...(this.state.conversation.transcript || []), t];
      }
      this._appendSubtitleLog(t);
      const comp = this.getCompanion(t.speaker_id);
      if (comp && t.emotion) {
        comp.emotion = t.emotion;
        for (const st of [this.studioStage, this.familyStage]) {
          st?.setEmotion(comp.id, t.emotion.primary, t.emotion.secondary, t.emotion.intensity || 0.75);
          st?.triggerGesture(comp.id, t.gesture || 'speaking', 3.5);
        }
      }
      this._refreshBadges();
      if (msg.usage && this.state) {
        this.state.usage = msg.usage;
        this._renderUsage();
      }
      if (t.speaker_id !== 'user' && comp) {
        const vCfg = { ...(comp.voice || {}), prosody: t.emotion?.prosody };
        this.voice.speak(comp.id, t.text, vCfg, t.emotion?.primary || 'relaxation');
      }
    } else if (msg.event === 'conversation_ended' || msg.event === 'conversation_status') {
      if (this.state?.conversation) this.state.conversation.status = msg.status;
      this._renderConvStatus();
    } else if (msg.event === 'relationship_updated' && msg.relationship) {
      if (this.state) this.state.relationship = msg.relationship;
      this._renderRelationship();
    } else if (msg.event === 'family_decision') {
      if (this.state) {
        this.state.relationship = msg.relationship || this.state.relationship;
        if (msg.companions) this.state.companions = msg.companions;
        if (msg.decision) this.state.family.log = [...(this.state.family.log || []), msg.decision].slice(-24);
      }
      this.renderFamily();
      this._refreshBadges();
      if (msg.decision) {
        this.studioStage?.triggerGesture('companion_a', msg.decision.choiceA.gesture, 4.0);
        this.familyStage?.triggerGesture('companion_a', msg.decision.choiceA.gesture, 4.0);
        this.familyStage?.triggerGesture('companion_b', msg.decision.choiceB.gesture, 4.0);
      }
    } else if (msg.event === 'companion_updated' && msg.companion) {
      if (this.state?.companions) {
        const idx = this.state.companions.findIndex((c) => c.id === msg.companion.id);
        if (idx >= 0) this.state.companions[idx] = msg.companion;
      }
      if (this.studioStage) this._syncStageModels(this.studioStage);
      if (this.familyStage) this._syncStageModels(this.familyStage);
      this.renderAll();
    } else if (msg.event === 'emergency_stop') {
      this.voice.stop();
      if (this.state) this.state.safety = msg.safety;
      this._renderConvStatus();
    }
  }

  _appendSubtitleLog(turn) {
    const feed = document.getElementById('v5-studio-transcript');
    if (!feed) return;
    const div = document.createElement('div');
    const cls = turn.speaker_id === 'user' ? 'user' : (turn.speaker_id === 'companion_b' ? 'slot-b' : 'slot-a');
    div.className = `v5-msg ${cls}`;
    const emo = turn.emotion?.label || '';
    const model = turn.model ? ` • ${turn.model}` : '';
    div.innerHTML = `<div class="v5-msg-head"><strong>${this._esc(turn.speaker_name)}</strong><span>${this._esc(emo + model)}</span></div><div>${this._esc(turn.text)}</div>`;
    feed.appendChild(div);
    feed.scrollTop = feed.scrollHeight;
  }

  _esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  renderAll() {
    if (!this.state) return;
    this.renderStudio();
    this.renderFamily();
    this.renderLibrary();
  }

  renderStudio() {
    if (!this.state) return;
    const ca = this.getCompanion('companion_a');
    const cb = this.getCompanion('companion_b');
    const provs = this.state.providers || [];
    const fillProv = (elId, selected) => {
      const el = document.getElementById(elId);
      if (!el) return;
      el.innerHTML = provs.map((p) => `<option value="${this._esc(p.id)}" ${p.id === selected ? 'selected' : ''}>${this._esc(p.label)}${p.configured ? '' : ' (Unset)'}</option>`).join('');
    };
    const fillModel = (elId, selected) => {
      const el = document.getElementById(elId);
      if (!el) return;
      el.innerHTML = this.models.map((m) => `<option value="${this._esc(m.id)}" ${m.id === selected ? 'selected' : ''}>${this._esc(m.name)}</option>`).join('');
    };
    if (ca) {
      fillProv('v5-a-provider', ca.providerProfile);
      fillModel('v5-a-model', ca.modelFile);
      const n = document.getElementById('v5-a-name'); if (n && document.activeElement !== n) n.value = ca.name;
      const g = document.getElementById('v5-a-gender'); if (g) g.value = ca.voice?.gender || 'male';
    }
    if (cb) {
      fillProv('v5-b-provider', cb.providerProfile);
      fillModel('v5-b-model', cb.modelFile);
      const n = document.getElementById('v5-b-name'); if (n && document.activeElement !== n) n.value = cb.name;
      const g = document.getElementById('v5-b-gender'); if (g) g.value = cb.voice?.gender || 'female';
    }
    this._renderConvStatus();
    this._renderUsage();
    this._refreshBadges();
  }

  _renderConvStatus() {
    const st = document.getElementById('v5-conv-status');
    if (st && this.state?.conversation) {
      const c = this.state.conversation;
      st.textContent = `Status: ${c.status.toUpperCase()} • Turn ${c.turnIndex}/${c.maxTurns} • Tokens: ${c.tokenCount}`;
    }
  }

  _renderUsage() {
    const el = document.getElementById('v5-usage-pill');
    if (el && this.state?.usage) {
      const u = this.state.usage;
      el.textContent = `Calls: ${u.total_calls} • Tokens: ${u.total_tokens}/${u.max_session_tokens}`;
    }
  }

  renderFamily() {
    if (!this.state) return;
    const presetSel = document.getElementById('v5-rel-preset');
    if (presetSel && this.state.relationshipPresets) {
      presetSel.innerHTML = Object.entries(this.state.relationshipPresets)
        .map(([k, v]) => `<option value="${k}" ${k === this.state.relationship?.preset ? 'selected' : ''}>${this._esc(v)}</option>`)
        .join('');
    }
    this._renderRelationship();
    const logEl = document.getElementById('v5-family-log');
    if (logEl) {
      const logs = [...(this.state.family?.log || [])].reverse();
      logEl.innerHTML = logs.length
        ? logs.map((l) => `<div class="v5-log-item"><span>${this._esc(l.summary)}</span><span class="v5-tag">${this._esc(l.scenario)}</span></div>`).join('')
        : '<div class="v5-log-item"><span>Click <strong>Next Life Moment</strong> or enable Auto-Simulation to let them decide independently.</span></div>';
    }
    this.loadMemories('shared');
    this._refreshBadges();
  }

  _renderRelationship() {
    const wrap = document.getElementById('v5-rel-meters');
    if (!wrap || !this.state?.relationship?.metrics) return;
    const labels = {
      trust: 'Trust', familiarity: 'Familiarity', affection: 'Affection',
      compatibility: 'Compatibility', respect: 'Respect',
      emotionalCloseness: 'Closeness', conflictLevel: 'Conflict',
      communicationQuality: 'Communication'
    };
    wrap.innerHTML = Object.entries(this.state.relationship.metrics).map(([k, v]) => `
      <div class="v5-meter">
        <span class="v5-meter-label">${labels[k] || k}</span>
        <div class="v5-meter-bar"><div class="v5-meter-fill" style="width:${Math.round(v)}%;${k === 'conflictLevel' ? 'background:#f43f5e;' : ''}"></div></div>
        <strong style="width:32px;text-align:right;color:#e2e8f0;">${Math.round(v)}</strong>
      </div>
    `).join('');
  }

  async loadMemories(layer = 'shared') {
    try {
      const q = layer === 'individual' ? `&companionId=${encodeURIComponent(this.editingCompanionId)}` : '';
      const res = await fetch(`/api/v5/memory?layer=${encodeURIComponent(layer)}${q}`);
      if (!res.ok) return;
      const data = await res.json();
      const box = document.getElementById('v5-memory-list');
      if (!box) return;
      box.innerHTML = (data.items || []).length
        ? data.items.map((m) => `<div class="v5-log-item"><span>[${this._esc(m.category)}] ${this._esc(m.text)}</span><button type="button" class="icon-btn" style="width:20px;height:20px;" onclick="window.v5Studio.deleteMemory('${layer}','${m.id}')">×</button></div>`).join('')
        : `<div class="v5-log-item"><span>No ${layer} memories yet.</span></div>`;
    } catch (e) {}
  }

  async deleteMemory(layer, id) {
    await fetch(`/api/v5/memory/${layer}/${id}?companionId=${encodeURIComponent(this.editingCompanionId)}`, { method: 'DELETE' });
    this.loadMemories(layer);
  }

  async addMemoryFromUI() {
    const layer = document.getElementById('v5-mem-layer')?.value || 'shared';
    const inp = document.getElementById('v5-mem-input');
    const text = (inp?.value || '').trim();
    if (!text) return;
    await fetch('/api/v5/memory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ layer, companionId: this.editingCompanionId, text, category: 'user_note', importance: 7 })
    });
    if (inp) inp.value = '';
    this.loadMemories(layer);
  }

  renderLibrary() {
    const grid = document.getElementById('v5-library-grid');
    const comp = this.getCompanion(this.editingCompanionId);
    if (grid) {
      grid.innerHTML = this.models.map((m) => `
        <div class="v5-lib-card ${comp?.modelFile === m.id ? 'selected' : ''}" onclick="window.v5Studio.assignModel('${this._esc(m.id)}')">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="font-size:12px;color:#fff;">${this._esc(m.name)}</strong>
            <span class="v5-tag">${this._esc(m.spec)}</span>
          </div>
          <div style="font-size:10px;color:var(--text-secondary);font-family:var(--mono);">
            ${m.sizeMB} MB • ${m.springBoneChains} springs • ${(m.blendshapes || []).length} expr
          </div>
          <div style="font-size:9.5px;color:#64748b;">Click to preview &amp; assign to ${this._esc(comp?.name || 'companion')}</div>
        </div>
      `).join('');
    }
    this._renderPersonalityEditor();
    this._renderBoundaryEditor();
  }

  _renderPersonalityEditor() {
    const box = document.getElementById('v5-personality-sliders');
    const comp = this.getCompanion(this.editingCompanionId);
    if (!box || !comp) return;
    box.innerHTML = Object.entries(PERSONALITY_LABELS).map(([k, lbl]) => {
      const val = comp.personality?.[k] ?? 50;
      return `<label class="v5-slider-item">
        <span style="display:flex;justify-content:space-between;"><span>${lbl}</span><strong id="v5-p-${k}-val">${val}</strong></span>
        <input type="range" min="0" max="100" value="${val}" oninput="document.getElementById('v5-p-${k}-val').textContent=this.value" onchange="window.v5Studio.updatePersonality('${k}', Number(this.value))" />
      </label>`;
    }).join('');
  }

  _renderBoundaryEditor() {
    const box = document.getElementById('v5-boundary-grid');
    const comp = this.getCompanion(this.editingCompanionId);
    if (!box || !comp) return;
    box.innerHTML = Object.entries(REGION_LABELS).map(([reg, lbl]) => {
      const cfg = comp.boundaries?.[reg] || { category: 'neutral', sensitivity: 5 };
      return `<div class="v5-row" style="font-size:10.5px;">
        <span>${lbl}</span>
        <select class="v5-select" style="padding:3px 5px;font-size:10px;" onchange="window.v5Studio.updateBoundary('${reg}', this.value)">
          <option value="friendly" ${cfg.category === 'friendly' ? 'selected' : ''}>Friendly</option>
          <option value="neutral" ${cfg.category === 'neutral' ? 'selected' : ''}>Neutral</option>
          <option value="protected" ${cfg.category === 'protected' ? 'selected' : ''}>Protected</option>
        </select>
      </div>`;
    }).join('');
  }

  async assignModel(modelId) {
    this.libraryStage?.loadActor('A', modelId, this.editingCompanionId);
    await fetch(`/api/v5/companions/${this.editingCompanionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelFile: modelId })
    });
  }

  async updatePersonality(key, value) {
    await fetch(`/api/v5/companions/${this.editingCompanionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ personality: { [key]: value } })
    });
  }

  async updateBoundary(region, category) {
    await fetch(`/api/v5/companions/${this.editingCompanionId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ boundaries: { [region]: { category } } })
    });
  }

  async saveCompanionField(cid, patch) {
    await fetch(`/api/v5/companions/${cid}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch)
    });
  }

  async startConversation() {
    const topic = document.getElementById('v5-conv-topic')?.value || 'Human intelligence and artificial intelligence';
    const style = document.getElementById('v5-conv-style')?.value || 'friendly';
    const maxTurns = parseInt(document.getElementById('v5-conv-turns')?.value || '8', 10);
    const feed = document.getElementById('v5-studio-transcript');
    if (feed) feed.innerHTML = '';
    const res = await fetch('/api/v5/conversation/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companionA: 'companion_a', companionB: 'companion_b', topic, style, maxTurns, maxTokens: 8000 })
    });
    const data = await res.json();
    if (!data.success && feed) {
      feed.innerHTML = `<div class="v5-msg user">${this._esc(data.error || 'Could not start conversation.')}</div>`;
    }
  }

  async pauseConversation() { await fetch('/api/v5/conversation/pause', { method: 'POST' }); }
  async resumeConversation() { await fetch('/api/v5/conversation/resume', { method: 'POST' }); }
  async stopConversation() { this.voice.stop(); await fetch('/api/v5/conversation/stop', { method: 'POST' }); }

  async joinConversation() {
    const inp = document.getElementById('v5-join-input');
    const text = (inp?.value || '').trim();
    if (!text) return;
    if (inp) inp.value = '';
    await fetch('/api/v5/conversation/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
  }

  async setRelationshipPreset(preset) {
    await fetch('/api/v5/family/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ preset })
    });
    await this.refreshState();
    this.renderFamily();
  }

  async nextFamilyMoment() {
    await fetch('/api/v5/family/decide', { method: 'POST' });
  }

  toggleAutoFamily(enabled) {
    clearInterval(this.familyAutoTimer);
    this.familyAutoTimer = null;
    if (enabled) {
      this.familyAutoTimer = setInterval(() => this.nextFamilyMoment(), 32000);
      this.nextFamilyMoment();
    }
  }

  async resetFamily() {
    await fetch('/api/v5/family/reset', { method: 'POST' });
    await this.refreshState();
    this.renderFamily();
  }

  async emergencyStopAll() {
    this.voice.stop();
    this.toggleAutoFamily(false);
    await fetch('/api/v5/safety/emergency_stop', { method: 'POST' });
    await this.refreshState();
    this._renderConvStatus();
  }

  toggleDualDesktopCompanion(enabled) {
    if (window.electronAPI?.companion?.updateSettings) {
      window.electronAPI.companion.updateSettings({
        multiCompanion: {
          enabled: Boolean(enabled),
          mode: enabled ? 'family' : 'single',
          modelB: this.getCompanion('companion_a')?.modelFile || 'ADITI-1.2.vrm'
        }
      });
    }
  }

  _bindControls() {
    const bindSel = (id, fn) => { const el = document.getElementById(id); if (el) el.onchange = () => fn(el.value); };
    bindSel('v5-a-provider', (v) => this.saveCompanionField('companion_a', { providerProfile: v }));
    bindSel('v5-b-provider', (v) => this.saveCompanionField('companion_b', { providerProfile: v }));
    bindSel('v5-a-model', (v) => this.saveCompanionField('companion_a', { modelFile: v }));
    bindSel('v5-b-model', (v) => this.saveCompanionField('companion_b', { modelFile: v }));
    bindSel('v5-a-gender', (v) => this.saveCompanionField('companion_a', { voice: { gender: v } }));
    bindSel('v5-b-gender', (v) => this.saveCompanionField('companion_b', { voice: { gender: v } }));
    bindSel('v5-edit-target', (v) => {
      this.editingCompanionId = v;
      const c = this.getCompanion(v);
      if (c && this.libraryStage) this.libraryStage.loadActor('A', c.modelFile, c.id);
      this.renderLibrary();
    });
    bindSel('v5-mem-layer', (v) => this.loadMemories(v));
    const na = document.getElementById('v5-a-name'); if (na) na.onchange = () => this.saveCompanionField('companion_a', { name: na.value });
    const nb = document.getElementById('v5-b-name'); if (nb) nb.onchange = () => this.saveCompanionField('companion_b', { name: nb.value });
  }
}

window.v5Studio = new VirtualLifeStudio();
window.addEventListener('DOMContentLoaded', () => {
  window.v5Studio.init();
});
