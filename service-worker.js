/* Retired OLON Web Push worker. No push, fetch, or network handlers. */
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.registration.unregister()));
