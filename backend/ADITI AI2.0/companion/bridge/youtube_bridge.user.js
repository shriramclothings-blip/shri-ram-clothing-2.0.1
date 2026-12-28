// ==UserScript==
// @name         ADITI AI 4.0 YouTube & Media Bridge
// @namespace    aditi-ai-companion
// @version      4.0.0
// @description  Optional local privacy-safe bridge sending YouTube playback events to your ADITI AI 4.0 desktop companion.
// @match        *://www.youtube.com/*
// @match        *://music.youtube.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';
  const ENDPOINT = 'http://localhost:8000/api/companion/media_event';
  let lastState = '';
  let lastTitle = '';

  function send(event, extra = {}) {
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: location.hostname.includes('music.') ? 'YouTube Music' : 'YouTube',
        event,
        title: document.title.replace(/\s*-\s*YouTube$/, '').trim(),
        url: location.href,
        ...extra
      })
    }).catch(() => {});
  }

  function hookVideo() {
    const video = document.querySelector('video');
    if (!video || video.__aditiHooked) return;
    video.__aditiHooked = true;

    video.addEventListener('play', () => {
      const state = lastState === 'paused' ? 'resumed' : 'started';
      lastState = 'playing';
      lastTitle = document.title;
      send(state, { duration: Math.round(video.duration || 0) });
    });
    video.addEventListener('pause', () => {
      if (!video.ended) {
        lastState = 'paused';
        send('paused');
      }
    });
    video.addEventListener('ended', () => {
      lastState = 'stopped';
      send('ended');
    });
  }

  setInterval(() => {
    hookVideo();
    if (document.title !== lastTitle && lastState === 'playing') {
      lastTitle = document.title;
      send('track_changed');
    }
  }, 2000);
})();
