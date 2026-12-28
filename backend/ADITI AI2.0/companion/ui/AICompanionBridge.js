/**
 * ADITI 4.0 — AICompanionBridge
 * Reuses the EXISTING ADITI AI FastAPI WebSocket (/ws/assistant) — zero duplicate AI!
 * Executes structured Companion Behaviour API commands from the AI brain.
 */
(function () {
  class AICompanionBridge {
    constructor({ onCommand, onSpeechStart, onSpeechEnd, onStatus }) {
      this.onCommand = onCommand || (() => {});
      this.onSpeechStart = onSpeechStart || (() => {});
      this.onSpeechEnd = onSpeechEnd || (() => {});
      this.onStatus = onStatus || (() => {});
      this.ws = null;
      this.timer = null;
      this.connect();
    }

    connect() {
      try {
        this.ws = new WebSocket('ws://localhost:8000/ws/assistant?role=companion');
        this.ws.onopen = () => {
          this.onStatus(true);
          if (this.timer) { clearTimeout(this.timer); this.timer = null; }
        };
        this.ws.onmessage = (e) => {
          try {
            const msg = JSON.parse(e.data);
            if (msg.type === 'companion_command' && msg.command) {
              this.onCommand(msg.command);
            } else if (msg.type === 'response') {
              this.onSpeechStart(msg.text || '');
              // Approximate talking duration if main window is hidden
              const dur = Math.max(2200, Math.min(9000, (msg.text || '').length * 55));
              setTimeout(() => this.onSpeechEnd(), dur);
            } else if (msg.type === 'timer_alert') {
              this.onCommand({ action: 'jump', emotion: 'excited', text: msg.text });
            }
          } catch (err) {}
        };
        this.ws.onclose = () => {
          this.onStatus(false);
          this.timer = setTimeout(() => this.connect(), 3500);
        };
        this.ws.onerror = () => {};
      } catch (e) {
        this.timer = setTimeout(() => this.connect(), 3500);
      }
    }
  }

  window.AICompanionBridge = AICompanionBridge;
})();
