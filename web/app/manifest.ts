import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cursor",
    short_name: "Cursor",
    description: "Локальний чат і термінал",
    start_url: "/",
    display: "standalone",
    background_color: "#171717",
    theme_color: "#171717",
    lang: "uk",
    icons: [
      { src: "/cursor-icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/cursor-icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
