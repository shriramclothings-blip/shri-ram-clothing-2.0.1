/* ============================================================
   Shiv Novelty NX — Service Worker
   Handles background push notifications even when browser is closed
   ============================================================ */

const SW_VERSION = 'snnx-sw-v1';

// ── Install: skip waiting so new SW activates immediately ──────────────────
self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

// ── Activate: claim all clients immediately ────────────────────────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then(keys =>
        Promise.all(keys.filter(k => k !== SW_VERSION).map(k => caches.delete(k)))
      ),
    ])
  );
});

// ── Push: show notification even when browser is closed ───────────────────
self.addEventListener('push', (event) => {
  event.waitUntil(handlePush(event));
});

async function handlePush(event) {
  let payload = {
    title: 'Shiv Novelty NX',
    body: 'You have a new notification',
    icon: '/logo.png',
    badge: '/logo.png',
    data: { url: '/' },
    tag: 'snnx-default',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        title: parsed.title || payload.title,
        body: parsed.body || parsed.message || payload.body,
        icon: parsed.icon || '/logo.png',
        badge: parsed.badge || '/logo.png',
        image: parsed.image || undefined,
        data: parsed.data || { url: '/' },
        tag: parsed.tag || 'snnx-notif',
        vibrate: parsed.vibrate || [200, 100, 200],
        requireInteraction: false,
        actions: [
          { action: 'open', title: 'View Now' },
          { action: 'dismiss', title: 'Dismiss' },
        ],
      };
    } catch {
      payload.body = event.data.text();
    }
  }

  await self.registration.showNotification(payload.title, {
    body: payload.body,
    icon: payload.icon,
    badge: payload.badge,
    image: payload.image,
    data: payload.data,
    tag: payload.tag,
    vibrate: payload.vibrate || [200, 100, 200],
    requireInteraction: false,
    actions: payload.actions || [],
  });
}

// ── Notification Click: open or focus the correct page ────────────────────
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  // Ignore dismiss action
  if (event.action === 'dismiss') return;

  const targetUrl = event.notification.data?.url || '/';
  const fullUrl = new URL(targetUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windowClients) => {
        // If site is already open in a tab, focus and navigate it
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && 'focus' in client) {
            client.navigate(fullUrl);
            return client.focus();
          }
        }
        // Otherwise open a new tab
        return self.clients.openWindow(fullUrl);
      })
  );
});

// ── Push Subscription Change: auto-resubscribe if subscription expires ─────
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.registration.pushManager
      .subscribe(event.oldSubscription.options)
      .then((newSubscription) => {
        // Notify backend about new subscription
        return fetch('https://shri-ram-clothing-2-0-1.onrender.com/api/notifications/subscribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Tenant-Key': 'shiv_novelty_nx',
          },
          body: JSON.stringify(newSubscription.toJSON()),
        });
      })
      .catch(() => {
        // Silently fail — user will re-subscribe next visit
      })
  );
});
