// Service worker của KPI Manager: nhận thông báo đẩy từ máy chủ và hiện ra kể cả khi đã đóng tab/website.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : '' };
  }
  // Máy tắt/mất mạng lúc đến giờ -> thông báo đến trễ khi có mạng lại: ghi chú giờ hẹn gốc
  const late = data.sentAt && data.slot && Date.now() - data.sentAt > 3 * 60 * 1000;
  const body = (late ? '(Hẹn lúc ' + data.slot + ') ' : '') + (data.body || 'Bạn có công việc hôm nay.');
  event.waitUntil(
    self.registration.showNotification(data.title || 'KPI Manager', {
      body: body,
      tag: data.tag || 'kpi-daily',
      requireInteraction: true,
      data: { url: data.url || '/?open=daily' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/?open=daily';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of windows) {
        if ('focus' in client) {
          await client.focus();
          client.postMessage({ type: 'OPEN_DAILY' });
          return;
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});
