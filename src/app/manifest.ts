import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "PokerIQ",
    short_name: "PokerIQ",
    description:
      "Private post-session poker study and completed-hand recording.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#10151d",
    theme_color: "#10151d",
    icons: [
      {
        src: "/pwa/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/pwa/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      { name: "Live Poker", url: "/live-poker" },
      { name: "Offline Logger", url: "/offline-logger" },
    ],
  };
}
