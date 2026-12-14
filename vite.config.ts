import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const isFigma = Boolean(process.env.FIGMA);

export default defineConfig({
  plugins: [react()],
  // Relative paths support GitHub Pages project sites (username.github.io/repository/).
  base: "./",
  publicDir: "public",
  server: isFigma
    ? {
        port: Number(process.env.PORT),
        host: process.env.FIGMA_DEV_SERVER_HOST || "0.0.0.0",
        strictPort: true,
      }
    : undefined,
});
