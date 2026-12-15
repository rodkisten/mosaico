import { fileURLToPath } from "node:url";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwind from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import rsc from "@vitejs/plugin-rsc";
import { defineConfig } from "vite";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  preview: { allowedHosts: ["machine-4173.migos.club"] },
  plugins: [
    tailwind(),
    cloudflare({
      viteEnvironment: { name: "ssr", childEnvironments: ["rsc"] },
    }),
    tanstackStart({ rsc: { enabled: true } }),
    rsc(),
    react(),
  ],
  environments: { rsc: { build: { outDir: "dist/server/rsc" } } },
});
