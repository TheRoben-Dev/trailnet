// Offline support. Each app version has its own cache with every file it needs, so a page never mixes
// files from two versions. Only fonts for rarer letters are added later, when a page first uses one. Game data is cached separately and survives app updates.
declare const __FILES__: string[];
declare const __BUILD__: string;

const sw = globalThis as unknown as ServiceWorkerGlobalScope;
const APP = `trailnet-app-${__BUILD__}`;
const DATA = "trailnet-data-v1";
const IMAGES = "trailnet-images-v1";

sw.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP).then((cache) => cache.addAll(__FILES__.map((f) => new Request(f, { cache: "reload" })))),
  );
});

sw.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([APP, DATA, IMAGES]);
      for (const name of await caches.keys()) if (!keep.has(name)) await caches.delete(name);
      await sw.clients.claim();
    })(),
  );
});

// The page decides when it is safe to switch.
sw.addEventListener("message", (event) => {
  if (event.data === "activate") void sw.skipWaiting();
});

async function fresh(request: Request): Promise<Response> {
  try {
    return await fetch(request);
  } catch {
    // The page saves the index once it has every file the index names, so this copy always works offline.
    return (await (await caches.open(DATA)).match("/data/index.json")) ?? Response.error();
  }
}

async function permanent(request: Request, name: string): Promise<Response> {
  const cache = await caches.open(name);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}

sw.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/health") return;
  if (url.pathname === "/data/index.json") {
    event.respondWith(fresh(event.request));
  } else if (url.pathname.startsWith("/data/assets/")) {
    event.respondWith(permanent(event.request, IMAGES));
  } else if (url.pathname.startsWith("/data/")) {
    event.respondWith(permanent(event.request, DATA));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(permanent(event.request, APP));
  } else {
    const key = event.request.mode === "navigate" ? "/" : url.pathname;
    event.respondWith(caches.open(APP).then(async (c) => (await c.match(key)) ?? fetch(event.request)));
  }
});

// Safari takes the permission away if a message shows nothing, so even an unreadable one shows something.
sw.addEventListener("push", (event) => {
  let message: { title?: string; body?: string; url?: string } = {};
  try { message = event.data?.json() as typeof message; } catch { /* Shown without its text. */ }
  event.waitUntil(sw.registration.showNotification(message.title ?? "TrailNet", {
    body: message.body ?? "You have a reminder.", icon: "/icon-192.png", data: { url: message.url ?? "/" },
  }));
});

sw.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { url } = event.notification.data as { url: string };
  event.waitUntil((async () => {
    const [open] = await sw.clients.matchAll({ type: "window" });
    if (!open) return void await sw.clients.openWindow(url);
    // The page moves by itself, so nothing that isn't saved yet is lost to a reload.
    open.postMessage({ open: url });
    await open.focus();
  })());
});
