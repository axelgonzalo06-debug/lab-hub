// Service worker del hub: siempre pide al servidor la última versión de los archivos
// del sitio (sin caché vieja), así no hace falta recargar forzado después de cada cambio.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  // Solo archivos propios (Supabase, fuentes e imágenes externas siguen su camino normal)
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req.url, { cache: "no-store", credentials: "same-origin" }).catch(() => fetch(req)));
});
