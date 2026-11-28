/**
 * The service worker that shows a notification when the tab is closed.
 *
 * SEPARATE FROM sw.js ON PURPOSE. That one is the offline shell and has its
 * own version and lifetime; this one exists because the Firebase messaging SDK
 * insists on a worker of its own. Two small workers that each do one thing
 * beat one that breaks both when either changes.
 *
 * IT TAKES ITS CONFIG FROM ITS OWN URL. A static file cannot read
 * `process.env`, and a copy of the project's keys pasted in here would be one
 * more thing to keep in step by hand — exactly the kind that is noticed six
 * months later when notifications quietly stop. So `lib/push.ts` registers it
 * with the public NEXT_PUBLIC_FIREBASE_* values in the query string, and they
 * are read back below. None of them is a secret: a web API key names a
 * project, it does not authorise anything.
 */

importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');

const params = new URL(self.location.href).searchParams;
const config = {
  apiKey: params.get('apiKey') || '',
  authDomain: params.get('authDomain') || '',
  projectId: params.get('projectId') || '',
  messagingSenderId: params.get('senderId') || '',
  appId: params.get('appId') || '',
};

if (config.apiKey && config.projectId && config.appId) {
  firebase.initializeApp(config);
  const messaging = firebase.messaging();

  /**
   * A message that arrives with no `notification` block (a data-only send)
   * has to be drawn by hand. One WITH a notification block is drawn by the
   * browser itself before this runs, and drawing another here would show it
   * twice — so this only acts on the data-only case.
   */
  messaging.onBackgroundMessage((payload) => {
    if (payload.notification) return;
    const data = payload.data || {};
    if (!data.title) return;
    self.registration.showNotification(data.title, {
      body: data.body || '',
      icon: data.imageUrl || '/icon-192.png',
      image: data.imageUrl || undefined,
      badge: '/icon-192.png',
      data: { link: data.link || '/' },
    });
  });
}

/**
 * A tap opens the link the message carried, reusing an open tab if there is one.
 *
 * ONLY for the notifications drawn above. One the SDK drew itself carries an
 * `FCM_MSG` payload and the SDK's own click handler opens its
 * `fcm_options.link` — handling it here as well would close it under them and
 * open the wrong page.
 */
self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  if (data.FCM_MSG) return;
  event.notification.close();
  // Only an https link or a path on this site — whatever else arrives in a
  // message's data is not something to navigate to.
  const raw = String(data.link || '/');
  const link = /^https:\/\//i.test(raw) || (raw.startsWith('/') && !raw.startsWith('//')) ? raw : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if ('focus' in client) {
          client.navigate(link);
          return client.focus();
        }
      }
      return self.clients.openWindow(link);
    }),
  );
});
