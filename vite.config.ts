import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Public client configuration only. Never bake secrets into VITE_* settings.
 * The tenant/Core API does not implement the developer portal's auth contract.
 */
export default defineConfig(({ command, mode }) => {
  const settings = loadEnv(mode, process.cwd(), "VITE_");
  // The production API origin is public and fixed. Preview builds can safely
  // use it when Cloudflare does not expose production build variables to PRs.
  const configured = (settings.VITE_API_BASE_URL || (mode === "production"
    ? "https://api.developers.pesaguard.co.ke" : "")).trim();
  let origin = "";
  if (command === "build" && !["production", "staging", "fixture"].includes(mode)) {
    throw new Error("Use the production, staging, or fixture build mode explicitly.");
  }
  if (configured) {
    const url = new URL(configured);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/"
        || (url.protocol !== "https:" && !(loopback && url.protocol === "http:" && mode !== "production" && mode !== "staging"))) {
      throw new Error("VITE_API_BASE_URL must be a bare backend HTTPS origin. Local HTTP is allowed only outside production.");
    }
    if (mode === "production" && url.origin !== "https://api.developers.pesaguard.co.ke") {
      throw new Error("Production must use https://api.developers.pesaguard.co.ke, the dedicated developer backend.");
    }
    if (mode === "staging" && url.origin !== "https://api.developers.staging.pesaguard.co.ke") {
      throw new Error("Staging must use https://api.developers.staging.pesaguard.co.ke.");
    }
    if (command === "build" && mode === "fixture" && !loopback) {
      throw new Error("Fixture builds may only use a loopback API.");
    }
    origin = url.origin;
  }
  if (command === "build" && !origin) {
    throw new Error("Set VITE_API_BASE_URL to the dedicated developer backend origin before building.");
  }

  return {
    plugins: [react()],
    define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify(origin) },
    build: { outDir: mode === "staging" ? "dist-staging" : mode === "fixture" ? "dist-fixture" : "dist" },
    server: { host: "127.0.0.1" },
  };
});
