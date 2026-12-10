const CACHE_NAME = 'growpesa-v2'; // 🔥 Changed to v2 to bust the cache

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(clients.claim());
});

self.addEventListener('push', function(event) {
  if (event.data) {
    try {
      const data = event.data.json();
      
      const options = {
        body: data.body,
        icon: '/icon-192x192.png', // Ensure this file exists in public/
        badge: '/icon-192x192.png',
        vibrate: [200, 100, 200],
        data: { url: data.url || 'https://growpesa.co.ke/dashboard' },
        
        // 🔥 THE FIX: Forces the banner to pop up and stay on screen
        requireInteraction: true,
        silent: false,
        renotify: true,
        tag: 'growpesa-alert' 
      };
      
      event.waitUntil(
        self.registration.showNotification(data.title || 'GrowPesa', options)
      );
    } catch (error) {
      console.error("Error parsing push data", error);
    }
  }
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window' }).then(windowClients => {
      // Check if there is already a window open with this URL
      for (let i = 0; i < windowClients.length; i++) {
        const client = windowClients[i];
        if (client.url === event.notification.data.url && 'focus' in client) {
          return client.focus();
        }
      }
      // If not, open a new window
      if (clients.openWindow) {
        return clients.openWindow(event.notification.data.url);
      }
    })
  );
});

self.addEventListener('fetch', function(event) {
  if (event.request.url.includes('/api/')) return; 
  event.respondWith(
    fetch(event.request).catch(() => new Response('Offline', { status: 503 }))
  );
});