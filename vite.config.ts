import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Public client configuration only. Never bake secrets into VITE_* settings.
 * The tenant/Core API does not implement the developer portal's auth contract.
 */
export default defineConfig(({ command, mode }) => {
  const settings = loadEnv(mode, process.cwd(), "VITE_");
  const configured = (settings.VITE_API_BASE_URL ?? "").trim();
  let origin = "";
  if (configured) {
    const url = new URL(configured);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/"
        || (url.protocol !== "https:" && !(loopback && url.protocol === "http:" && mode !== "production"))) {
      throw new Error("VITE_API_BASE_URL must be a bare backend HTTPS origin. Local HTTP is allowed only outside production.");
    }
    if (mode === "production" && (loopback || url.hostname === "api.pesaguard.co.ke"
        || url.hostname === "developers.pesaguard.co.ke")) {
      throw new Error("Use the dedicated developer backend origin, not the frontend, localhost, or tenant/Core API.");
    }
    origin = url.origin;
  }
  if (command === "build" && !origin) {
    throw new Error("Set VITE_API_BASE_URL to the dedicated developer backend origin before building.");
  }

  return {
    plugins: [react()],
    define: { "import.meta.env.VITE_API_BASE_URL": JSON.stringify(origin) },
    server: { host: "0.0.0.0" },
  };
});
