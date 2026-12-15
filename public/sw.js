/* Chat Web Push service worker */
self.addEventListener("install", event => { self.skipWaiting(); });
self.addEventListener("activate", event => { event.waitUntil(self.clients.claim()); });
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch {}
  const title = typeof data.title === "string" ? data.title.slice(0, 80) : "Chat";
  const options = {
    body: typeof data.body === "string" ? data.body.slice(0, 180) : "You have a new notification.",
    icon: "/icon-192.png",
    badge: "/badge-72.png",
    tag: typeof data.tag === "string" ? data.tag.slice(0, 100) : "chat-notification",
    renotify: false,
    data: { url: typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/", kind: data.kind || "message" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        await client.focus();
        if ("navigate" in client) await client.navigate(target);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
