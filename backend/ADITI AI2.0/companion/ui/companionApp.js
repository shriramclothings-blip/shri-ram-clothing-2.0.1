/**
 * ADITI AI 4.2 — Living 3D VRM Desktop Companion Entrypoint
 * Uses the exact uploaded ADITI-avtar.vrm with SpringBone wind physics,
 * human-like motion, automated Cheshire/anime behaviours & 15-state desktop movement!
 */
import { VRMLivingEngine } from '../../static/vrm/VRMLivingEngine.js';

(async function () {
  const api = window.companionAPI;
  const stage = document.getElementById('vrm-stage');
  const bubbleEl = document.getElementById('speech-bubble');
  let bubbleTimer = null;

  function showBubble(text, ms = 3600) {
    if (!bubbleEl || !text) return;
    bubbleEl.textContent = text.length > 90 ? text.slice(0, 87) + '...' : text;
    bubbleEl.classList.add('visible');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubbleEl.classList.remove('visible'), ms);
  }

  const emotions = new window.EmotionController();
  const memory = new window.CompanionMemoryService();
  const movement = new window.MovementController({
    api,
    onStateChange: (s) => {
      memory.recordActivity(s);
      if (engine) engine.setState(s.toLowerCase(), 0);
    }
  });
  const scheduler = new window.BehaviourScheduler({ movement, emotions, memory, api });

  // Support optional dual desktop companion slot via URL query (?slot=B&model=...)
  const urlParams = new URLSearchParams(window.location.search || '');
  const companionSlot = urlParams.get('slot') || 'A';
  let currentModel = urlParams.get('model') || 'ADITI-avtar.vrm';
  const engine = new VRMLivingEngine({
    container: stage,
    modelUrl: `http://localhost:8000/companion/assets/characters/${encodeURIComponent(currentModel)}`,
    fallbackUrl: `../assets/characters/${encodeURIComponent(currentModel)}`,
    framing: 'full',
    isCompanion: true,
    autoCheshire: true,
    windStrength: 1.05,
    outlinesEnabled: true,
    onBubble: (txt, ms) => showBubble(txt, ms),
    onLoaded: () => {
      showBubble('Hi Boss~ Try patting my head!', 3000);
    },
    onError: (err) => {
      showBubble('Could not load VRM model.');
      console.error(err);
    }
  });

  // Dynamic click-through hit box around her 3D body + drag/click/double-click/right-click!
  let mouseEnabled = true;
  let pointerDown = false;
  let didDrag = false;
  let dragOffsetX = 0, dragOffsetY = 0;
  let downX = 0, downY = 0;
  let lastClickTs = 0;

  function hitTestBody(cx, cy) {
    const w = stage.clientWidth || 220;
    const h = stage.clientHeight || 310;
    return cx >= w * 0.16 && cx <= w * 0.84 && cy >= h * 0.08 && cy <= h * 0.98;
  }

  window.addEventListener('mousemove', (e) => {
    const hit = mouseEnabled && hitTestBody(e.clientX, e.clientY);
    if (!pointerDown && api) api.setIgnoreMouse(!hit);

    if (pointerDown) {
      if (!didDrag && Math.hypot(e.screenX - downX, e.screenY - downY) > 5) {
        didDrag = true;
        movement.startDrag();
        engine.setEmotion('surprised', 0.9);
        engine.setState('dragged', 0);
      }
      if (didDrag) {
        movement.dragTo(e.screenX - dragOffsetX, e.screenY - dragOffsetY);
      }
    }
  });

  stage.addEventListener('mousedown', (e) => {
    if (!mouseEnabled || e.button !== 0 || !hitTestBody(e.clientX, e.clientY)) return;
    pointerDown = true;
    didDrag = false;
    downX = e.screenX; downY = e.screenY;
    dragOffsetX = e.screenX - movement.x;
    dragOffsetY = e.screenY - movement.y;
    if (api) api.setIgnoreMouse(false);
  });

  window.addEventListener('mouseup', (e) => {
    if (!pointerDown) return;
    pointerDown = false;
    if (didDrag) {
      movement.endDrag();
      engine.setEmotion('playful', 0.85);
      engine.triggerCheshire('giggle');
      memory.recordInteraction(2);
      return;
    }
    const now = Date.now();
    if (now - lastClickTs < 320) {
      lastClickTs = 0;
      if (api) api.openMain('avatar');
    } else {
      lastClickTs = now;
      memory.recordInteraction(3);
      // True 3D raycast body-part touch -> LIVE dynamic AI reaction (voice + chat + bubble!)
      const hit = engine.handleTouch(e.clientX, e.clientY);
      const zone = hit?.zone || 'head';
      fetch('http://localhost:8000/api/v5/interact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'companion', zone, action: hit ? 'touch' : 'click' })
      })
        .then((r) => r.ok ? r.json() : null)
        .then((d) => {
          if (d && d.text) {
            showBubble(d.text, 4400);
            if (d.emotion) engine.setEmotion(d.emotion === 'angry' ? 'pouty' : d.emotion, 0.88);
            if (d.gesture) engine.setState(d.gesture, 3.6);
          }
        })
        .catch(() => {
          if (!hit) engine.triggerCheshire();
        });
    }
  });

  window.addEventListener('contextmenu', (e) => {
    if (!mouseEnabled || !hitTestBody(e.clientX, e.clientY)) return;
    e.preventDefault();
    if (api) api.openContextMenu();
  });

  // Optional local webcam gestures (OFF by default)
  const gestures = new window.GestureRecognitionService((g) => {
    if (g === 'wave' || g === 'open_palm') {
      engine.setEmotion('happy', 0.9);
      engine.setState('wave', 2.8);
      showBubble('Hey Boss!');
    } else if (g === 'thumbs_up') {
      engine.triggerCheshire('spin_twirl');
    }
  });

  function applySettings(s) {
    scheduler.updateSettings(s);
    mouseEnabled = s.interaction?.mouseInteractions !== false;
    const lowPwr = Boolean(s.performance?.lowPowerMode);
    engine.setTargetFps(lowPwr ? 15 : Math.min(30, Number(s.performance?.targetFps) || 30));
    engine.setOutlinesEnabled(!lowPwr);
    engine.setPaused(!s.general?.enabled || Boolean(s.state?.hidden));
    const nextModel = companionSlot === 'B'
      ? (s.multiCompanion?.modelB || 'ADITI-1.2.vrm')
      : (s.animation?.model || 'ADITI-avtar.vrm');
    if (nextModel !== currentModel) {
      currentModel = nextModel;
      engine.fallbackUrl = `../assets/characters/${encodeURIComponent(nextModel)}`;
      engine.loadModel(`http://localhost:8000/companion/assets/characters/${encodeURIComponent(nextModel)}`);
    }
    if (s.animation?.props !== undefined && engine.setPropPreset) {
      engine.setPropPreset(s.animation.props);
    }
    if (s.animation?.coffeeMug !== undefined && engine.setCoffeeMug) {
      engine.setCoffeeMug(s.animation.coffeeMug);
    }
    if (s.interaction?.gestureRecognition && s.privacy?.webcamPermission) gestures.enable();
    else gestures.disable();
  }

  async function executeCommand(cmd) {
    if (!cmd) return;
    const action = (cmd.action || cmd.animation || '').toLowerCase();
    const dur = cmd.duration ? Number(cmd.duration) / 1000 : 12;

    if (cmd.emotion) {
      emotions.setEmotion(cmd.emotion, 0.9, Math.max(6, dur));
      engine.setEmotion(cmd.emotion, 0.9);
    }
    if (cmd.text) showBubble(cmd.text);

    if (action === 'follow_on') { scheduler.followMouse = true; scheduler.manualHold = false; return; }
    if (action === 'follow_off') { scheduler.followMouse = false; return; }
    if (action === 'stay_here') { scheduler.manualHold = true; scheduler.followMouse = false; movement.setState('SITTING', 0); return; }
    if (action === 'roam_free') { scheduler.manualHold = false; movement.setState('IDLE', 0); return; }

    if (action === 'move_to' && typeof cmd.x === 'number') {
      movement.moveTo(cmd.x, cmd.y ?? movement.floorY, false);
      return;
    }

    if (cmd.target === 'mouse_position' && api) {
      const geo = await api.getGeometry();
      if (geo && geo.cursor) {
        movement.moveTo(geo.cursor.x - geo.width / 2, geo.floorY, action === 'run');
        return;
      }
    }

    const map = {
      walk: 'WALKING', walking: 'WALKING',
      run: 'RUNNING', running: 'RUNNING',
      sit: 'SITTING', sitting: 'SITTING',
      stand: 'IDLE', standing: 'IDLE',
      sleep: 'SLEEPING', sleeping: 'SLEEPING',
      wake_up: 'IDLE', wake: 'IDLE',
      jump: 'JUMPING',
      dance: 'DANCING', dancing: 'DANCING',
      read: 'READING', reading: 'READING',
      coffee: 'DRINKING', drink_coffee: 'DRINKING',
      watch: 'WATCHING', watching: 'WATCHING',
      wave: 'INTERACTING',
      shrug: 'IDLE', nod_yes: 'IDLE', head_shake: 'IDLE', arms_crossed: 'IDLE', bow_greet: 'IDLE', stretch: 'IDLE', yawn: 'IDLE', clapping: 'IDLE'
    };

    if (action === 'jump') {
      movement.jump(340);
      engine.triggerCheshire('anime_surprise');
    } else if (['stand', 'standing'].includes(action)) {
      scheduler.manualHold = false;
      movement.setState('IDLE', 0);
      engine.setState('stand', 0.8);
    } else if (['shrug', 'nod_yes', 'head_shake', 'arms_crossed', 'bow_greet', 'stretch', 'yawn', 'clapping', 'heart', 'peace_sign', 'pointing'].includes(action)) {
      engine.setState(action, Math.max(2.5, dur));
    } else if (['cheshire_wink', 'cheshire_peek', 'giggle', 'hair_flip', 'spin_twirl'].includes(action)) {
      engine.triggerCheshire(action);
    } else if (map[action]) {
      scheduler.manualHold = action === 'sleep';
      movement.setState(map[action], action === 'sleep' ? 0 : dur);
      engine.setState(map[action].toLowerCase(), action === 'sleep' ? 0 : dur);
    }
  }

  if (api) {
    const snap = await api.getSnapshot();
    if (snap.settings) applySettings(snap.settings);
    if (snap.geometry) movement.syncGeometry(snap.geometry);
    if (snap.awareness) scheduler.onAwareness(snap.awareness);

    api.onSettingsChanged(applySettings);
    api.onResized(() => engine.resize());
    api.onDisplayChanged(async () => movement.syncGeometry(await api.getGeometry()));
    api.onAwareness((info) => scheduler.onAwareness(info));
    api.onMedia((p) => scheduler.onMediaEvent(p));
    api.onCommand(executeCommand);
    api.onSpeechSync((p) => {
      const speaking = Boolean(p.speaking);
      engine.setSpeaking(speaking);
      if (speaking && p.text) {
        engine.startSpeechWordSync?.(p.text);
        showBubble(p.text, Math.max(3200, Math.min(8000, p.text.length * 60)));
      } else {
        engine.stopSpeechWordSync?.();
      }
    });
  }

  // Connect to existing ADITI AI backend (ZERO duplicate AI!)
  new window.AICompanionBridge({
    onCommand: executeCommand,
    onSpeechStart: (t) => {
      engine.setSpeaking(true);
      if (t) {
        engine.startSpeechWordSync?.(t);
        showBubble(t);
      }
    },
    onSpeechEnd: () => {
      engine.stopSpeechWordSync?.();
      engine.setSpeaking(false);
    },
    onStatus: () => {}
  });

  // Sync MovementController & BehaviourScheduler with the 3D engine (20Hz low-power tick!)
  let lastTs = performance.now();
  let lastTick = performance.now();
  function tick(now) {
    requestAnimationFrame(tick);
    if (engine.paused || now - lastTick < 50) return;
    lastTick = now;
    const dt = Math.min(0.08, (now - lastTs) / 1000);
    lastTs = now;
    emotions.update(dt);
    movement.update(dt);
    scheduler.update(dt);
    engine.setFacing(movement.facing);
  }
  requestAnimationFrame(tick);
})();
