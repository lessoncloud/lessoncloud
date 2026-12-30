// Shows LessonCloud's browser notifications and opens the right page when one is clicked.
// It never handles page requests, so it can't make the site serve something old.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { href, from } = event.notification.data ?? {};
  const target = new URL(href || '/workspace/notifications', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const at = (path) => path && tabs.find((tab) => new URL(tab.url).pathname + new URL(tab.url).search === path);
      // The tab the work was started in already shows the result. Any other tab is left as it is:
      // it may hold unsaved work.
      const open = at(from) ?? at(target.pathname + target.search);
      if (open) return open.focus();
      return self.clients.openWindow(target.href);
    })(),
  );
});
