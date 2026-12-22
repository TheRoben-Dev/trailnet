// Offline support. Each app version has its own cache with every file it needs, so a page never mixes
// files from two versions. Game data is cached separately and survives app updates.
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
  const cache = await caches.open(DATA);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    return (await cache.match(request)) ?? Response.error();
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

async function dropOldData(index: Response): Promise<void> {
  const body = (await index.json()) as { games: Record<string, { version?: string }> };
  const current = new Set(Object.entries(body.games).map(([game, g]) => `${game}/${g.version ?? ""}`));
  const cache = await caches.open(DATA);
  for (const request of await cache.keys()) {
    const match = /^\/data\/([^/]+\/[^/]+)\//.exec(new URL(request.url).pathname);
    if (match?.[1] && !current.has(match[1])) await cache.delete(request);
  }
}

sw.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/health") return;
  if (url.pathname === "/data/index.json") {
    const response = fresh(event.request);
    event.respondWith(response);
    event.waitUntil(response.then((r) => (r.ok ? dropOldData(r.clone()) : undefined)).catch(() => undefined));
  } else if (url.pathname.startsWith("/data/assets/")) {
    event.respondWith(permanent(event.request, IMAGES));
  } else if (url.pathname.startsWith("/data/")) {
    event.respondWith(permanent(event.request, DATA));
  } else {
    const key = event.request.mode === "navigate" ? "/" : url.pathname;
    event.respondWith(caches.open(APP).then(async (c) => (await c.match(key)) ?? fetch(event.request)));
  }
});
