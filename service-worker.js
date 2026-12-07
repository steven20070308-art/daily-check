const BUILD_VERSION = 'dev';
const CACHE_PREFIX = 'yujian-shell-';
const CACHE_NAME = `${CACHE_PREFIX}${BUILD_VERSION}`;
const APP_SHELL = [
  './', './index.html', `./styles.css?v=${BUILD_VERSION}`, './manifest.webmanifest', './icons/app-icon.svg',
  './icons/app-icon-180.png', './icons/app-icon-192.png', './icons/app-icon-512.png',
  `./src/app.js?v=${BUILD_VERSION}`, './src/data/mockRepository.js', './src/ui/view.js', './src/ui/icons.js',
  './src/domain/date.js', './src/domain/xpEngine.js', './src/domain/achievements.js', './src/domain/localization.js', './src/domain/uiPreferences.js', './src/domain/structuredJson.js', './src/domain/analogyDraft.js',
  './src/services/activityService.js', './src/services/analogyService.js', './src/services/questService.js', './src/services/profileService.js', './src/services/reminderService.js', './src/services/skillService.js', './src/services/statsService.js', './src/services/reviewService.js', './src/services/firebaseAuthService.js', './src/services/firebaseAiService.js', './src/services/firestoreSyncService.js',
  './firebase-config.json', './喻見類比RPG系統使用說明_v2.docx',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL.map((path) => new Request(new URL(path, self.location.href), { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  event.respondWith(fetch(request, { cache: 'no-store' }).then((response) => {
    if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
    return response;
  }).catch(async () => (await caches.match(request)) || (request.mode === 'navigate' ? caches.match(new URL('./index.html', self.location.href)) : Response.error())));
});

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data?.json() || {}; } catch { payload = { body: event.data?.text() || '' }; }
  const title = payload.notification?.title || payload.title || '喻見：今日複習時間';
  const options = {
    body: payload.notification?.body || payload.body || '回來複習一張類比卡，讓理解留得更久。',
    icon: './icons/app-icon-192.png',
    badge: './icons/app-icon-192.png',
    data: { url: payload.fcmOptions?.link || payload.data?.url || './#/today' },
    tag: payload.tag || 'yujian-daily-reminder',
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || './#/today', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
    const existing = clients.find((client) => client.url.startsWith(self.location.origin));
    if (existing) return existing.navigate(url).then(() => existing.focus());
    return self.clients.openWindow(url);
  }));
});
