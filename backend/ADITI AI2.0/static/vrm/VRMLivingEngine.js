/**
 * ADITI AI 4.3 — Full-Body 3D VRM Living Engine
 * Powered locally by Three.js 0.188 + @pixiv/three-vrm 3.7 (100% offline!)
 *
 * Key upgrades:
 * - Guaranteed Full-Body Auto-Fit Camera computed from exact world Box3 (head-to-toe NEVER clipped!)
 * - Crisp Anime MToon Outlines enabled across all MToon materials (toggleable!)
 * - Safe loading (NO destructive removeUnnecessaryVertices/Joints!) + progress + HTTP fallback
 * - Dedicated VRMEmotionEngine integration (13 emotions + 5D mood vector + touch patience)
 * - True 3D Raycast Body-Part Touch System (head, hair, face, shoulders, hands, chest, belly, legs, feet)
 * - 35+ Human, Anime & Cheshire Gestures + 21-chain SpringBone gusting breeze physics
 */

import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';
import { VRMEmotionEngine } from './EmotionEngine.js';
import { classifyWordForBody, getLabanEmotionParams, startWordSyncDriver } from './SpeechBodySync.js';

const CHESHIRE_BEHAVIOURS = [
  { id: 'cheshire_wink',  dur: 3.4, emotion: 'playful',      lines: ['*wink* Caught you looking, Boss~', 'Hehe, miss me?'] },
  { id: 'cheshire_peek',  dur: 3.8, emotion: 'curious',      lines: ['Whatcha working on over there?', 'Ooh, looks interesting!'] },
  { id: 'giggle',         dur: 3.2, emotion: 'happy',        lines: ['Hehehe~', 'That made me smile!'] },
  { id: 'hair_flip',      dur: 2.8, emotion: 'playful',      lines: ['Ooh, nice breeze today~', 'Gotta keep the twin-tails fabulous!'] },
  { id: 'stretch',        dur: 4.0, emotion: 'relaxed',      lines: ['Mmm~ big stretch!', 'Don’t forget to stretch too, Boss!'] },
  { id: 'shy_blush',      dur: 3.4, emotion: 'shy',          lines: ['Hey, stop staring~', 'E-eh? What is it?'] },
  { id: 'anime_surprise', dur: 2.4, emotion: 'surprised',    lines: ['Whoa! Did you hear that?', 'Ehh?!'] },
  { id: 'look_around',    dur: 4.2, emotion: 'curious',      lines: ['Checking out the desktop~', 'All quiet on this side!'] },
  { id: 'sleepy_nod',     dur: 4.5, emotion: 'sleepy',       lines: ['*yawn*... oh! I’m awake!', 'Just resting my eyes a sec...'] },
  { id: 'spin_twirl',     dur: 2.8, emotion: 'excited',      lines: ['Wheee~!', 'Ta-da!'] },
  { id: 'heart',          dur: 3.6, emotion: 'affectionate', lines: ['Sending you love, Boss~', 'You’re the best!'] },
  { id: 'peace_sign',     dur: 3.0, emotion: 'playful',      lines: ['Peace peace~!', 'Smile for the camera!'] },
  { id: 'cat_paw',        dur: 3.2, emotion: 'playful',      lines: ['Nya~!', 'Meow~ just kidding!'] },
  { id: 'yawn',           dur: 3.8, emotion: 'sleepy',       lines: ['*yawn*~ getting cozy...', 'Maybe time for a quick break?'] }
];

export class VRMLivingEngine {
  constructor(options = {}) {
    this.container = options.container;
    this.modelUrl = options.modelUrl;
    this.fallbackUrl = options.fallbackUrl || 'http://localhost:8000/companion/assets/characters/ADITI-avtar.vrm';
    this.framing = options.framing || 'full';
    this.isCompanion = Boolean(options.isCompanion);
    this.autoCheshire = options.autoCheshire !== false;
    this.windStrength = options.windStrength !== undefined ? Number(options.windStrength) : 1.0;
    this.outlinesEnabled = options.outlinesEnabled !== false;
    this.targetFps = options.targetFps || 60;

    this.onLoaded = options.onLoaded || (() => {});
    this.onProgress = options.onProgress || (() => {});
    this.onError = options.onError || (() => {});
    this.onBehaviour = options.onBehaviour || (() => {});
    this.onBubble = options.onBubble || (() => {});
    this.onMoodChange = options.onMoodChange || (() => {});
    this.onBodyTouch = options.onBodyTouch || (() => {});

    this.emotionEngine = new VRMEmotionEngine((snap) => this.onMoodChange(snap));

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.vrm = null;
    this.pivot = new THREE.Group();
    this.lookTarget = new THREE.Object3D();
    this.modelBounds = { minY: 0, maxY: 1.52, height: 1.52, width: 0.65, centerY: 0.76 };
    this.baseHipsY = 0.88;
    this.mtoonMaterials = [];
    this.springMeta = [];

    this.state = 'idle';
    this.stateTimer = 0;
    this.stateDuration = 0;
    this.facing = 1;
    this.targetYaw = 0;
    this.currentYaw = 0;
    this.time = 0;

    this.mouseNorm = { x: 0, y: 0, lastMove: 0 };
    this.saccade = { x: 0, y: 0, timer: 1.5 };
    this.blink = { active: false, timer: 0, prog: 0, next: 2.6 + Math.random() * 2.5 };

    this.isSpeaking = false;
    this.speechTime = 0;
    this.speechVowel = 'aa';
    this.audioLevel = 0;

    // Co-speech McNeill/BEAT + Laban full-body sync state
    this.wordGesture = 'beat_soft';
    this.wordGestureTimer = 0;
    this.wordEmphasis = 0;
    this.wordPulse = 0;
    this.browFlash = 0;
    this.countSide = 1;
    this.isSeatedPose = false;
    this._stopWordSync = null;

    this.nextCheshireIn = 8 + Math.random() * 9;
    this.recentCheshire = [];
    this.gustBoost = 0;

    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();
    this.tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
    this.tmpQuat = new THREE.Quaternion();
    this.tmpVec = new THREE.Vector3();
    this.tmpBonePos = new THREE.Vector3();

    this.isRunning = false;
    this.rafId = null;
    this.lastTime = 0;
    this.lastRenderTime = 0;

    this._initScene();
    this._bindEvents();
    if (this.modelUrl) this.loadModel(this.modelUrl);
  }

  _initScene() {
    const w = this.container.clientWidth || (this.isCompanion ? 240 : 480);
    const h = this.container.clientHeight || (this.isCompanion ? 320 : 520);

    this.scene = new THREE.Scene();
    this.scene.add(this.pivot);
    this.scene.add(this.lookTarget);

    this.camera = new THREE.PerspectiveCamera(28, w / Math.max(1, h), 0.05, 40);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      precision: 'highp',
      powerPreference: 'default'
    });
    const dpr = window.devicePixelRatio || 1;
    // Small companion window benefits from >=1.5x supersampling so eyes & hair stay razor sharp!
    this._targetPixelRatio = this.isCompanion
      ? Math.max(1.5, Math.min(dpr, 2.0))
      : Math.min(Math.max(dpr, 1.0), 2.0);
    this.renderer.setPixelRatio(this._targetPixelRatio);
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x000000, 0);

    const dom = this.renderer.domElement;
    dom.style.width = '100%';
    dom.style.height = '100%';
    dom.style.display = 'block';
    this.container.appendChild(dom);

    // Bright soft studio + sky hemisphere lighting
    this.scene.add(new THREE.HemisphereLight(0xf6f9ff, 0x8998c9, 1.45));

    const key = new THREE.DirectionalLight(0xfffaf4, 1.7);
    key.position.set(1.8, 2.8, 3.0);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xdcebff, 0.9);
    fill.position.set(-2.2, 1.4, 1.8);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xb3e0ff, 1.0);
    rim.position.set(0.0, 2.2, -2.6);
    this.scene.add(rim);

    if (!this.isCompanion) {
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(0.46, 48),
        new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.13, depthWrite: false })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = 0.002;
      this.scene.add(floor);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.43, 0.455, 64),
        new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.36, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.004;
      this.scene.add(ring);
    }

    this._initProps();
  }

  /**
   * Procedural 3D Furniture & Props:
   * - Coffee Mug (ceramic cup + saucer + coffee + handle + animated rising steam wisps)
   * - Chair (minimalist modern wood/cushion chair seated cleanly under her hips)
   * - Table (sleek side desk table with dark steel legs & warm wood top)
   * Presets: 'none' | 'coffee_mug' | 'chair' | 'table' | 'table_and_chair'
   */
  _initProps() {
    this.props = { preset: 'none', coffeeEnabled: false };
    this.propsGroup = new THREE.Group();
    this.pivot.add(this.propsGroup);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a32, roughness: 0.62, metalness: 0.06 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e2536, roughness: 0.42, metalness: 0.65 });
    const cushionMat = new THREE.MeshStandardMaterial({ color: 0x2c3a59, roughness: 0.78, metalness: 0.04 });
    const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.22, metalness: 0.08 });
    const coffeeMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.18, metalness: 0.05 });

    // 1. Minimalist Chair (centered under seated avatar)
    const chair = new THREE.Group();
    chair.position.set(0, 0, -0.06);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.40), cushionMat);
    seat.position.set(0, 0.46, 0);
    chair.add(seat);
    const seatFrame = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.42), woodMat);
    seatFrame.position.set(0, 0.43, 0);
    chair.add(seatFrame);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.04), cushionMat);
    back.position.set(0, 0.72, -0.19);
    chair.add(back);
    for (const [lx, lz] of [[-0.17, -0.16], [0.17, -0.16], [-0.17, 0.16], [0.17, 0.16]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.43, 10), darkMetal);
      leg.position.set(lx, 0.215, lz);
      chair.add(leg);
    }
    chair.visible = false;
    this.propsGroup.add(chair);
    this.chairMesh = chair;

    // 2. Side Desk Table (placed cleanly in front/right so avatar sits comfortably beside it)
    const table = new THREE.Group();
    table.position.set(0.32, 0, 0.34);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.04, 0.42), woodMat);
    top.position.set(0, 0.66, 0);
    table.add(top);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.67, 0.012, 0.43), new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.28 }));
    trim.position.set(0, 0.642, 0);
    table.add(trim);
    for (const [lx, lz] of [[-0.28, -0.16], [0.28, -0.16], [-0.28, 0.16], [0.28, 0.16]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.014, 0.66, 10), darkMetal);
      leg.position.set(lx, 0.33, lz);
      table.add(leg);
    }
    table.visible = false;
    this.propsGroup.add(table);
    this.tableMesh = table;

    // 3. Coffee Mug + Saucer + Rising Steam Wisps
    const mug = new THREE.Group();
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.068, 0.014, 24), ceramicMat);
    mug.add(saucer);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.10, 24), ceramicMat);
    cup.position.y = 0.056;
    mug.add(cup);
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.008, 20), coffeeMat);
    liquid.position.y = 0.098;
    mug.add(liquid);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 10, 20, Math.PI * 1.15), ceramicMat);
    handle.position.set(0.048, 0.056, 0);
    handle.rotation.z = -Math.PI * 0.55;
    mug.add(handle);
    this.steamWisps = [];
    for (let i = 0; i < 3; i++) {
      const wisp = new THREE.Mesh(
        new THREE.SphereGeometry(0.014 + i * 0.004, 10, 10),
        new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.25, depthWrite: false })
      );
      wisp.position.set((i - 1) * 0.012, 0.13 + i * 0.04, 0);
      mug.add(wisp);
      this.steamWisps.push(wisp);
    }
    mug.position.set(0.24, 0.685, 0.26);
    mug.visible = false;
    this.propsGroup.add(mug);
    this.mugMesh = mug;
  }

  setPropPreset(preset = 'none') {
    const clean = ['none', 'coffee_mug', 'chair', 'table', 'table_and_chair'].includes(preset) ? preset : 'none';
    this.props.preset = clean;
    this._syncPropsVisibility();
    if (clean === 'chair' || clean === 'table_and_chair') {
      this.setState('sitting', 0);
    } else if (clean === 'coffee_mug') {
      this.setState('drinking', 0);
    }
  }

  setCoffeeMug(enabled) {
    this.props.coffeeEnabled = Boolean(enabled);
    this._syncPropsVisibility();
  }

  _syncPropsVisibility() {
    if (!this.chairMesh || !this.tableMesh || !this.mugMesh) return;
    const p = this.props.preset;
    const showChair = p === 'chair' || p === 'table_and_chair';
    const showTable = p === 'table' || p === 'table_and_chair';
    const showMug = this.props.coffeeEnabled || p === 'coffee_mug' || p === 'table_and_chair' || p === 'table' || this.state === 'drinking';
    this.chairMesh.visible = showChair;
    this.tableMesh.visible = showTable;
    this.mugMesh.visible = showMug;
    if (showTable) {
      this.mugMesh.position.set(0.22, 0.688, 0.28);
      this.mugMesh.scale.setScalar(1.0);
    } else {
      // Float beside right hand when no table is visible
      this.mugMesh.position.set(0.18, 0.88, 0.22);
      this.mugMesh.scale.setScalar(0.95);
    }
  }

  /**
   * Mathematically fit camera distance so the FULL body (head to shoes) ALWAYS fits with clean margins!
   */
  _applyCameraFraming() {
    if (!this.camera || !this.container) return;
    const w = Math.max(10, this.container.clientWidth || 320);
    const h = Math.max(10, this.container.clientHeight || 420);
    const aspect = w / h;
    this.camera.aspect = aspect;

    if (this.framing === 'half') {
      const targetH = this.modelBounds.height * 0.56;
      const vFov = THREE.MathUtils.degToRad(26);
      const dist = (targetH / 2) / Math.tan(vFov / 2) * 1.18;
      this.camera.fov = 26;
      const lookY = this.modelBounds.maxY - targetH * 0.44;
      this.camera.position.set(0, lookY + 0.04, dist);
      this.camera.lookAt(0, lookY, 0);
    } else {
      const vFov = THREE.MathUtils.degToRad(28);
      this.camera.fov = 28;
      const fullH = Math.max(0.8, this.modelBounds.height);
      const fullW = Math.max(0.45, this.modelBounds.width);
      // Fit both height (with 24% headroom for waves/jumps!) AND width
      const distH = (fullH / 2) / Math.tan(vFov / 2) * 1.24;
      const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
      const distW = (fullW / 2) / Math.tan(Math.max(0.18, hFov / 2)) * 1.28;
      const dist = Math.max(distH, distW);
      const centerY = this.modelBounds.centerY + fullH * 0.03;
      this.camera.position.set(0, centerY + 0.05, dist);
      this.camera.lookAt(0, centerY, 0);
    }
    this.camera.updateProjectionMatrix();
  }

  setFraming(mode) {
    this.framing = mode === 'half' ? 'half' : 'full';
    this._applyCameraFraming();
  }

  setWindStrength(val) {
    this.windStrength = Math.max(0, Math.min(2.5, Number(val) || 0));
  }

  setOutlinesEnabled(enabled) {
    this.outlinesEnabled = Boolean(enabled);
    const width = this.isCompanion ? 0.0016 : 0.0020;
    for (const mat of this.mtoonMaterials) {
      if ('outlineWidthMode' in mat) {
        mat.outlineWidthMode = this.outlinesEnabled ? 'worldCoordinates' : 'none';
        mat.outlineWidthFactor = this.outlinesEnabled ? width : 0;
        if (mat.outlineColorFactor) mat.outlineColorFactor.set(0x28304d);
        mat.needsUpdate = true;
      }
    }
  }

  setTargetFps(fps) {
    this.targetFps = Math.max(15, Math.min(60, Number(fps) || 60));
  }

  setFacing(dir) {
    this.facing = dir < 0 ? -1 : 1;
  }

  _disposeVRM(oldVrm) {
    if (!oldVrm || !oldVrm.scene) return;
    try {
      oldVrm.scene.traverse((obj) => {
        if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            for (const key of Object.keys(mat)) {
              const val = mat[key];
              if (val && val.isTexture && val.dispose) val.dispose();
            }
            if (mat.dispose) mat.dispose();
          }
        }
      });
    } catch (e) {}
  }

  async loadModel(url, triedFallback = false) {
    const loadToken = (this._loadToken = (this._loadToken || 0) + 1);
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    return new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          // Discard stale load if user switched models quickly!
          if (loadToken !== this._loadToken) {
            resolve(null);
            return;
          }
          const vrm = gltf.userData.vrm;
          if (!vrm) {
            const err = new Error('No VRM data found in GLTF asset.');
            this.onError(err);
            reject(err);
            return;
          }

          // Dispose previous model GPU memory cleanly before swapping
          if (this.vrm) this._disposeVRM(this.vrm);
          this.mtoonMaterials = [];
          const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy ? this.renderer.capabilities.getMaxAnisotropy() : 4;
          vrm.scene.traverse((obj) => {
            obj.frustumCulled = false;
            if (obj.isMesh && obj.material) {
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const mat of mats) {
                if (mat.isMToonMaterial || 'outlineWidthMode' in mat) {
                  this.mtoonMaterials.push(mat);
                }
                // Apply crisp anisotropic + trilinear filtering to all VRM textures
                for (const key of ['map', 'shadeMultiplyTexture', 'emissiveMap', 'normalMap', 'matcapTexture']) {
                  const tex = mat[key];
                  if (tex && tex.isTexture) {
                    tex.anisotropy = maxAniso;
                    tex.minFilter = THREE.LinearMipmapLinearFilter;
                    tex.magFilter = THREE.LinearFilter;
                    tex.needsUpdate = true;
                  }
                }
              }
            }
          });

          if (vrm.meta?.metaVersion === '0') {
            VRMUtils.rotateVRM0(vrm);
          }

          while (this.pivot.children.length) this.pivot.remove(this.pivot.children[0]);
          this.pivot.add(vrm.scene);
          this.vrm = vrm;

          // Normalize scale & ground feet accurately at y = 0
          vrm.scene.updateMatrixWorld(true);
          const rawBox = new THREE.Box3().setFromObject(vrm.scene);
          const rawH = Math.max(0.4, rawBox.max.y - rawBox.min.y);
          const normScale = 1.52 / rawH;
          vrm.scene.scale.setScalar(normScale);
          vrm.scene.updateMatrixWorld(true);

          const fitBox = new THREE.Box3().setFromObject(vrm.scene);
          vrm.scene.position.y -= fitBox.min.y;
          vrm.scene.updateMatrixWorld(true);

          const finalBox = new THREE.Box3().setFromObject(vrm.scene);
          this.modelBounds = {
            minY: finalBox.min.y,
            maxY: finalBox.max.y,
            height: finalBox.max.y - finalBox.min.y,
            width: finalBox.max.x - finalBox.min.x,
            centerY: (finalBox.min.y + finalBox.max.y) * 0.5
          };

          const hipsNode = vrm.humanoid?.getNormalizedBoneNode('hips');
          if (hipsNode) this.baseHipsY = hipsNode.position.y;

          // Enable crisp anime outlines on MToon materials
          this.setOutlinesEnabled(this.outlinesEnabled);

          // Capture SpringBone chains for natural wind physics
          this.springMeta = [];
          if (vrm.springBoneManager?.joints) {
            for (const joint of vrm.springBoneManager.joints) {
              const name = (joint.bone?.name || '').toLowerCase();
              const isHair = /hair|bang|tail|strand|ahoge|ribbon|braid/.test(name);
              const isSkirt = /skirt|dress|hem|cloth|coat/.test(name);
              const isSleeve = /sleeve|cuff|frill/.test(name);
              const baseDir = joint.settings.gravityDir ? joint.settings.gravityDir.clone() : new THREE.Vector3(0, -1, 0);
              const basePow = Number(joint.settings.gravityPower) || 0.25;
              this.springMeta.push({
                joint,
                baseDir,
                basePow,
                kind: isHair ? 'hair' : (isSkirt ? 'skirt' : (isSleeve ? 'sleeve' : 'other')),
                phase: Math.random() * Math.PI * 2
              });
            }
          }

          if (vrm.lookAt) vrm.lookAt.target = this.lookTarget;

          // Auto-fit camera cleanly to exact full-body bounds
          this._applyCameraFraming();

          this.emotionEngine.setEmotion('happy', 0.8, 4);
          this.setState('wave', 2.8);
          this.start();
          this.onProgress(100);
          this.onLoaded(vrm);
          resolve(vrm);
        },
        (evt) => {
          if (evt && evt.total > 0) {
            this.onProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
          }
        },
        (err) => {
          if (!triedFallback && this.fallbackUrl && this.fallbackUrl !== url) {
            console.warn('[VRMLivingEngine] Primary URL failed, trying fallback:', this.fallbackUrl);
            resolve(this.loadModel(this.fallbackUrl, true));
            return;
          }
          console.error('[VRMLivingEngine] Failed to load VRM:', err);
          this.onError(err);
          reject(err);
        }
      );
    });
  }

  /**
   * True 3D Raycast Body-Part Touch Detection!
   * Maps clicked 3D surface point to the nearest humanoid zone (head, hair, face, shoulders, hands, chest, belly, legs, feet).
   */
  handleTouch(clientX, clientY) {
    if (!this.vrm || !this.camera || !this.renderer) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    this.pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    const hits = this.raycaster.intersectObject(this.vrm.scene, true);
    if (!hits.length) return null;

    const hitPt = hits[0].point;
    const relY = (hitPt.y - this.modelBounds.minY) / Math.max(0.1, this.modelBounds.height);

    // Check proximity to specific VRM humanoid bones
    const checkBones = [
      ['leftHand', 'leftHand'],
      ['rightHand', 'rightHand'],
      ['leftLowerArm', 'leftHand'],
      ['rightLowerArm', 'rightHand'],
      ['leftShoulder', 'leftShoulder'],
      ['rightShoulder', 'rightShoulder']
    ];
    for (const [boneName, zone] of checkBones) {
      const node = this.vrm.humanoid?.getNormalizedBoneNode(boneName);
      if (node) {
        node.getWorldPosition(this.tmpBonePos);
        if (hitPt.distanceTo(this.tmpBonePos) < 0.14) {
          return this._reactToZone(zone);
        }
      }
    }

    let zone = 'chest';
    if (relY >= 0.89) zone = 'head';
    else if (relY >= 0.78) {
      const headNode = this.vrm.humanoid?.getNormalizedBoneNode('head');
      if (headNode) {
        headNode.getWorldPosition(this.tmpBonePos);
        zone = hitPt.z > this.tmpBonePos.z + 0.03 ? 'face' : 'hair';
      } else zone = 'face';
    } else if (relY >= 0.62) zone = 'chest';
    else if (relY >= 0.46) zone = 'belly';
    else if (relY >= 0.12) zone = 'legs';
    else zone = 'feet';

    return this._reactToZone(zone);
  }

  _reactToZone(zone) {
    const res = this.emotionEngine.handleBodyTouch(zone);
    this.setState(res.gesture, 3.6);
    if (zone === 'hair') this.gustBoost = 1.6;
    if (res.line) this.onBubble(res.line, 3400);
    this.onBodyTouch(res);
    return res;
  }

  _bindEvents() {
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('mousemove', (e) => {
      const rect = this.container.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.32;
      this.mouseNorm.x = Math.max(-1, Math.min(1, (e.clientX - cx) / Math.max(200, window.innerWidth * 0.4)));
      this.mouseNorm.y = Math.max(-1, Math.min(1, (e.clientY - cy) / Math.max(200, window.innerHeight * 0.4)));
      this.mouseNorm.lastMove = Date.now();
    });
  }

  resize() {
    if (!this.renderer || !this.camera || !this.container) return;
    const w = this.container.clientWidth || 320;
    const h = this.container.clientHeight || 400;
    if (w < 10 || h < 10) return;
    const dpr = window.devicePixelRatio || 1;
    const nextPr = this.isCompanion
      ? Math.max(1.5, Math.min(dpr, 2.0))
      : Math.min(Math.max(dpr, 1.0), 2.0);
    if (nextPr !== this._targetPixelRatio) {
      this._targetPixelRatio = nextPr;
      this.renderer.setPixelRatio(nextPr);
    }
    this.renderer.setSize(w, h);
    this._applyCameraFraming();
  }

  start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    this.lastRenderTime = performance.now();

    const loop = (now) => {
      if (!this.isRunning) return;
      this.rafId = requestAnimationFrame(loop);
      if (this.paused || (!this.isCompanion && document.hidden)) return;

      // Adaptive low-power FPS: full targetFps when active, 15 FPS when calm idle!
      const isCalmIdle = this.state === 'idle' && !this.isSpeaking && (Date.now() - this.mouseNorm.lastMove > 2500);
      const effectiveFps = isCalmIdle ? Math.min(15, this.targetFps) : this.targetFps;
      const interval = 1000 / Math.max(10, effectiveFps);
      if (now - this.lastRenderTime < interval) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.lastRenderTime = now - ((now - this.lastRenderTime) % interval);

      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  setPaused(p) {
    this.paused = Boolean(p);
  }

  stop() {
    this.isRunning = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setEmotion(emotion, intensity = 0.85, holdSec = 9) {
    this.emotionEngine.setEmotion(emotion, intensity, holdSec);
    this.onBehaviour(this.state, this.emotionEngine.emotion);
  }

  getMoodSnapshot() {
    return this.emotionEngine.getSnapshot();
  }

  setState(state, durationSec = 0) {
    const s = (state || 'idle').toLowerCase();
    this.state = s;
    this.stateTimer = 0;
    this.stateDuration = durationSec;
    if (['hair_flip', 'spin_twirl', 'excited_hop'].includes(s)) this.gustBoost = 1.65;
    this.onBehaviour(s, this.emotionEngine.emotion);
  }

  triggerCheshire(specificId = null) {
    const pool = CHESHIRE_BEHAVIOURS.filter((b) => !this.recentCheshire.includes(b.id));
    const list = pool.length ? pool : CHESHIRE_BEHAVIOURS;
    const picked = specificId
      ? CHESHIRE_BEHAVIOURS.find((b) => b.id === specificId) || list[0]
      : list[Math.floor(Math.random() * list.length)];

    this.recentCheshire.push(picked.id);
    if (this.recentCheshire.length > 4) this.recentCheshire.shift();

    this.emotionEngine.setEmotion(picked.emotion, 0.9, picked.dur + 2);
    this.setState(picked.id, picked.dur);
    if (picked.lines?.length) {
      this.onBubble(picked.lines[Math.floor(Math.random() * picked.lines.length)], 3400);
    }
    return picked;
  }

  setSpeaking(speaking, vowel = 'aa') {
    this.isSpeaking = Boolean(speaking);
    if (vowel) this.speechVowel = vowel;
    if (this.isSpeaking) {
      if (!this.isSeatedPose && ['idle', 'listening', 'thinking'].includes(this.state)) this.setState('speaking', 0);
    } else {
      this.stopSpeechWordSync();
      this.wordGesture = 'beat_soft';
      this.wordGestureTimer = 0;
      this.wordEmphasis = 0;
      if (this.state === 'speaking') this.setState(this.isSeatedPose ? 'sitting' : 'idle', 0);
    }
  }

  onSpokenWord(rawWord, preCue = null) {
    const cue = preCue || classifyWordForBody(rawWord);
    this.speechVowel = cue.vowel || 'aa';
    this.wordGesture = cue.gesture || 'beat_soft';
    this.wordEmphasis = Math.max(this.wordEmphasis, cue.emphasis || 0.45);
    this.wordPulse = 1.0;
    this.wordGestureTimer = cue.gesture === 'pause_breathe' ? 0.36 : 0.72;
    if (cue.gesture === 'count_enum') this.countSide *= -1;
    if (cue.hasQuestion || cue.hasExclaim || cue.gesture === 'beat_emphasis' || cue.gesture === 'excited_burst') {
      this.browFlash = Math.max(this.browFlash, cue.hasQuestion ? 0.75 : 0.52);
    }
    // Natural blink opportunity on sentence pauses!
    if (cue.hasPause && !this.blink.active && Math.random() < 0.38) {
      this.blink.active = true; this.blink.timer = 0; this.blink.prog = 0;
    }
  }

  startSpeechWordSync(fullText, audioEl = null, durationMs = null) {
    this.stopSpeechWordSync();
    if (!fullText) return;
    this._stopWordSync = startWordSyncDriver(
      fullText,
      (word, cue) => this.onSpokenWord(word, cue),
      { audioEl, durationMs }
    );
  }

  stopSpeechWordSync() {
    if (this._stopWordSync) {
      try { this._stopWordSync(); } catch (_e) {}
      this._stopWordSync = null;
    }
  }

  setAudioLevel(level) {
    this.audioLevel = Math.max(0, Math.min(1, Number(level) || 0));
  }

  estimatePhoneme(word) {
    if (!word) return;
    this.onSpokenWord(word);
  }

  _poseBone(boneName, rx, ry, rz, lerpAmt) {
    const bone = this.vrm?.humanoid?.getNormalizedBoneNode(boneName);
    if (!bone) return;
    this.tmpEuler.set(rx, ry, rz, 'XYZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    bone.quaternion.slerp(this.tmpQuat, Math.min(1, lerpAmt));
  }

  _updateWindPhysics(dt) {
    if (!this.springMeta.length) return;
    this.gustBoost = Math.max(0, this.gustBoost - dt * 0.85);
    const t = this.time;
    const w = this.windStrength + this.gustBoost;
    const gust = 0.5 + 0.5 * Math.sin(t * 0.55) * Math.cos(t * 0.27);
    const windX = (0.3 + gust * 0.65 + Math.sin(t * 2.3) * 0.14) * w;
    const windZ = (0.14 + Math.sin(t * 0.85 + 1.1) * 0.28 + Math.cos(t * 1.9) * 0.1) * w;
    const flutter = Math.sin(t * 3.4) * 0.13 * w;
    const boost = this.state === 'run' ? 1.85 : (this.state === 'dance' ? 1.55 : (this.state === 'walk' ? 1.2 : 1.0));

    for (const { joint, baseDir, basePow, kind, phase } of this.springMeta) {
      const mult = kind === 'hair' ? 1.0 : (kind === 'skirt' ? 0.68 : (kind === 'sleeve' ? 0.45 : 0.18));
      const localSway = Math.sin(t * 2.1 + phase) * 0.18 * mult * w;
      this.tmpVec.set(
        baseDir.x + (windX * mult + localSway) * boost,
        baseDir.y + Math.abs(windX) * 0.1 * mult,
        baseDir.z + (windZ * mult + flutter * mult) * boost
      ).normalize();
      if (joint.settings.gravityDir) joint.settings.gravityDir.copy(this.tmpVec);
      joint.settings.gravityPower = Math.min(1.4, basePow + (0.16 + gust * 0.24) * mult * w * boost);
    }
  }

  _updateExpressions(dt) {
    const em = this.vrm?.expressionManager;
    if (!em) return;

    this.emotionEngine.update(dt);
    this.emotionEngine.applyToVRM(em);

    // Subtle eyebrow flash / micro-expression synchronized with stressed words & questions
    if (this.browFlash > 0.01) {
      this.browFlash = Math.max(0, this.browFlash - dt * 2.8);
      const baseSurp = em.getValue('surprised') || 0;
      em.setValue('surprised', Math.min(1, baseSurp + this.browFlash * 0.34));
    }

    // Laban-modulated blink cadence (slower on lazy/sleepy, faster on anxious/nervous!)
    const lma = getLabanEmotionParams(this.emotionEngine?.emotion || 'neutral');
    let blinkL = 0, blinkR = 0;
    if (['sleep', 'sleeping', 'headpat_bliss'].includes(this.state)) {
      blinkL = 1; blinkR = 1;
    } else if (this.state === 'cheshire_wink' || this.state === 'peace_sign') {
      blinkR = Math.sin(Math.min(1, this.stateTimer / Math.max(0.5, this.stateDuration)) * Math.PI) > 0.2 ? 1 : 0;
    } else if (['sleepy_nod', 'yawn'].includes(this.state) || lma.family === 'lazy') {
      blinkL = 0.26 + Math.max(0, Math.sin(this.time * 1.4)) * 0.62;
      blinkR = blinkL;
    } else {
      const nextMin = lma.family === 'guarded' ? 1.5 : (lma.family === 'sad' ? 3.2 : 2.3);
      this.blink.timer += dt;
      if (!this.blink.active && this.blink.timer >= this.blink.next) {
        this.blink.active = true; this.blink.timer = 0; this.blink.prog = 0;
        this.blink.next = Math.random() < 0.22 ? 0.30 : nextMin + Math.random() * 3.0;
      }
      if (this.blink.active) {
        const bDur = lma.family === 'sad' ? 0.20 : 0.14;
        this.blink.prog += dt / bDur;
        if (this.blink.prog >= 1) this.blink.active = false;
        else { blinkL = Math.sin(this.blink.prog * Math.PI); blinkR = blinkL; }
      }
    }
    em.setValue('blink', 0);
    em.setValue('blinkLeft', blinkL);
    em.setValue('blinkRight', blinkR);

    // Lip-sync + Yawn + Giggle
    const vowels = ['aa', 'ih', 'ou', 'ee', 'oh'];
    if (this.isSpeaking) {
      this.speechTime += dt;
      const cad = Math.pow(Math.max(0, Math.sin(this.speechTime * 13.5) * 0.65 + Math.sin(this.speechTime * 6.8) * 0.35), 1.1);
      const open = Math.min(1, Math.max(this.audioLevel * 1.2, cad * 0.85));
      for (const v of vowels) {
        const cur = em.getValue(v) || 0;
        em.setValue(v, cur + ((v === this.speechVowel ? open : 0) - cur) * Math.min(1, dt * 18));
      }
    } else if (this.state === 'yawn') {
      em.setValue('oh', Math.sin(Math.min(1, this.stateTimer / Math.max(0.8, this.stateDuration)) * Math.PI) * 0.9);
      for (const v of ['aa', 'ih', 'ou', 'ee']) em.setValue(v, 0);
    } else if (this.state === 'giggle' || this.state === 'tickle_giggle') {
      em.setValue('aa', Math.abs(Math.sin(this.time * 14)) * 0.38);
      for (const v of ['ih', 'ou', 'ee', 'oh']) em.setValue(v, 0);
    } else {
      for (const v of vowels) em.setValue(v, (em.getValue(v) || 0) * Math.max(0, 1 - dt * 16));
    }
  }

  _updateLookAt(dt) {
    this.saccade.timer -= dt;
    if (this.saccade.timer <= 0) {
      this.saccade.timer = 1.4 + Math.random() * 2.4;
      this.saccade.x = (Math.random() - 0.5) * 0.45;
      this.saccade.y = (Math.random() - 0.5) * 0.25;
    }
    const recentMouse = Date.now() - this.mouseNorm.lastMove < 3000;
    let tx = recentMouse ? this.mouseNorm.x * 1.1 : this.saccade.x;
    let ty = recentMouse ? 1.28 - this.mouseNorm.y * 0.5 : 1.28 + this.saccade.y * 0.5;
    if (['shy_blush', 'cheek_poke_shy'].includes(this.state)) { tx = 0.9; ty = 1.05; }
    if (this.state === 'thinking') { tx = -0.6; ty = 1.58; }

    this.lookTarget.position.x += (tx - this.lookTarget.position.x) * Math.min(1, dt * 5);
    this.lookTarget.position.y += (ty - this.lookTarget.position.y) * Math.min(1, dt * 5);
    this.lookTarget.position.z = 2.0;
  }

  _updateHumanPose(dt) {
    const t = this.time;
    const emoName = this.emotionEngine?.emotion || 'happy';
    const lma = getLabanEmotionParams(emoName);
    const L = dt * (5.8 + lma.speed * 2.4);
    const s = this.state;

    // Decay word-level emphasis & gesture timer smoothly
    if (this.wordGestureTimer > 0) this.wordGestureTimer = Math.max(0, this.wordGestureTimer - dt);
    this.wordEmphasis = Math.max(0, this.wordEmphasis - dt * 1.9);
    this.wordPulse = Math.max(0, this.wordPulse - dt * 3.4);

    // Track explicit seated / standing state
    if (['sit', 'sitting', 'reading', 'watching', 'drinking', 'sleep', 'sleeping'].includes(s)) this.isSeatedPose = true;
    else if (['stand', 'standing', 'walk', 'walking', 'run', 'running', 'jump', 'dance', 'dancing', 'spin_twirl'].includes(s)) this.isSeatedPose = false;

    const breathRate = lma.family === 'joy_high' || lma.family === 'guarded' ? 2.35 : (lma.family === 'lazy' || lma.family === 'sad' ? 1.32 : 1.78);
    const breath = Math.sin(t * breathRate);
    const weightShift = Math.sin(t * 0.58 * Math.max(0.5, lma.speed * 0.75)) * lma.sway;

    // Root & grounded leg kinematics (weight shift -> hip sway -> knee flex -> ankle compensation!)
    let hipsX = weightShift * 0.022, hipsY = lma.hipDrop, hipsRotZ = weightShift * 0.026, hipsRotY = 0;
    let spineX = lma.spineX + breath * 0.018, spineZ = -weightShift * 0.022, spineY = 0;
    let chestX = breath * 0.024;
    let lShoulderZ = -lma.shoulderY * 0.85, rShoulderZ = lma.shoulderY * 0.85;
    let headX = lma.headX + breath * -0.014, headY = Math.sin(t * 0.52) * 0.055, headZ = lma.headZ + Math.sin(t * 0.42) * 0.038;

    const armSpread = lma.expansion;
    let lArmZ = -1.24 + Math.sin(t * 1.4) * 0.035 + (armSpread - 1.0) * 0.14;
    let lArmX = 0.04, lForeX = 0, lForeY = 0, lForeZ = -0.14;
    let rArmZ = 1.24 - Math.sin(t * 1.4 + 0.5) * 0.035 - (armSpread - 1.0) * 0.14;
    let rArmX = 0.04, rForeX = 0, rForeY = 0, rForeZ = 0.14;
    let lHandX = 0, lHandY = 0, lHandZ = 0, rHandX = 0, rHandY = 0, rHandZ = 0;
    let lLegX = -lma.kneeFlex * 0.42, rLegX = -lma.kneeFlex * 0.42;
    let lLegZ = lma.legStance * 0.45, rLegZ = -lma.legStance * 0.45;
    let lKneeX = lma.kneeFlex + Math.max(0, weightShift) * 0.06;
    let rKneeX = lma.kneeFlex + Math.max(0, -weightShift) * 0.06;
    let handMode = lma.handMode;

    if (Date.now() - this.mouseNorm.lastMove < 3500 && !['sleep', 'sleeping', 'spin_twirl', 'bow_greet'].includes(s)) {
      headY += this.mouseNorm.x * 0.22;
      headX += this.mouseNorm.y * 0.12;
    }

    // Apply seated base whenever seated (keeps her seated while talking & gesturing!)
    if (this.isSeatedPose && !['walk', 'walking', 'run', 'running', 'dance', 'dancing', 'spin_twirl'].includes(s)) {
      hipsY = -0.32;
      lLegX = -1.25; rLegX = -1.25;
      lLegZ = 0.06; rLegZ = -0.06;
      lKneeX = 1.25 + Math.sin(t * 2.0) * 0.06;
      rKneeX = 1.25 - Math.sin(t * 2.0) * 0.06;
    }

    // Helper: Layer McNeill / BEAT word-by-word co-speech gestures on top of any posture!
    const applyCoSpeech = (amp) => {
      const wg = this.wordGestureTimer > 0 ? this.wordGesture : 'beat_soft';
      const pulse = this.wordPulse;
      const emph = Math.max(0.28, this.wordEmphasis * 0.9 + 0.25);

      if (wg === 'point_self') {
        rArmZ = 0.72; rArmX = -0.52; rForeZ = 1.18; rHandX = 0.18;
        lArmZ = -1.04; lForeZ = -0.45;
        spineX += 0.04; headX += 0.05;
        handMode = 'soft';
      } else if (wg === 'point_you') {
        rArmZ = 0.42; rArmX = -0.58; rForeZ = 0.22; rHandX = -0.22;
        lArmZ = -0.96; lForeZ = -0.42;
        spineX += 0.05; headX += 0.04;
        handMode = 'point';
      } else if (wg === 'point_there') {
        rArmZ = 0.16; rArmX = -0.42; rForeZ = 0.08; rHandY = 0.28;
        headY -= 0.14; spineY -= 0.06;
        handMode = 'point';
      } else if (wg === 'shrug_question') {
        lShoulderZ = -0.18; rShoulderZ = 0.18;
        lArmZ = -0.78; lArmX = -0.22; lForeZ = -0.82; lHandX = -0.35; lHandZ = 0.25;
        rArmZ = 0.78; rArmX = -0.22; rForeZ = 0.82; rHandX = -0.35; rHandZ = -0.25;
        headZ = 0.16; headX = -0.05;
        handMode = 'open';
      } else if (wg === 'head_nod_yes') {
        headX += 0.16 * Math.sin(t * 9.5) + 0.06;
        rArmZ = 0.82; rArmX = -0.28; rForeZ = 0.62 - pulse * 0.18;
        lArmZ = -0.92; lForeZ = -0.52;
        handMode = 'open';
      } else if (wg === 'head_shake_no') {
        headY += Math.sin(t * 11.0) * 0.26;
        rArmZ = 0.48; rArmX = -0.42; rForeZ = 0.72; rHandX = -0.32; rHandZ = Math.sin(t * 10) * 0.16;
        lArmZ = -0.98; lForeZ = -0.42;
        handMode = 'open';
      } else if (wg === 'count_enum') {
        const sgn = this.countSide;
        if (sgn > 0) { rArmZ = 0.62; rArmX = -0.38; rForeZ = 0.88 - pulse * 0.22; rHandX = -0.22; lArmZ = -1.0; lForeZ = -0.48; }
        else { lArmZ = -0.62; lArmX = -0.38; lForeZ = -0.88 + pulse * 0.22; lHandX = -0.22; rArmZ = 1.0; rForeZ = 0.48; }
        headZ = sgn * 0.08;
        handMode = 'point';
      } else if (wg === 'hand_on_heart') {
        rArmZ = 0.82; rArmX = -0.62; rForeZ = 1.24; rHandX = 0.22;
        lArmZ = -1.06; lForeZ = -0.42;
        spineX += 0.05; headZ = 0.09; headX += 0.04;
        handMode = 'soft';
      } else if (wg === 'think_chin') {
        rArmZ = 0.56; rArmX = -0.56; rForeZ = 1.32; rHandX = 0.15;
        lArmZ = -0.96; lForeZ = -0.78;
        headZ = -0.10; headX = -0.05;
        handMode = 'soft';
      } else if (wg === 'laugh_bright') {
        hipsY += Math.abs(Math.sin(t * 10)) * 0.025;
        lShoulderZ = -0.08 + Math.sin(t * 12) * 0.04;
        rShoulderZ = 0.08 - Math.sin(t * 12) * 0.04;
        rArmZ = 0.52; rArmX = -0.56; rForeZ = 1.2;
        lArmZ = -0.92; lForeZ = -0.55;
        headX += 0.08 + Math.sin(t * 11) * 0.05;
        handMode = 'open';
      } else if (wg === 'excited_burst') {
        hipsY += Math.abs(Math.sin(t * 5.2)) * 0.03 * amp;
        lArmZ = -0.58 + pulse * 0.22; lArmX = -0.35; lForeZ = -0.72;
        rArmZ = 0.58 - pulse * 0.22; rArmX = -0.35; rForeZ = 0.72;
        lShoulderZ = -0.09; rShoulderZ = 0.09;
        handMode = 'open';
      } else if (wg === 'wave_greet') {
        rArmZ = -0.32; rArmX = -0.16; rForeZ = -0.84 + Math.sin(t * 8.5) * 0.26;
        headZ = 0.09;
        handMode = 'open';
      } else if (wg === 'lazy_sigh') {
        spineX += 0.12; lShoulderZ = 0.10; rShoulderZ = -0.10;
        lArmZ = -1.16; rArmZ = 1.16; lForeZ = -0.18; rForeZ = 0.18;
        headX += 0.10;
        handMode = 'limp';
      } else if (wg === 'beat_emphasis') {
        const beat = Math.sin(pulse * Math.PI) * 0.28 * emph;
        lArmZ = -0.84 + beat * 0.55; lArmX = -0.28 - beat * 0.25; lForeZ = -0.64 - beat * 0.35; lHandX = -beat * 0.55;
        rArmZ = 0.84 - beat * 0.55; rArmX = -0.28 - beat * 0.25; rForeZ = 0.64 + beat * 0.35; rHandX = -beat * 0.55;
        headX += beat * 0.24;
        spineX += beat * 0.10;
        if (lma.family === 'anger') handMode = 'fist';
        else handMode = 'open';
      } else if (wg === 'pause_breathe') {
        lArmZ = -1.06; rArmZ = 1.06; lForeZ = -0.34; rForeZ = 0.34;
        spineX += breath * 0.025;
      } else {
        // Organic rhythmic baseline co-speech flow (never robotic loops!)
        lArmZ = (-0.90 + Math.sin(t * 3.1) * 0.16 * amp) * (0.85 + 0.15 * armSpread);
        lArmX = -0.22 - pulse * 0.09;
        lForeZ = -0.58 + Math.cos(t * 3.7) * 0.20 * amp;
        lHandX = -Math.sin(t * 4.2) * 0.14 * amp;
        rArmZ = (0.90 - Math.cos(t * 2.9) * 0.16 * amp) * (0.85 + 0.15 * armSpread);
        rArmX = -0.22 - pulse * 0.09;
        rForeZ = 0.58 + Math.sin(t * 3.4) * 0.20 * amp;
        rHandX = Math.cos(t * 4.0) * 0.14 * amp;
        spineX += Math.sin(t * 2.1) * 0.028 * amp;
        headX += Math.sin(t * 3.6) * 0.042 * amp;
        headZ += Math.sin(t * 2.1) * 0.055;
      }
    };

    switch (s) {
      case 'wave':
        rArmZ = -0.35; rArmX = -0.15; rForeZ = -0.85 + Math.sin(t * 8.5) * 0.28; rHandZ = Math.sin(t * 8.5) * 0.18; headZ = 0.08; handMode = 'open'; break;
      case 'headpat_bliss':
        headZ = Math.sin(t * 3.0) * 0.12; headX = 0.06; spineZ = Math.sin(t * 3.0) * 0.04;
        lShoulderZ = -0.05; rShoulderZ = 0.05;
        lArmZ = -1.05; lForeZ = -0.5; rArmZ = 1.05; rForeZ = 0.5; handMode = 'soft'; break;
      case 'cheek_poke_shy':
        headZ = -0.15; headY = 0.24; rArmZ = 0.48; rArmX = -0.55; rForeZ = 1.3; handMode = 'soft'; break;
      case 'tickle_giggle':
        hipsY += Math.abs(Math.sin(t * 12)) * 0.03; spineZ = Math.sin(t * 11) * 0.09;
        lShoulderZ = -0.14; rShoulderZ = 0.14;
        lArmZ = -1.02; lForeZ = -1.0; rArmZ = 1.02; rForeZ = 1.0; headZ = Math.sin(t * 9) * 0.1; handMode = 'open'; break;
      case 'heart':
        lArmZ = 0.32; lArmX = -0.2; lForeZ = -1.1; rArmZ = -0.32; rArmX = -0.2; rForeZ = 1.1; headZ = 0.05; handMode = 'soft'; break;
      case 'peace_sign':
        rArmZ = -0.28; rArmX = -0.35; rForeZ = -1.12; headZ = -0.12; lArmZ = -1.05; lForeZ = -0.35; handMode = 'peace'; break;
      case 'clapping':
        lArmZ = -0.78; lArmX = -0.72; lForeZ = -0.55 + Math.sin(t * 14) * 0.22;
        rArmZ = 0.78; rArmX = -0.72; rForeZ = 0.55 - Math.sin(t * 14) * 0.22;
        hipsY += Math.abs(Math.sin(t * 7)) * 0.025; handMode = 'open'; break;
      case 'cat_paw':
        lArmZ = -0.72; lArmX = -0.58; lForeZ = -0.85 + Math.sin(t * 9) * 0.22;
        rArmZ = 0.72; rArmX = -0.58; rForeZ = 0.85 - Math.sin(t * 9) * 0.22;
        headZ = Math.sin(t * 4.5) * 0.14; handMode = 'fist'; break;
      case 'shrug':
        lShoulderZ = -0.22; rShoulderZ = 0.22;
        lArmZ = -0.72; lArmX = -0.2; lForeZ = -0.86; lHandX = -0.38;
        rArmZ = 0.72; rArmX = -0.2; rForeZ = 0.86; rHandX = -0.38;
        headZ = 0.15; handMode = 'open'; break;
      case 'head_shake':
        headY = Math.sin(t * 10) * 0.32; lArmZ = -1.0; rArmZ = 1.0; break;
      case 'nod_yes':
        headX = 0.12 + Math.sin(t * 8) * 0.18; break;
      case 'arms_crossed':
        lArmZ = -0.95; lArmX = -0.6; lForeZ = -1.15;
        rArmZ = 0.95; rArmX = -0.6; rForeZ = 1.15;
        headZ = -0.08; headY = 0.15; handMode = 'fist'; break;
      case 'bow_greet':
        spineX = 0.42; headX = 0.2; lArmZ = -1.18; rArmZ = 1.18; break;
      case 'yawn':
        spineX = -0.08; headX = -0.14; lShoulderZ = -0.08; rShoulderZ = 0.08;
        rArmZ = 0.42; rArmX = -0.55; rForeZ = 1.25; lArmZ = 0.2; lForeZ = 0.1; handMode = 'open'; break;
      case 'excited_hop':
        hipsY += Math.abs(Math.sin(t * 9)) * 0.11;
        lKneeX = Math.max(0, Math.sin(t * 9)) * 0.22; rKneeX = lKneeX;
        lArmZ = 0.3 + Math.sin(t * 9) * 0.18; rArmZ = -0.3 - Math.sin(t * 9) * 0.18; handMode = 'open'; break;
      case 'cheshire_wink':
        headZ = 0.16; headY = -0.12; lArmZ = -0.95; lForeZ = -0.5; rArmZ = 1.08; rForeZ = 0.72; spineZ = 0.05; break;
      case 'cheshire_peek':
        spineX = 0.16; headX = -0.1; headZ = -0.14; hipsY -= 0.02; lArmZ = -1.0; lForeZ = -0.9; rArmZ = 1.0; rForeZ = 0.9; break;
      case 'giggle':
        hipsY += Math.abs(Math.sin(t * 10)) * 0.022; headX = 0.08 + Math.sin(t * 12) * 0.04;
        lShoulderZ = -0.06; rShoulderZ = 0.06;
        rArmZ = 0.45; rArmX = -0.65; rForeZ = 1.25; lArmZ = -1.1; lForeZ = -0.3; break;
      case 'stretch':
        lArmZ = 0.45 + Math.sin(t * 2) * 0.06; lArmX = -0.25; lForeZ = 0.2;
        rArmZ = -0.45 - Math.sin(t * 2) * 0.06; rArmX = -0.25; rForeZ = -0.2;
        lShoulderZ = -0.14; rShoulderZ = 0.14;
        spineX = -0.1; chestX = -0.08; headX = -0.12; handMode = 'open'; break;
      case 'hair_flip':
        headY = Math.sin(t * 6.5) * 0.36; headZ = Math.cos(t * 6.5) * 0.16; rArmZ = -0.15; rForeZ = -1.0; break;
      case 'shy_blush':
        headY = -0.24; headX = 0.14; headZ = 0.12; spineZ = -0.04;
        lShoulderZ = -0.08; rShoulderZ = 0.08;
        lArmZ = -1.05; lForeZ = -0.65; rArmZ = 1.05; rForeZ = 0.65; handMode = 'soft'; break;
      case 'anime_surprise':
        hipsY += Math.max(0, Math.sin(Math.min(1, this.stateTimer * 2.5) * Math.PI)) * 0.08;
        lShoulderZ = -0.12; rShoulderZ = 0.12;
        lArmZ = -0.65; lForeZ = -0.6; rArmZ = 0.65; rForeZ = 0.6; headX = -0.08; handMode = 'open'; break;
      case 'look_around':
        headY = Math.sin(t * 1.9) * 0.42; spineY = Math.sin(t * 1.9) * 0.12; break;
      case 'sleepy_nod':
        headX = 0.22 + Math.sin(t * 1.8) * 0.12; spineX = 0.08; lShoulderZ = 0.08; rShoulderZ = -0.08; break;
      case 'spin_twirl':
        this.targetYaw = Math.min(Math.PI * 2, this.stateTimer * 3.8);
        lArmZ = -0.35; rArmZ = 0.35; hipsY += Math.abs(Math.sin(t * 6)) * 0.035; break;
      case 'listening':
        spineX = 0.06; headZ = 0.11; headX = Math.max(0, Math.sin(t * 1.7)) * 0.06;
        lArmZ = -0.92; lArmX = -0.18; lForeZ = -0.45; rArmZ = 0.92; rArmX = -0.18; rForeZ = 0.45; break;
      case 'thinking':
        headZ = -0.12; headX = -0.06; rArmZ = 0.52; rArmX = -0.55; rForeZ = 1.35; lArmZ = -0.95; lForeZ = -0.8; break;
      case 'sad_comfort':
        spineX = 0.16; headX = 0.16; lShoulderZ = 0.10; rShoulderZ = -0.10;
        lArmZ = -1.16; rArmZ = 1.16; lForeZ = -0.32; rForeZ = 0.32; handMode = 'soft'; break;
      case 'lean_in_worry':
        spineX = 0.11; headZ = 0.09; headX = 0.05;
        lArmZ = -0.95; lForeZ = -0.5; rArmZ = 0.95; rForeZ = 0.5; break;
      case 'step_back_block':
        lArmZ = -0.6; lArmX = -0.55; lForeZ = -0.9; rArmZ = 0.6; rArmX = -0.55; rForeZ = 0.9;
        spineX = -0.08; headX = -0.04; handMode = 'open'; break;
      case 'speaking': {
        const amp = Math.max(0.25, Math.min(1.35, this.audioLevel * 1.45 + 0.38));
        applyCoSpeech(amp);
        break;
      }
      case 'present':
        rArmZ = 0.55; rArmX = -0.32; rForeZ = 0.22; rHandX = -0.22; headZ = -0.05; handMode = 'open'; break;
      case 'pointing':
        rArmZ = 0.08; rArmX = -0.35; rForeZ = 0.05; handMode = 'point'; break;
      case 'typing':
        lArmZ = -0.82; lArmX = -0.55; lForeZ = -0.85 + Math.sin(t * 14) * 0.08;
        rArmZ = 0.82; rArmX = -0.55; rForeZ = 0.85 + Math.cos(t * 14) * 0.08; break;
      case 'scanning':
        rArmZ = -0.25; rArmX = -0.3; rForeZ = -1.18; headZ = 0.06; break;
      case 'salute':
        rArmZ = -0.2; rArmX = -0.45; rForeZ = -1.25; handMode = 'open'; break;
      case 'celebrate':
        hipsY += Math.abs(Math.sin(t * 7)) * 0.055;
        lArmZ = 0.35 + Math.sin(t * 7) * 0.15; rArmZ = -0.35 - Math.sin(t * 7) * 0.15; handMode = 'open'; break;
      case 'apologize':
        spineX = 0.28; headX = 0.16; break;
      case 'walk':
      case 'walking': {
        const w = t * 6.8;
        hipsY += Math.abs(Math.sin(w)) * 0.032;
        hipsRotY = Math.sin(w) * 0.06;
        lLegX = Math.sin(w) * 0.42; rLegX = -Math.sin(w) * 0.42;
        lKneeX = Math.max(0, -Math.sin(w)) * 0.55; rKneeX = Math.max(0, Math.sin(w)) * 0.55;
        lArmX = -Math.sin(w) * 0.38; rArmX = Math.sin(w) * 0.38; break;
      }
      case 'run':
      case 'running': {
        const w = t * 11.2;
        hipsY += Math.abs(Math.sin(w)) * 0.06; spineX = 0.18;
        lLegX = Math.sin(w) * 0.72; rLegX = -Math.sin(w) * 0.72;
        lKneeX = Math.max(0, -Math.sin(w)) * 0.95; rKneeX = Math.max(0, Math.sin(w)) * 0.95;
        lArmX = -Math.sin(w) * 0.68; rArmX = Math.sin(w) * 0.68;
        lForeX = -0.65; rForeX = -0.65; break;
      }
      case 'sit':
      case 'sitting':
      case 'reading':
      case 'watching':
      case 'drinking':
        if (this.isSpeaking) {
          applyCoSpeech(Math.max(0.25, Math.min(1.25, this.audioLevel * 1.35 + 0.35)));
        } else {
          if (s === 'reading') { lArmX = -0.45; rArmX = -0.45; lForeZ = -0.6; rForeZ = 0.6; headX = 0.2; }
          if (s === 'drinking') { rArmZ = 0.45; rArmX = -0.5; rForeZ = 1.25 + Math.sin(t * 1.8) * 0.18; }
        }
        break;
      case 'dance':
      case 'dancing': {
        const d = t * 6.2;
        hipsY += Math.abs(Math.sin(d)) * 0.045; hipsX = Math.sin(d * 0.5) * 0.04;
        hipsRotZ = Math.sin(d * 0.5) * 0.1; spineZ = -hipsRotZ * 1.1;
        lShoulderZ = Math.sin(d) * 0.08; rShoulderZ = -Math.sin(d) * 0.08;
        lArmZ = 0.15 + Math.sin(d) * 0.42; rArmZ = -0.15 + Math.sin(d) * 0.42;
        headZ = Math.sin(d * 0.5) * 0.12; handMode = 'open'; break;
      }
      case 'sleep':
      case 'sleeping':
        hipsY = -0.36; lLegX = -1.3; rLegX = -1.3; lKneeX = 1.3; rKneeX = 1.3;
        lShoulderZ = 0.08; rShoulderZ = -0.08;
        spineX = 0.14; headX = 0.24; headZ = 0.14; handMode = 'limp'; break;
      case 'dragged': {
        const dg = Math.sin(t * 10) * 0.18;
        lLegX = dg; rLegX = -dg; lKneeX = 0.25; rKneeX = 0.25;
        lArmZ = -0.55 + dg; rArmZ = 0.55 - dg; break;
      }
    }

    // Even when seated/standing in another pose, let active speech add gentle head/shoulder life!
    if (this.isSpeaking && !['speaking', 'sit', 'sitting', 'reading', 'watching', 'drinking'].includes(s)) {
      headX += Math.sin(t * 3.8) * 0.035;
    }

    if (s !== 'spin_twirl') {
      this.targetYaw = ['walk', 'walking', 'run', 'running'].includes(s)
        ? (this.facing > 0 ? 0.55 : -0.55)
        : 0;
    }
    this.currentYaw += (this.targetYaw - this.currentYaw) * Math.min(1, dt * 6);
    this.pivot.rotation.y = this.currentYaw;

    const hips = this.vrm?.humanoid?.getNormalizedBoneNode('hips');
    if (hips) {
      hips.position.x += (hipsX - hips.position.x) * Math.min(1, L);
      hips.position.y += ((this.baseHipsY + hipsY) - hips.position.y) * Math.min(1, L * 0.9);
      this._poseBone('hips', 0, hipsRotY, hipsRotZ, L);
    }
    this._poseBone('spine', spineX, spineY, spineZ, L);
    this._poseBone('chest', chestX, 0, 0, L);
    this._poseBone('leftShoulder', 0, 0, lShoulderZ, L);
    this._poseBone('rightShoulder', 0, 0, rShoulderZ, L);
    this._poseBone('head', headX, headY, headZ, L);
    this._poseBone('leftUpperArm', lArmX, 0, lArmZ, L);
    this._poseBone('leftLowerArm', lForeX, lForeY, lForeZ, L);
    this._poseBone('rightUpperArm', rArmX, 0, rArmZ, L);
    this._poseBone('rightLowerArm', rForeX, rForeY, rForeZ, L);
    this._poseBone('leftHand', lHandX, lHandY, lHandZ, L);
    this._poseBone('rightHand', rHandX, rHandY, rHandZ, L);
    this._poseBone('leftUpperLeg', lLegX, 0, lLegZ, L);
    this._poseBone('rightUpperLeg', rLegX, 0, rLegZ, L);
    this._poseBone('leftLowerLeg', lKneeX, 0, 0, L);
    this._poseBone('rightLowerLeg', rKneeX, 0, 0, L);
    // Grounded ankle compensation keeps feet flat when knees flex!
    this._poseBone('leftFoot', -(lLegX + lKneeX) * 0.55, 0, -lLegZ * 0.5, L);
    this._poseBone('rightFoot', -(rLegX + rKneeX) * 0.55, 0, -rLegZ * 0.5, L);

    // Expressive human fingers (open / point / peace / fist / soft / limp / relaxed)
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? 1 : -1;
      for (const f of ['Index', 'Middle', 'Ring', 'Little']) {
        let curl = -0.24;
        if (handMode === 'open') curl = -0.05;
        else if (handMode === 'limp') curl = -0.14;
        else if (handMode === 'soft') curl = -0.32;
        else if (handMode === 'fist') curl = -1.05;
        else if (handMode === 'point') {
          curl = (side === 'right' && f === 'Index') ? -0.01 : (side === 'right' ? -0.92 : -0.24);
        } else if (handMode === 'peace') {
          curl = (side === 'right' && (f === 'Ring' || f === 'Little')) ? -0.92 : (side === 'right' ? -0.02 : -0.22);
        }
        this._poseBone(`${side}${f}Proximal`, 0, 0, curl * sign, L * 0.7);
        this._poseBone(`${side}${f}Intermediate`, 0, 0, curl * 1.15 * sign, L * 0.7);
      }
    }
  }

  update(dt) {
    this.time += dt;
    if (!this.vrm) return;

    if (this.stateDuration > 0) {
      this.stateTimer += dt;
      if (this.stateTimer >= this.stateDuration) {
        this.stateDuration = 0;
        this.stateTimer = 0;
        this.setState(this.isSpeaking ? 'speaking' : 'idle', 0);
      }
    }

    if (this.autoCheshire && this.state === 'idle' && !this.isSpeaking) {
      this.nextCheshireIn -= dt;
      if (this.nextCheshireIn <= 0) {
        this.nextCheshireIn = 8 + Math.random() * 11;
        this.triggerCheshire();
      }
    }

    this._updateWindPhysics(dt);
    this._updateLookAt(dt);
    this._updateHumanPose(dt);
    this._updateExpressions(dt);

    // Animate rising coffee steam wisps gently when mug is visible
    if (this.mugMesh?.visible && this.steamWisps?.length) {
      this._syncPropsVisibility();
      for (let i = 0; i < this.steamWisps.length; i++) {
        const w = this.steamWisps[i];
        const phase = (this.time * 0.9 + i * 0.35) % 1.0;
        w.position.y = 0.12 + phase * 0.14;
        w.position.x = Math.sin(this.time * 2.6 + i * 1.9) * 0.016;
        w.material.opacity = (1.0 - phase) * 0.28;
      }
    }

    this.vrm.update(dt);
  }
}
