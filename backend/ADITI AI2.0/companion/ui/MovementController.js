/**
 * ADITI 4.0 — MovementController
 * Full 15-state smooth movement & physics engine with acceleration, deceleration,
 * gravity + bounce landing, facing direction, taskbar edge sitting & multi-monitor travel.
 */
(function () {
  const STATES = [
    'IDLE', 'WALKING', 'RUNNING', 'SITTING', 'SLEEPING', 'JUMPING',
    'LOOKING', 'INTERACTING', 'TALKING', 'DRINKING', 'READING',
    'WATCHING', 'DANCING', 'DRAGGED', 'HIDDEN'
  ];

  class MovementController {
    constructor(opts = {}) {
      this.api = opts.api || null;
      this.state = 'IDLE';
      this.x = 900;
      this.y = 500;
      this.vx = 0;
      this.vy = 0;
      this.floorY = 500;
      this.facing = 1; // 1 = right, -1 = left
      this.walkSpeed = 1.0;
      this.taskbarMode = true;
      this.freeRoam2D = true;   // Move anywhere horizontally AND vertically across the desktop!
      this.winH = 365;
      this.seatOffsetPx = 54;   // Flush taskbar seat drop when sitting/sleeping/reading

      this.targetX = null;
      this.targetY = null;
      this.targetCallback = null;
      this.stateTimer = 0;
      this.stateDuration = 0;
      this.phase = 0;
      this.virtualBounds = { x: 0, y: 0, width: 1920, height: 1080 };
      this.lastMovedSend = 0;
      this.onStateChange = opts.onStateChange || (() => {});
      this.isDragging = false;
      this.grounded = true;
      this.bounceCount = 0;
    }

    syncGeometry(geo) {
      if (!geo) return;
      this.x = geo.x;
      this.y = geo.y;
      this.floorY = geo.floorY;
      this.winW = geo.width;
      this.winH = geo.height || 365;
      this.seatOffsetPx = Math.round(this.winH * 0.16);
      if (geo.virtualBounds) this.virtualBounds = geo.virtualBounds;
    }

    isSeatedState() {
      return ['SITTING', 'SLEEPING', 'READING', 'DRINKING', 'WATCHING'].includes(this.state);
    }

    setState(newState, durationSec = 0) {
      if (!STATES.includes(newState)) return;
      const changed = this.state !== newState;
      this.state = newState;
      this.stateTimer = 0;
      this.stateDuration = durationSec;

      if (newState !== 'WALKING' && newState !== 'RUNNING') {
        this.targetX = null;
        this.targetY = null;
      }
      if (changed) this.onStateChange(newState);
    }

    moveTo(tx, ty = null, run = false, onArrive = null) {
      if (this.isDragging || this.state === 'HIDDEN') return;
      this.targetX = tx;
      this.targetY = ty !== null ? ty : this.floorY;
      this.targetCallback = onArrive;
      this.facing = tx >= this.x ? 1 : -1;
      this.setState(run ? 'RUNNING' : 'WALKING', 0);
    }

    jump(strength = 360) {
      if (this.isDragging) return;
      this.vy = -strength;
      this.grounded = false;
      this.bounceCount = 0;
      this.setState('JUMPING', 0);
    }

    startDrag() {
      this.isDragging = true;
      this.targetX = null;
      this.vx = 0;
      this.vy = 0;
      this.setState('DRAGGED', 0);
    }

    dragTo(x, y) {
      this.facing = x > this.x + 1 ? 1 : (x < this.x - 1 ? -1 : this.facing);
      this.x = x;
      this.y = y;
      if (this.api) this.api.moveTo(x, y, false);
    }

    endDrag() {
      this.isDragging = false;
      if (this.taskbarMode && this.y < this.floorY - 4) {
        this.grounded = false;
        this.vy = 40;
        this.bounceCount = 0;
        this.setState('JUMPING', 0);
      } else {
        this.grounded = true;
        this.setState('IDLE', 0);
        if (this.api) this.api.moveTo(this.x, this.y, true);
      }
    }

    update(dt) {
      this.phase += dt;
      if (this.isDragging || this.state === 'HIDDEN') return;

      // Timed activity expiration
      if (this.stateDuration > 0) {
        this.stateTimer += dt;
        if (this.stateTimer >= this.stateDuration) {
          this.stateDuration = 0;
          this.setState('IDLE', 0);
        }
      }

      let moved = false;

      // Smooth 2D horizontal + vertical roaming with accel & decel!
      if ((this.state === 'WALKING' || this.state === 'RUNNING') && this.targetX !== null) {
        const dx = this.targetX - this.x;
        const dy = (this.targetY !== null ? this.targetY : this.y) - this.y;
        const dist = Math.hypot(dx, dy);
        const maxSpeed = (this.state === 'RUNNING' ? 235 : 112) * this.walkSpeed;

        if (dist < 7) {
          this.x = this.targetX;
          if (this.targetY !== null) this.y = this.targetY;
          this.vx = 0;
          this.vy = 0;
          const cb = this.targetCallback;
          this.targetX = null;
          this.targetY = null;
          this.targetCallback = null;
          if (this.api) this.api.moveTo(this.x, this.y, true);
          if (cb) cb();
          else this.setState('IDLE', 0);
        } else {
          if (Math.abs(dx) > 4) this.facing = dx >= 0 ? 1 : -1;
          const speed = Math.min(maxSpeed, Math.max(30, dist * 2.1));
          const dvx = (dx / dist) * speed;
          const dvy = (dy / dist) * speed;
          this.vx += (dvx - this.vx) * Math.min(1, dt * 8.5);
          this.vy += (dvy - this.vy) * Math.min(1, dt * 8.5);
          this.x += this.vx * dt;
          this.y += this.vy * dt;
          moved = true;
        }
      } else {
        this.vx *= Math.max(0, 1 - dt * 10);
        // Smooth flush taskbar seat alignment when sitting near the bottom!
        if (this.taskbarMode && this.isSeatedState() && Math.abs(this.y - this.floorY) < 42) {
          const idealSeatY = this.floorY + this.seatOffsetPx;
          if (Math.abs(this.y - idealSeatY) > 1.5) {
            this.y += (idealSeatY - this.y) * Math.min(1, dt * 6);
            moved = true;
          }
        }
      }

      // Gravity & bounce landing
      if (!this.grounded && this.taskbarMode) {
        this.vy += 980 * dt;
        this.y += this.vy * dt;
        moved = true;

        if (this.y >= this.floorY) {
          this.y = this.floorY;
          if (Math.abs(this.vy) > 160 && this.bounceCount < 1) {
            this.vy = -this.vy * 0.28;
            this.bounceCount++;
          } else {
            this.vy = 0;
            this.grounded = true;
            if (this.state === 'JUMPING') this.setState('IDLE', 0);
            if (this.api) this.api.moveTo(this.x, this.y, true);
          }
        }
      }

      // Throttle IPC window moves smoothly (~33Hz)
      const now = performance.now();
      if (moved && this.api && now - this.lastMovedSend > 28) {
        this.lastMovedSend = now;
        this.api.moveTo(this.x, this.y, false);
      }
    }
  }

  window.MovementController = MovementController;
  window.COMPANION_STATES = STATES;
})();
