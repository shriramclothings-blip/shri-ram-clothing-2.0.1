/**
 * ADITI 4.0 — MouseInteractionService
 * Dynamic transparent click-through hit-testing, click, double-click, drag-and-drop & right-click menu.
 */
(function () {
  class MouseInteractionService {
    constructor({ canvas, renderer, movement, emotions, memory, api, onBubble }) {
      this.canvas = canvas;
      this.renderer = renderer;
      this.movement = movement;
      this.emotions = emotions;
      this.memory = memory;
      this.api = api;
      this.onBubble = onBubble || (() => {});

      this.enabled = true;
      this.hoverEnabled = true;
      this.pointerDown = false;
      this.didDrag = false;
      this.dragOffsetX = 0;
      this.dragOffsetY = 0;
      this.downScreenX = 0;
      this.downScreenY = 0;
      this.lastClickTs = 0;
      this.isHovering = false;

      this._bind();
    }

    _bind() {
      window.addEventListener('mousemove', (e) => {
        const hit = this.enabled && this.renderer.hitTest(e.clientX, e.clientY);

        // Toggle Electron click-through dynamically so empty pixels pass clicks straight to desktop!
        if (!this.pointerDown) {
          this.api.setIgnoreMouse(!hit);
        }

        // Subtle eye/head gaze toward cursor when hovered
        if (hit) {
          const nx = (e.clientX - this.renderer.width / 2) / (this.renderer.width * 0.45);
          const ny = (e.clientY - this.renderer.height * 0.32) / (this.renderer.height * 0.45);
          this.renderer.setLook(nx, ny);
          if (!this.isHovering && this.hoverEnabled && this.movement.state === 'IDLE') {
            this.isHovering = true;
            this.emotions.setEmotion('curious', 0.72, 3);
          }
        } else if (this.isHovering) {
          this.isHovering = false;
          this.renderer.setLook(0, 0);
        }

        // Smooth drag
        if (this.pointerDown) {
          const dist = Math.hypot(e.screenX - this.downScreenX, e.screenY - this.downScreenY);
          if (dist > 5 && !this.didDrag) {
            this.didDrag = true;
            this.movement.startDrag();
            this.emotions.setEmotion('surprised', 0.9, 5);
          }
          if (this.didDrag) {
            this.movement.dragTo(e.screenX - this.dragOffsetX, e.screenY - this.dragOffsetY);
          }
        }
      });

      this.canvas.addEventListener('mousedown', (e) => {
        if (!this.enabled || e.button !== 0) return;
        if (!this.renderer.hitTest(e.clientX, e.clientY)) return;

        this.pointerDown = true;
        this.didDrag = false;
        this.downScreenX = e.screenX;
        this.downScreenY = e.screenY;
        this.dragOffsetX = e.screenX - this.movement.x;
        this.dragOffsetY = e.screenY - this.movement.y;
        this.api.setIgnoreMouse(false);
      });

      window.addEventListener('mouseup', () => {
        if (!this.pointerDown) return;
        this.pointerDown = false;

        if (this.didDrag) {
          this.movement.endDrag();
          this.emotions.setEmotion('playful', 0.85, 5);
          this.memory.recordInteraction(2);
          return;
        }

        // Single vs Double Click
        const now = Date.now();
        if (now - this.lastClickTs < 310) {
          this.lastClickTs = 0;
          this.api.openMain('avatar');
        } else {
          this.lastClickTs = now;
          this.memory.recordInteraction(3);
          this.emotions.setEmotion('happy', 0.9, 6);
          this.movement.setState('INTERACTING', 2.4);
          this.onBubble('Hey Boss! Need anything?');
        }
      });

      window.addEventListener('contextmenu', (e) => {
        if (!this.enabled) return;
        if (!this.renderer.hitTest(e.clientX, e.clientY)) return;
        e.preventDefault();
        this.api.openContextMenu();
      });
    }
  }

  window.MouseInteractionService = MouseInteractionService;
})();
