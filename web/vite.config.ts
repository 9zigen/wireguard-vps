import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "./src") } },
  server: {
    // `npm run dev` proxies the API to a running `wgdash serve`
    proxy: { "/api": process.env.WGDASH_API ?? "http://127.0.0.1:8080" },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        // Libraries change far less often than the app: in their own files they stay cached in
        // the browser across wgdash updates, which then only re-download the app's code.
        manualChunks(id: string) {
          if (!id.includes("node_modules")) return
          if (id.includes("qrcode")) return // only needed when a QR code is shown: keep it lazy
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react"
          if (/node_modules\/(@radix-ui|radix-ui|@floating-ui)\//.test(id)) return "ui"
          return "vendor"
        },
      },
    },
  },
})
