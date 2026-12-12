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
  build: {
    rollupOptions: {
      output: {
        // Vite 8 (rolldown) only supports the function form of manualChunks, not the
        // Rollup object form, so split the big vendors by module id.
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("/reka-ui/") || id.includes("/@reka-ui/")) return "vendor-reka";
          if (id.includes("/vue/") || id.includes("/@vue/") || id.includes("/pinia/")) return "vendor-vue";
        },
      },
    },
  },
  server: {
    watch: {
      ignored: [
        "**/.ego-profile/**",
        "**/.ego-data/**",
        "**/.ego-state/**",
        "**/.pnpm-store/**",
        "**/.cache/**",
        "**/.data/**",
      ],
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/**/*.spec.ts"],
  },
});
