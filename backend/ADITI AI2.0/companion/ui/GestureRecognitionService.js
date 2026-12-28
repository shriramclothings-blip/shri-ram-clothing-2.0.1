/**
 * ADITI 4.0 — GestureRecognitionService (Privacy-First Local Webcam Hook)
 * DISABLED by default. Activated only when user grants explicit webcam permission.
 * Never uploads frames anywhere — processes locally with pluggable detector support.
 */
(function () {
  const SUPPORTED_GESTURES = ['open_palm', 'thumbs_up', 'thumbs_down', 'wave', 'pointing'];

  class GestureRecognitionService {
    constructor(onGesture) {
      this.onGesture = onGesture || (() => {});
      this.enabled = false;
      this.stream = null;
      this.video = null;
    }

    async enable() {
      if (this.enabled) return true;
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240 }, audio: false });
        this.video = document.createElement('video');
        this.video.srcObject = this.stream;
        this.video.muted = true;
        await this.video.play();
        this.enabled = true;
        console.log('[GestureService] Local webcam stream ready (no cloud upload).');
        return true;
      } catch (e) {
        console.warn('[GestureService] Webcam denied or unavailable:', e.message);
        return false;
      }
    }

    disable() {
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      if (this.video) {
        this.video.srcObject = null;
        this.video = null;
      }
      this.enabled = false;
    }

    simulateGesture(name) {
      if (SUPPORTED_GESTURES.includes(name)) this.onGesture(name);
    }
  }

  window.GestureRecognitionService = GestureRecognitionService;
})();
