import api from './api';

const SESSION_KEY = 'src_guest_session_id';

export function getGuestSessionId() {
  if (typeof window === 'undefined') return 'ssr_session';
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = `src_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export async function trackFashionEvent(payload = {}) {
  try {
    const session_id = getGuestSessionId();
    await api.post('/recommendations/track', { ...payload, session_id }, {
      headers: { 'X-Session-Id': session_id },
    });
  } catch {
    // Non-blocking analytics
  }
}
