/**
 * ADITI 4.0 — BehaviourScheduler
 * Autonomous living behaviour engine: chooses activities based on time of day,
 * active desktop app, media playback, idle time, mood & anti-repeat history.
 */
(function () {
  const HOME_ACTIVITIES = [
    { state: 'DRINKING',  emotion: 'relaxed',  minSec: 12, maxSec: 20 },
    { state: 'READING',   emotion: 'focused',  minSec: 18, maxSec: 32 },
    { state: 'SITTING',   emotion: 'relaxed',  minSec: 14, maxSec: 26 },
    { state: 'DANCING',   emotion: 'playful',  minSec: 10, maxSec: 18 },
    { state: 'LOOKING',   emotion: 'curious',  minSec: 6,  maxSec: 12 },
    { state: 'SLEEPING',  emotion: 'sleepy',   minSec: 22, maxSec: 40 }
  ];

  class BehaviourScheduler {
    constructor({ movement, emotions, memory, api }) {
      this.movement = movement;
      this.emotions = emotions;
      this.memory = memory;
      this.api = api;

      this.settings = null;
      this.awareness = { category: 'general', fullscreen: false, locked: false, idleSeconds: 0 };
      this.media = { active: false, status: 'Stopped', app: '', title: '' };
      this.nextDecisionIn = 8;
      this.manualHold = false;
      this.followMouse = false;
      this.hiddenForFullscreen = false;
      this.followTimer = 0;
    }

    updateSettings(s) {
      this.settings = s;
      if (s && s.behaviour) {
        this.followMouse = Boolean(s.behaviour.followMouse);
      }
      if (s && s.animation) {
        this.movement.walkSpeed = Number(s.animation.walkSpeed) || 1.0;
      }
      if (s && s.general) {
        this.movement.taskbarMode = Boolean(s.general.taskbarMode);
      }
    }

    onAwareness(info) {
      this.awareness = { ...this.awareness, ...info };

      // Full-screen auto-hide so Aditi never obstructs games/videos/presentations
      if (info.fullscreen && !this.hiddenForFullscreen) {
        this.hiddenForFullscreen = true;
        if (this.api) this.api.hide();
      } else if (!info.fullscreen && this.hiddenForFullscreen) {
        this.hiddenForFullscreen = false;
        if (!this.settings?.state?.hidden && this.api) this.api.show();
      }

      if (info.locked) {
        this.movement.setState('SLEEPING', 0);
        this.emotions.setEmotion('sleepy', 0.9, 0);
        return;
      }

      if (this.manualHold || this.movement.isDragging) return;

      // App-aware reactions
      if (info.category === 'coding' && this.movement.state === 'IDLE') {
        this.movement.setState('READING', 25);
        this.emotions.setEmotion('focused', 0.8, 20);
        this.memory.recordActivity('READING');
      }
    }

    onMediaEvent(payload) {
      this.media = { ...this.media, ...payload };
      const evt = payload.event || '';
      const src = (payload.app || '').toLowerCase();
      const isVideo = src.includes('youtube') || src.includes('chrome') || src.includes('edge') || src.includes('vlc');

      if (this.manualHold || !this.settings?.interaction?.mediaAwareness) return;

      if (evt === 'companion:media-started' || evt === 'companion:media-resumed') {
        if (isVideo) {
          this.emotions.setEmotion('excited', 0.8, 8);
          this.movement.setState('WATCHING', 0);
          this.memory.recordActivity('WATCHING');
        } else {
          this.emotions.setEmotion('playful', 0.9, 0);
          this.movement.setState('DANCING', 0);
          this.memory.recordActivity('DANCING');
        }
      } else if (evt === 'companion:media-paused') {
        if (this.movement.state === 'DANCING' || this.movement.state === 'WATCHING') {
          this.emotions.setEmotion('curious', 0.75, 8);
          this.movement.setState('SITTING', 12);
        }
      } else if (evt === 'companion:media-stopped') {
        if (this.movement.state === 'DANCING' || this.movement.state === 'WATCHING') {
          this.emotions.setEmotion('relaxed', 0.75, 10);
          this.movement.setState('IDLE', 0);
        }
      }
    }

    async update(dt) {
      if (this.awareness.fullscreen || this.awareness.locked || this.movement.isDragging) return;
      if (this.movement.state === 'TALKING' || this.movement.state === 'HIDDEN') return;

      // Follow Mouse Mode
      if (this.followMouse && !this.manualHold) {
        this.followTimer -= dt;
        if (this.followTimer <= 0 && this.api) {
          this.followTimer = 1.6;
          try {
            const geo = await this.api.getGeometry();
            if (geo && geo.cursor) {
              const targetX = geo.cursor.x - geo.width / 2;
              if (Math.abs(targetX - this.movement.x) > 95) {
                this.movement.moveTo(targetX, geo.floorY, Math.abs(targetX - this.movement.x) > 360);
              }
            }
          } catch (e) {}
        }
        return;
      }

      if (this.manualHold || !this.settings?.behaviour?.randomActivities) return;
      if (this.movement.state !== 'IDLE') return;

      this.nextDecisionIn -= dt;
      if (this.nextDecisionIn > 0) return;

      const freq = Number(this.settings?.behaviour?.activityFrequency || 5);
      this.nextDecisionIn = Math.max(6, 22 - freq * 1.4) + Math.random() * 8;

      // Late night sleepy bias or user idle sleep
      const hour = new Date().getHours();
      if (this.awareness.idleSeconds >= 180 || hour >= 23 || hour < 6) {
        if (!this.memory.wasRecentlyDone('SLEEPING')) {
          this.emotions.setEmotion('sleepy', 0.9, 35);
          this.movement.setState('SLEEPING', 35);
          this.memory.recordActivity('SLEEPING');
          return;
        }
      }

      // AI-Connected Autonomous 2D Desktop Roaming (horizontal + vertical anywhere on screen!)
      if (this.settings?.behaviour?.independentMovement && Math.random() < 0.55 && this.api) {
        try {
          const geo = await this.api.getGeometry();
          const vb = geo.virtualBounds || { x: 0, width: 1280, height: 720 };
          const d = (geo.displays || []).find((x) => x.primary) || { workArea: { x: 0, y: 0, width: vb.width, height: vb.height } };
          const wa = d.workArea;
          let xNorm = Math.random() * 0.85 + 0.05;
          let yNorm = Math.random() < 0.45 ? 1.0 : Math.random() * 0.82 + 0.05;
          let targetState = 'SITTING';

          // Pure local context-aware 2D roaming decision (zero wasted HTTP latency!)
          const cat = (this.awareness.category || 'general').toLowerCase();
          const mediaPlaying = (this.media.status || '').toLowerCase() === 'playing';
          if (mediaPlaying) {
            xNorm = 0.78 + Math.random() * 0.14;
            yNorm = 0.22 + Math.random() * 0.48;
            targetState = 'WATCHING';
          } else if (cat === 'coding') {
            const topBar = Math.random() < 0.42;
            xNorm = 0.12 + Math.random() * 0.76;
            yNorm = topBar ? 0.06 : 1.0;
            targetState = topBar ? 'READING' : 'SITTING';
          } else {
            const spots = [
              [0.10 + Math.random() * 0.78, 1.0, 'SITTING'],
              [0.08 + Math.random() * 0.80, 1.0, 'WALKING'],
              [0.04 + Math.random() * 0.18, 0.05 + Math.random() * 0.10, 'SITTING'],
              [0.76 + Math.random() * 0.18, 0.05 + Math.random() * 0.10, 'SITTING'],
              [0.04 + Math.random() * 0.12, 0.28 + Math.random() * 0.40, 'LOOKING'],
              [0.82 + Math.random() * 0.12, 0.28 + Math.random() * 0.40, 'WATCHING'],
            ];
            const pick = spots[Math.floor(Math.random() * spots.length)];
            [xNorm, yNorm, targetState] = pick;
          }

          const minX = wa.x + 16;
          const maxX = Math.max(minX + 40, wa.x + wa.width - geo.width - 16);
          const minY = wa.y + 8;
          const maxY = geo.floorY;
          const tx = Math.round(minX + (maxX - minX) * xNorm);
          const ty = Math.round(minY + (maxY - minY) * yNorm);
          const run = Math.random() < 0.18;
          this.emotions.setEmotion(run ? 'excited' : 'curious', 0.78, 8);
          this.movement.moveTo(tx, ty, run, () => {
            this.movement.setState(targetState, 16);
          });
          this.memory.recordActivity(run ? 'RUNNING' : 'WALKING');
          return;
        } catch (e) {}
      }

      // Pick a varied home activity (never repeat last 2)
      const candidates = HOME_ACTIVITIES.filter((a) => !this.memory.wasRecentlyDone(a.state));
      const pool = candidates.length ? candidates : HOME_ACTIVITIES;
      const choice = pool[Math.floor(Math.random() * pool.length)];
      const dur = choice.minSec + Math.random() * (choice.maxSec - choice.minSec);

      this.emotions.setEmotion(choice.emotion, 0.82, dur);
      this.movement.setState(choice.state, dur);
      this.memory.recordActivity(choice.state);
    }
  }

  window.BehaviourScheduler = BehaviourScheduler;
})();
