import { defineConfig } from "vitest/config";
import svgr from "vite-plugin-svgr";
import { resolve } from "node:path";

export default defineConfig({
  base: "./",
  publicDir: "../public",
  plugins: [svgr()],
  esbuild: { jsx: "automatic" },
  server: { fs: { allow: [import.meta.dirname, resolve(import.meta.dirname, "../platform/shared"), resolve(import.meta.dirname, "../public")] }, port: 3000, proxy: { "/api": "http://localhost:3001" } },
  build: {
    outDir: resolve(import.meta.dirname, process.env.BUILD_PATH === "app-build" ? "../app-build" : "../build"),
    emptyOutDir: true,
    target: "es2022",
    modulePreload: false,
    rollupOptions: {
      output: {
        hashCharacters: "hex",
        entryFileNames: "assets/main-[hash].js",
        chunkFileNames: "assets/chunk-[hash].js",
      },
    },
  },
  test: { environment: "jsdom", globals: true, setupFiles: "./setupTests.ts" },
});
