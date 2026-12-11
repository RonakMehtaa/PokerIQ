import { offlineShellVersion } from "@/lib/release";

const script = String.raw`
const shell = "/offline-logger";
const cacheName = "pokeriq-shell-" + BUILD;
const icons = ["/pwa/icon-192.png", "/pwa/icon-512.png", "/pwa/maskable-512.png", "/pwa/apple-touch.png"];
const assets = /^\/_next\/static\/(?:immutable\/)?(?:chunks|media|css)\/[A-Za-z0-9_.-]+\.(?:js|css|woff2?)$/;
const base = self.location.origin;
function buildAsset(path) {
  if (!path.startsWith("/_next/static/")) return false;
  const url = new URL(path, base);
  return assets.test(url.pathname) && (!url.search || /^\?dpl=dpl_[A-Za-z0-9]+$/.test(url.search)) && !url.hash;
}
const fallbackPaths = new Set(["/", "/live-poker", shell]);

function retrieve(path) {
  return fetch(new URL(path, base), { credentials: "omit", redirect: "error", cache: "reload" });
}
function publicResponse(response, type) {
  return response.ok && !response.redirected && response.type !== "opaque" &&
    type.test(response.headers.get("content-type") || "");
}
self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const documentResponse = await retrieve(shell);
    if (!publicResponse(documentResponse, /^text\/html\b/) ||
        documentResponse.headers.get("x-pokeriq-public-shell") !== "1") throw new Error("Offline shell unavailable");
    const html = await documentResponse.clone().text();
    const resources = [...new Set([...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map(match => match[1]).filter(buildAsset))];
    if (!resources.length || resources.length > 80) throw new Error("Offline bundle unavailable");
    const store = await caches.open(cacheName);
    await Promise.all([...resources, ...icons].map(async path => {
      const response = await retrieve(path);
      if (!publicResponse(response, /^(?:application\/(?:x-)?javascript|text\/(?:javascript|css)|image\/png|font\/|application\/font)/i))
        throw new Error("Offline asset unavailable");
      await store.put(path, response);
    }));
    await store.put(shell, documentResponse);
  })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(name => name.startsWith("pokeriq-shell-") && name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== base) return;
  if (request.mode === "navigate" && fallbackPaths.has(url.pathname)) {
    event.respondWith(fetch(request, { cache: "no-store" }).catch(async () => {
      const offline = await (await caches.open(cacheName)).match(shell);
      if (!offline) return Response.error();
      return url.pathname === shell ? offline : Response.redirect(new URL(shell, base));
    }));
  } else if (buildAsset(url.pathname + url.search) || (!url.search && icons.includes(url.pathname))) {
    event.respondWith((async () => (await (await caches.open(cacheName)).match(url.pathname + url.search)) || fetch(request))());
  }
});
`;

export const dynamic = "force-static";
export function GET() {
  return new Response(
    "const BUILD = " + JSON.stringify(offlineShellVersion) + ";\n" + script,
    {
      headers: {
        "Content-Type": "text/javascript; charset=utf-8",
        "Cache-Control": "no-store",
        "Service-Worker-Allowed": "/",
      },
    },
  );
}
