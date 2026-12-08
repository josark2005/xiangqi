import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // relative assets: works on Vercel/Cloudflare at the root and on GitHub Pages under /<repo>/
  base: "./",
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    watch: {
      ignored: ["**/.ego-profile/**", "**/.ego-data/**", "**/.ego-state/**", "**/.pnpm-store/**", "**/.cache/**", "**/.data/**"],
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/**/*.spec.ts"],
  },
});
