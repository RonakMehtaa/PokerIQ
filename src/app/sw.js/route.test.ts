import { runInNewContext } from "node:vm";
import { expect, it } from "vitest";
import { GET } from "./route";

it("precaches only public shell resources under hosted immutable asset paths", async () => {
  const origin = "https://pokeriq.test";
  const html = [
    '<script src="/_next/static/immutable/chunks/app-1.js?dpl=dpl_123"></script>',
    '<link href="/_next/static/immutable/media/font.woff2" rel="preload">',
    '<script src="/api/statistics"></script>',
    '<script src="https://example.com/_next/static/chunks/foreign.js"></script>',
    '<script src="/_next/static/immutable/chunks/app-1.js?token=private"></script>',
  ].join("");
  const resources = new Map([
    ["/offline-logger", { body: html, type: "text/html" }],
    [
      "/_next/static/immutable/chunks/app-1.js?dpl=dpl_123",
      { body: "", type: "application/javascript" },
    ],
    [
      "/_next/static/immutable/media/font.woff2",
      { body: "", type: "font/woff2" },
    ],
  ]);
  const stored = new Set<string>();
  const callbacks = new Map<string, (event: ExtendEvent) => void>();
  type ExtendEvent = { waitUntil: (task: Promise<void>) => void };
  runInNewContext(await GET().text(), {
    URL,
    self: {
      location: { origin },
      addEventListener(name: string, callback: (event: ExtendEvent) => void) {
        callbacks.set(name, callback);
      },
    },
    caches: { open: async () => ({ put: (path: string) => stored.add(path) }) },
    fetch: async (url: URL, options: RequestInit) => {
      expect(url.origin).toBe(origin);
      expect(options.credentials).toBe("omit");
      expect(options.redirect).toBe("error");
      const path = url.pathname + url.search;
      const resource = resources.get(path);
      if (!resource && !path.startsWith("/pwa/")) {
        throw new Error("Unexpected precache path " + path);
      }
      return new Response(resource?.body ?? "", {
        headers: {
          "Content-Type": resource?.type ?? "image/png",
          ...(path === "/offline-logger"
            ? { "X-PokerIQ-Public-Shell": "1" }
            : {}),
        },
      });
    },
  });

  const install = callbacks.get("install");
  expect(install).toBeDefined();
  await new Promise<void>((resolve, reject) => {
    install?.({ waitUntil: (task) => void task.then(resolve, reject) });
  });
  expect(stored).toEqual(
    new Set([
      ...resources.keys(),
      "/pwa/icon-192.png",
      "/pwa/icon-512.png",
      "/pwa/maskable-512.png",
      "/pwa/apple-touch.png",
    ]),
  );
});
