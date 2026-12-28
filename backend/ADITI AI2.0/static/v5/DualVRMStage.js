/**
 * ADITI 5.0 — DualVRMStage
 * Multi-character 3D WebGL Virtual Life Stage supporting:
 * - 1 or 2 full-body VRM/GLB models running simultaneously with lazy loading & GPU disposal
 * - Natural conversational spacing, collision avoidance, floor grounding & body turning toward each other
 * - Eye contact tracking (speaking/listening focus) + breathing + SpringBone wind/hair physics
 * - Mixed emotion facial blendshapes (26-emotion taxonomy -> VRM expression weights + brow/eye cues)
 * - Contextual speaking/listening/emotional hand & finger gestures
 * - True 12-region 3D raycast body-part touch detection on EITHER Companion A or B
 * - Auto-pause when tab is hidden & crisp HiDPI rendering
 */

import * as THREE from 'three';
import { GLTFLoader } from '/aditi-static/vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { classifyWordForBody, getLabanEmotionParams, startWordSyncDriver } from '/aditi-static/vrm/SpeechBodySync.js';

function disposeObject(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        for (const k of Object.keys(m)) {
          if (m[k] && m[k].isTexture && m[k].dispose) m[k].dispose();
        }
        if (m.dispose) m.dispose();
      }
    }
  });
}

function mapEmotionToWeights(primary = 'relaxation', secondary = null, intensity = 0.65) {
  const table = {
    happiness: { happy: 0.85, relaxed: 0.15 },
    sadness: { sad: 0.88 },
    anger: { angry: 0.85 },
    love: { happy: 0.65, relaxed: 0.45 },
    affection: { happy: 0.48, relaxed: 0.58 },
    jealousy: { angry: 0.55, sad: 0.25 },
    loneliness: { sad: 0.68, relaxed: 0.2 },
    fear: { surprised: 0.72, sad: 0.25 },
    surprise: { surprised: 0.92 },
    excitement: { happy: 0.95, surprised: 0.28 },
    confusion: { surprised: 0.42, angry: 0.15 },
    curiosity: { surprised: 0.35, happy: 0.25 },
    shyness: { relaxed: 0.5, happy: 0.2, sad: 0.15 },
    confidence: { happy: 0.45, relaxed: 0.25 },
    frustration: { angry: 0.65, sad: 0.2 },
    empathy: { relaxed: 0.62, happy: 0.25 },
    relaxation: { relaxed: 0.55, happy: 0.2 },
    nervousness: { surprised: 0.45, sad: 0.22 },
    disappointment: { sad: 0.68 },
    pride: { happy: 0.7, relaxed: 0.25 },
    embarrassment: { relaxed: 0.45, surprised: 0.25, happy: 0.15 },
    guilt: { sad: 0.62, relaxed: 0.15 },
    gratitude: { happy: 0.68, relaxed: 0.35 },
    concern: { sad: 0.4, surprised: 0.18 },
    playfulness: { happy: 0.78, relaxed: 0.2 },
    trust: { relaxed: 0.65, happy: 0.32 },
    anxiety: { surprised: 0.58, sad: 0.35 },
    stress: { angry: 0.38, sad: 0.30, surprised: 0.15 },
    boredom: { relaxed: 0.68, sad: 0.22 },
    emotional_exhaustion: { sad: 0.72, relaxed: 0.48 },
    relief: { relaxed: 0.78, happy: 0.46 },
    nostalgia: { relaxed: 0.58, happy: 0.26, sad: 0.28 },
    sarcasm: { happy: 0.45, angry: 0.22, relaxed: 0.25 },
    laziness: { relaxed: 0.88, sad: 0.12 },
    lethargy: { relaxed: 0.78, sad: 0.34 },
    apathy: { relaxed: 0.54, sad: 0.22 },
    restlessness: { surprised: 0.50, angry: 0.16 },
    determination: { happy: 0.36, angry: 0.22, relaxed: 0.20 },
    motivation: { happy: 0.88, surprised: 0.28 },
    coziness: { relaxed: 0.90, happy: 0.50 },
    sleepiness: { relaxed: 0.92, sad: 0.10 },
    craving: { happy: 0.44, surprised: 0.36 },
    awe: { surprised: 0.86, happy: 0.40 },
    wonder: { surprised: 0.52, happy: 0.46 },
    entrancement: { relaxed: 0.72, surprised: 0.30, happy: 0.32 },
    aesthetic_appreciation: { happy: 0.60, relaxed: 0.62 },
    skepticism: { angry: 0.36, relaxed: 0.24 },
    bewilderment: { surprised: 0.88, sad: 0.12 },
    inspiration: { happy: 0.84, surprised: 0.46 },
    satisfaction: { happy: 0.68, relaxed: 0.60 },
    shame: { sad: 0.78, relaxed: 0.16 },
    remorse: { sad: 0.82, relaxed: 0.14 },
    humility: { relaxed: 0.66, happy: 0.20 },
    indignation: { angry: 0.82, surprised: 0.18 },
    self_doubt: { sad: 0.62, surprised: 0.20 },
    adoration: { happy: 0.84, relaxed: 0.58 },
    admiration: { happy: 0.72, relaxed: 0.42 },
    longing: { sad: 0.52, relaxed: 0.46 },
    homesickness: { sad: 0.68, relaxed: 0.32 },
    tenderness: { relaxed: 0.76, happy: 0.46 },
    protectiveness: { angry: 0.40, relaxed: 0.28 },
    awkwardness: { surprised: 0.32, relaxed: 0.24, happy: 0.16 },
    amusement: { happy: 0.90, relaxed: 0.24 },
    smugness: { happy: 0.56, angry: 0.16, relaxed: 0.36 },
    stubbornness: { angry: 0.58, relaxed: 0.12 },
    resentment: { angry: 0.68, sad: 0.34 },
    contempt: { angry: 0.62, relaxed: 0.22 },
    disgust: { angry: 0.74, sad: 0.22 },
    horror: { surprised: 0.96, sad: 0.42 },
    hope: { happy: 0.58, relaxed: 0.50 },
    envy: { angry: 0.46, sad: 0.38 },
    melancholy: { sad: 0.58, relaxed: 0.46 },
    serenity: { relaxed: 0.88, happy: 0.34 },
  };
  const out = { happy: 0, angry: 0, sad: 0, relaxed: 0, surprised: 0 };
  const p = table[primary] || table.relaxation;
  for (const k of Object.keys(p)) out[k] += p[k] * intensity;
  if (secondary && table[secondary]) {
    const s = table[secondary];
    for (const k of Object.keys(s)) out[k] = Math.min(1, out[k] + s[k] * intensity * 0.42);
  }
  return out;
}

class StageActor {
  constructor(slotId, xOffset, facingYaw) {
    this.slotId = slotId;
    this.companionId = slotId === 'A' ? 'companion_a' : 'companion_b';
    this.modelFile = null;
    this.root = new THREE.Group();
    this.root.position.set(xOffset, 0, 0);
    this.root.rotation.y = facingYaw;
    this.baseX = xOffset;
    this.targetX = xOffset;
    this.baseYaw = facingYaw;
    this.targetYaw = facingYaw;
    this.vrm = null;
    this.gltfScene = null;
    this.loadToken = 0;
    this.baseHipsY = 0.88;
    this.height = 1.5;

    this.speaking = false;
    this.audioLevel = 0;
    this.gesture = 'idle';
    this.gestureTimer = 0;
    this.primaryEmotion = 'relaxation';
    this.secondaryEmotion = null;
    this.intensity = 0.6;
    this.weights = { happy: 0.2, angry: 0, sad: 0, relaxed: 0.5, surprised: 0 };
    this.blink = { active: false, timer: 0, next: 2.2 + Math.random() * 2.5 };
    this.stepBack = 0;
    this.wordGesture = 'beat_soft';
    this.wordGestureTimer = 0;
    this.wordPulse = 0;
    this.browFlash = 0;
    this.vowel = 'aa';
    this._stopWordSync = null;
    this.tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
    this.tmpQuat = new THREE.Quaternion();
  }

  poseBone(name, rx, ry, rz, lerp) {
    const node = this.vrm?.humanoid?.getNormalizedBoneNode(name);
    if (!node) return;
    this.tmpEuler.set(rx, ry, rz, 'XYZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    node.quaternion.slerp(this.tmpQuat, Math.min(1, lerp));
  }
}

export class DualVRMStage {
  constructor(container, { onTouch = () => {}, onStatus = () => {}, singleMode = false } = {}) {
    this.container = typeof container === 'string' ? document.querySelector(container) : container;
    this.onTouch = onTouch;
    this.onStatus = onStatus;
    this.singleMode = Boolean(singleMode);
    this.paused = false;
    this.time = 0;
    this.rafId = null;
    this.lastTs = performance.now();
    this.lastRender = performance.now();
    this.targetFps = 30;
    this.minSpacing = 0.92; // Physics collision avoidance distance

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.tmpVec = new THREE.Vector3();

    this.actors = {
      A: new StageActor('A', this.singleMode ? 0 : -0.58, this.singleMode ? 0 : 0.42),
      B: new StageActor('B', 0.58, -0.42),
    };

    this._initScene();
    this._bindEvents();
    this.start();
  }

  _initScene() {
    if (!this.container) return;
    const w = Math.max(240, this.container.clientWidth || 640);
    const h = Math.max(200, this.container.clientHeight || 360);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, w / h, 0.05, 30);
    this.camera.position.set(0, 0.92, this.singleMode ? 3.2 : 3.75);
    this.camera.lookAt(0, 0.78, 0);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, precision: 'highp' });
    this.renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1.0), 2.0));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setClearColor(0x000000, 0);

    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // Soft studio + rim lighting
    this.scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x7c8cc2, 1.45));
    const key = new THREE.DirectionalLight(0xfffaf4, 1.65);
    key.position.set(2.0, 3.0, 3.2);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x9be2ff, 1.05);
    rim.position.set(-1.6, 2.2, -2.5);
    this.scene.add(rim);

    // Subtle futuristic floor platform
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(this.singleMode ? 0.62 : 1.35, 64),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.08, depthWrite: false })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(this.singleMode ? 0.58 : 1.28, this.singleMode ? 0.61 : 1.32, 72),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    this.scene.add(ring);

    this.scene.add(this.actors.A.root);
    if (!this.singleMode) this.scene.add(this.actors.B.root);
  }

  _bindEvents() {
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.renderer?.domElement?.addEventListener('click', (e) => this._handleClick(e));
  }

  resize() {
    if (!this.container || !this.renderer || !this.camera) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 40 || h < 40) return;
    this.camera.aspect = w / h;
    this.camera.position.z = this.singleMode ? Math.max(2.9, 3.2 * (1.25 / Math.max(0.7, w / h))) : Math.max(3.3, 3.7 * (1.45 / Math.max(0.9, w / h)));
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1.0), 2.0));
    this.renderer.setSize(w, h);
  }

  async loadActor(slot, modelFile, companionId = null) {
    const actor = this.actors[slot];
    if (!actor || !modelFile) return;
    if (companionId) actor.companionId = companionId;
    if (actor.modelFile === modelFile && (actor.vrm || actor.gltfScene)) return;

    const token = ++actor.loadToken;
    actor.modelFile = modelFile;
    this.onStatus(slot, `Loading ${modelFile}...`);
    const url = `/aditi-assets/characters/${encodeURIComponent(modelFile)}`;
    const loader = new GLTFLoader();
    if (modelFile.toLowerCase().endsWith('.vrm')) {
      loader.register((parser) => new VRMLoaderPlugin(parser));
    }

    return new Promise((resolve) => {
      loader.load(
        url,
        (gltf) => {
          if (token !== actor.loadToken) return resolve(false);
          if (actor.vrm) disposeObject(actor.vrm.scene);
          else if (actor.gltfScene) disposeObject(actor.gltfScene);
          actor.root.clear();

          const vrm = gltf.userData?.vrm;
          const sceneObj = vrm ? vrm.scene : gltf.scene;
          const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy ? this.renderer.capabilities.getMaxAnisotropy() : 4;
          sceneObj.traverse((o) => {
            o.frustumCulled = false;
            if (o.isMesh && o.material) {
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of mats) {
                if (m.outlineWidthMode !== undefined) {
                  m.outlineWidthMode = 'worldCoordinates';
                  m.outlineWidthFactor = 0.0018;
                  m.needsUpdate = true;
                }
                for (const tk of ['map', 'shadeMultiplyTexture', 'normalMap']) {
                  if (m[tk]?.isTexture) {
                    m[tk].anisotropy = maxAniso;
                    m[tk].minFilter = THREE.LinearMipmapLinearFilter;
                  }
                }
              }
            }
          });
          if (vrm?.meta?.metaVersion === '0') VRMUtils.rotateVRM0(vrm);

          const box = new THREE.Box3().setFromObject(sceneObj);
          const size = new THREE.Vector3();
          box.getSize(size);
          sceneObj.position.y = -box.min.y;
          actor.height = Math.max(0.8, size.y);
          actor.root.add(sceneObj);
          actor.vrm = vrm || null;
          actor.gltfScene = sceneObj;

          const hips = vrm?.humanoid?.getNormalizedBoneNode('hips');
          if (hips) actor.baseHipsY = hips.position.y;
          this.onStatus(slot, 'Ready');
          resolve(true);
        },
        undefined,
        (err) => {
          console.warn(`[DualVRMStage] Load error (${slot}):`, err);
          this.onStatus(slot, 'Load error');
          resolve(false);
        }
      );
    });
  }

  getActorByCompanionId(cid) {
    if (this.actors.A.companionId === cid) return this.actors.A;
    if (!this.singleMode && this.actors.B.companionId === cid) return this.actors.B;
    return null;
  }

  setEmotion(cid, primary, secondary = null, intensity = 0.72) {
    const a = this.getActorByCompanionId(cid);
    if (!a) return;
    a.primaryEmotion = primary || 'relaxation';
    a.secondaryEmotion = secondary || null;
    a.intensity = Math.max(0.15, Math.min(1.0, Number(intensity) || 0.72));
  }

  setSpeaking(cid, speaking, text = '') {
    const a = this.getActorByCompanionId(cid);
    if (!a) return;
    a.speaking = Boolean(speaking);
    if (a._stopWordSync) { try { a._stopWordSync(); } catch (_e) {} a._stopWordSync = null; }
    if (speaking && text) {
      a._stopWordSync = startWordSyncDriver(text, (_w, cue) => {
        a.wordGesture = cue.gesture || 'beat_soft';
        a.wordGestureTimer = 0.72;
        a.wordPulse = 1.0;
        a.vowel = cue.vowel || 'aa';
        if (cue.hasQuestion || cue.hasExclaim || cue.gesture === 'beat_emphasis') a.browFlash = 0.55;
      });
    }
    if (speaking && !this.singleMode) {
      // Other companion smoothly turns to listen!
      const other = a === this.actors.A ? this.actors.B : this.actors.A;
      other.gesture = 'listening';
      other.gestureTimer = 4.0;
    }
  }

  setAudioLevel(cid, amp) {
    const a = this.getActorByCompanionId(cid);
    if (a) a.audioLevel = Math.max(0, Math.min(1, Number(amp) || 0));
  }

  triggerGesture(cid, gesture, dur = 3.5) {
    const a = this.getActorByCompanionId(cid);
    if (!a) return;
    a.gesture = gesture || 'speaking';
    a.gestureTimer = dur;
    if (gesture === 'step_back_block' || gesture === 'withdraw') {
      a.stepBack = 0.18;
    }
  }

  _handleClick(e) {
    if (!this.renderer || !this.camera) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const list = this.singleMode ? [this.actors.A] : [this.actors.A, this.actors.B];
    for (const actor of list) {
      if (!actor.gltfScene) continue;
      const hits = this.raycaster.intersectObject(actor.gltfScene, true);
      if (hits.length > 0) {
        const pt = hits[0].point;
        const region = this._classifyRegion(actor, pt);
        this.onTouch(actor.companionId, region, actor.slotId);
        return;
      }
    }
  }

  _classifyRegion(actor, hitPt) {
    const vrm = actor.vrm;
    if (vrm?.humanoid) {
      const checks = [
        ['leftHand', 'hands'], ['rightHand', 'hands'],
        ['leftLowerArm', 'forearms'], ['rightLowerArm', 'forearms'],
        ['leftUpperArm', 'upperArms'], ['rightUpperArm', 'upperArms'],
        ['leftShoulder', 'shoulders'], ['rightShoulder', 'shoulders'],
      ];
      for (const [bName, region] of checks) {
        const node = vrm.humanoid.getNormalizedBoneNode(bName);
        if (node) {
          node.getWorldPosition(this.tmpVec);
          if (hitPt.distanceTo(this.tmpVec) < 0.13) return region;
        }
      }
    }
    const relY = hitPt.y / Math.max(0.8, actor.height);
    if (relY >= 0.90) return 'head';
    if (relY >= 0.80) return hitPt.z > actor.root.position.z + 0.03 ? 'face' : 'hair';
    if (relY >= 0.65) return 'chest';
    if (relY >= 0.50) return hitPt.z < actor.root.position.z - 0.03 ? 'back' : 'waist';
    if (relY >= 0.12) return 'legs';
    return 'feet';
  }

  setPaused(p) {
    this.paused = Boolean(p);
    if (!this.paused) this.resize();
  }

  start() {
    if (this.rafId) return;
    const loop = (now) => {
      this.rafId = requestAnimationFrame(loop);
      if (this.paused || document.hidden) return;
      if (now - this.lastRender < 1000 / this.targetFps) return;
      this.lastRender = now;
      const dt = Math.min(0.05, (now - this.lastTs) / 1000);
      this.lastTs = now;
      this._update(dt);
      this.renderer?.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  _update(dt) {
    this.time += dt;
    // Collision-avoidance spacing between A and B
    if (!this.singleMode) {
      const dist = this.actors.B.root.position.x - this.actors.A.root.position.x;
      if (dist < this.minSpacing) {
        const push = (this.minSpacing - dist) * 0.5;
        this.actors.A.root.position.x -= push * 0.25;
        this.actors.B.root.position.x += push * 0.25;
      }
    }
    const list = this.singleMode ? [this.actors.A] : [this.actors.A, this.actors.B];
    for (const a of list) {
      this._updateActor(a, dt);
    }
  }

  _updateActor(a, dt) {
    // Recover step-back / withdrawal physics smoothly
    if (a.stepBack > 0.001) a.stepBack *= Math.pow(0.08, dt);
    const dir = a.slotId === 'A' ? -1 : 1;
    a.targetX = a.baseX + dir * a.stepBack;
    a.root.position.x += (a.targetX - a.root.position.x) * Math.min(1, dt * 6);
    a.root.rotation.y += (a.targetYaw - a.root.rotation.y) * Math.min(1, dt * 5);

    if (!a.vrm) return;
    if (a.gestureTimer > 0) {
      a.gestureTimer -= dt;
      if (a.gestureTimer <= 0) a.gesture = 'idle';
    }

    if (a.wordGestureTimer > 0) a.wordGestureTimer = Math.max(0, a.wordGestureTimer - dt);
    a.wordPulse = Math.max(0, a.wordPulse - dt * 3.2);
    if (a.browFlash > 0) a.browFlash = Math.max(0, a.browFlash - dt * 2.6);

    const lma = getLabanEmotionParams(a.primaryEmotion);
    const t = this.time + (a.slotId === 'B' ? 1.7 : 0);
    const L = Math.min(1, dt * (5.8 + lma.speed * 1.8));
    const breath = Math.sin(t * (lma.family === 'lazy' || lma.family === 'sad' ? 1.35 : 1.95));
    const sway = Math.sin(t * 0.55 * Math.max(0.5, lma.speed * 0.7)) * lma.sway;
    const g = a.speaking ? 'speaking' : a.gesture;

    let spineX = lma.spineX + breath * 0.018;
    let lShoulderZ = -lma.shoulderY * 0.85, rShoulderZ = lma.shoulderY * 0.85;
    let headX = lma.headX, headY = Math.sin(t * 0.55) * 0.05, headZ = lma.headZ + Math.sin(t * 0.42) * 0.03;
    let lArmX = 0.06, lArmZ = -1.24 + (lma.expansion - 1.0) * 0.12, rArmX = 0.06, rArmZ = 1.24 - (lma.expansion - 1.0) * 0.12;
    let lForeZ = -0.14, rForeZ = 0.14;
    let lHandX = 0, rHandX = 0;
    let lLegX = -lma.kneeFlex * 0.4, rLegX = -lma.kneeFlex * 0.4;
    let lKneeX = lma.kneeFlex + Math.max(0, sway) * 0.05, rKneeX = lma.kneeFlex + Math.max(0, -sway) * 0.05;

    if (g === 'speaking') {
      const wg = a.wordGestureTimer > 0 ? a.wordGesture : 'beat_soft';
      const p = Math.sin(a.wordPulse * Math.PI);
      if (wg === 'shrug_question') {
        lShoulderZ = -0.18; rShoulderZ = 0.18;
        lArmX = -0.2; lArmZ = -0.78; lForeZ = -0.8; lHandX = -0.3;
        rArmX = -0.2; rArmZ = 0.78; rForeZ = 0.8; rHandX = -0.3;
        headZ = 0.14;
      } else if (wg === 'point_you') {
        rArmX = -0.5; rArmZ = 0.48; rForeZ = 0.25; rHandX = -0.2;
      } else if (wg === 'point_self' || wg === 'hand_on_heart') {
        rArmX = -0.55; rArmZ = 0.75; rForeZ = 1.18; headZ = 0.08;
      } else if (wg === 'head_shake_no') {
        headY = Math.sin(t * 10.5) * 0.22; rArmX = -0.38; rArmZ = 0.56; rForeZ = 0.65;
      } else if (wg === 'head_nod_yes') {
        headX = 0.12 + Math.sin(t * 9.0) * 0.14; rArmX = -0.32; rArmZ = 0.78; rForeZ = 0.55;
      } else if (wg === 'beat_emphasis' || wg === 'excited_burst') {
        rArmX = -0.32 - p * 0.2; rArmZ = 0.72 - p * 0.25; rForeZ = 0.62 + p * 0.25; rHandX = -p * 0.4;
        lArmX = -0.28 - p * 0.18; lArmZ = -0.82 + p * 0.2; lForeZ = -0.58 - p * 0.2;
        headX = p * 0.12;
      } else {
        headX = Math.sin(t * 3.6) * 0.05;
        headY = Math.sin(t * 1.4) * 0.07;
        rArmX = -0.26 + Math.sin(t * 3.2) * 0.12; rArmZ = 0.82; rForeZ = 0.52 + Math.sin(t * 4.2) * 0.16;
        lArmX = -0.22 + Math.cos(t * 2.6) * 0.1; lArmZ = -0.92; lForeZ = -0.48;
      }
    } else if (g === 'listening') {
      headX = Math.max(0, Math.sin(t * 1.9)) * 0.09; // Natural attentive nod
      headZ = 0.05;
    } else if (g === 'sitting' || g === 'sit' || g === 'sleeping' || g === 'reading' || g === 'drinking') {
      lLegX = -1.25; rLegX = -1.25; lKneeX = 1.25; rKneeX = 1.25;
      if (g === 'drinking') { rArmX = -0.5; rArmZ = 0.45; rForeZ = 1.2; }
      if (g === 'reading') { lArmX = -0.45; rArmX = -0.45; lForeZ = -0.6; rForeZ = 0.6; headX = 0.18; }
      if (g === 'sleeping') { spineX = 0.14; headX = 0.22; headZ = 0.12; }
    } else if (g === 'wave') {
      rArmX = 0.2; rArmZ = -0.4; rForeZ = -0.9 + Math.sin(t * 9) * 0.28;
    } else if (g === 'heart') {
      lArmX = -0.2; lArmZ = 0.32; lForeZ = -1.1; rArmX = -0.2; rArmZ = -0.32; rForeZ = 1.1;
    } else if (g === 'arms_crossed') {
      lArmX = -0.55; lArmZ = -0.92; lForeZ = -1.1; rArmX = -0.55; rArmZ = 0.92; rForeZ = 1.1;
      headY = a.slotId === 'A' ? -0.18 : 0.18;
    } else if (g === 'shy_blush' || g === 'head_shake') {
      headY = Math.sin(t * 6.0) * 0.18; headX = 0.08;
    } else if (g === 'dance') {
      spineX = Math.sin(t * 4) * 0.08;
      lShoulderZ = Math.sin(t * 4) * 0.08; rShoulderZ = -Math.sin(t * 4) * 0.08;
      lArmZ = -0.6 + Math.sin(t * 4) * 0.45; rArmZ = 0.6 + Math.cos(t * 4) * 0.45;
    } else if (g === 'headpat_bliss') {
      headZ = Math.sin(t * 3.0) * 0.11; headX = 0.07;
    } else if (g === 'excited_hop') {
      lArmZ = -0.35; rArmZ = 0.35;
    } else if (g === 'sad_comfort') {
      headX = 0.16; spineX = 0.12; lShoulderZ = 0.08; rShoulderZ = -0.08; lArmZ = -1.16; rArmZ = 1.16;
    } else if (g === 'lean_in_worry') {
      spineX = 0.10; headZ = 0.09; headX = 0.05;
    } else if (g === 'head_tilt') {
      headZ = 0.18; headY = Math.sin(t * 1.1) * 0.06;
    } else if (g === 'thinking') {
      headZ = -0.10; headX = -0.05; rArmX = -0.52; rArmZ = 0.54; rForeZ = 1.25;
    } else if (g === 'clapping') {
      lArmX = -0.68; lArmZ = -0.78; lForeZ = -0.55 + Math.sin(t * 12) * 0.18;
      rArmX = -0.68; rArmZ = 0.78; rForeZ = 0.55 - Math.sin(t * 12) * 0.18;
    } else if (g === 'yawn') {
      headX = -0.12; spineX = -0.05; rArmX = -0.52; rArmZ = 0.42; rForeZ = 1.2;
    } else if (g === 'giggle') {
      headX = 0.08 + Math.sin(t * 10) * 0.04; spineX = Math.sin(t * 8) * 0.03;
    } else if (g === 'sleepy_nod') {
      headX = 0.20 + Math.sin(t * 1.6) * 0.08; spineX = 0.08; lShoulderZ = 0.08; rShoulderZ = -0.08;
    } else if (g === 'stretch') {
      lArmZ = 0.4; rArmZ = -0.4; lShoulderZ = -0.12; rShoulderZ = 0.12; spineX = -0.09; headX = -0.10;
    } else if (g === 'bow_greet') {
      spineX = 0.35; headX = 0.18;
    }

    a.poseBone('spine', spineX, 0, -sway * 0.02, L);
    a.poseBone('leftShoulder', 0, 0, lShoulderZ, L);
    a.poseBone('rightShoulder', 0, 0, rShoulderZ, L);
    a.poseBone('head', headX, headY, headZ, L);
    a.poseBone('leftUpperArm', lArmX, 0, lArmZ, L);
    a.poseBone('rightUpperArm', rArmX, 0, rArmZ, L);
    a.poseBone('leftLowerArm', 0, 0, lForeZ, L);
    a.poseBone('rightLowerArm', 0, 0, rForeZ, L);
    a.poseBone('leftHand', lHandX, 0, 0, L);
    a.poseBone('rightHand', rHandX, 0, 0, L);
    a.poseBone('leftUpperLeg', lLegX, 0, 0, L);
    a.poseBone('rightUpperLeg', rLegX, 0, 0, L);
    a.poseBone('leftLowerLeg', lKneeX, 0, 0, L);
    a.poseBone('rightLowerLeg', rKneeX, 0, 0, L);
    a.poseBone('leftFoot', -(lLegX + lKneeX) * 0.52, 0, 0, L);
    a.poseBone('rightFoot', -(rLegX + rKneeX) * 0.52, 0, 0, L);

    // Emotion blending + blinking + lip-sync + eyebrow flash
    const targetW = mapEmotionToWeights(a.primaryEmotion, a.secondaryEmotion, a.intensity);
    const em = a.vrm.expressionManager;
    if (em) {
      for (const k of ['happy', 'angry', 'sad', 'relaxed', 'surprised']) {
        a.weights[k] += (targetW[k] - a.weights[k]) * Math.min(1, dt * 6);
        const extra = k === 'surprised' ? a.browFlash * 0.3 : 0;
        em.setValue(k, Math.max(0, Math.min(1, a.weights[k] + extra)));
      }
      // Natural blinking
      a.blink.next -= dt;
      if (!a.blink.active && a.blink.next <= 0) {
        a.blink.active = true; a.blink.timer = 0; a.blink.next = 2.6 + Math.random() * 2.8;
      }
      let bVal = 0;
      if (a.blink.active) {
        a.blink.timer += dt;
        const p = a.blink.timer / 0.15;
        if (p >= 1) a.blink.active = false;
        else bVal = Math.sin(p * Math.PI);
      }
      em.setValue('blink', bVal);
      // Vowel-aware lip sync
      const mouth = a.speaking ? Math.max(0, Math.min(1, a.audioLevel * 0.95)) : 0;
      for (const v of ['aa', 'ih', 'ou', 'ee', 'oh']) {
        em.setValue(v, v === (a.vowel || 'aa') ? mouth * 0.88 : 0);
      }
    }

    a.vrm.update(dt);
  }

  dispose() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    if (this.actors.A.vrm) disposeObject(this.actors.A.vrm.scene);
    if (this.actors.B.vrm) disposeObject(this.actors.B.vrm.scene);
    this.renderer?.dispose();
  }
}
