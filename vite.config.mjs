import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ command }) => {
  const isDev = command === "serve";

  const csp = isDev
    ? [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' http://127.0.0.1:5173",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data: https://fonts.gstatic.com",
        "connect-src 'self' http://127.0.0.1:5173 ws://127.0.0.1:5173 https:",
        "object-src 'none'",
        "base-uri 'self'",
      ].join("; ")
    : [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "img-src 'self' data: blob: https:",
        "font-src 'self' data: https://fonts.gstatic.com",
        "connect-src 'self' https:",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join("; ");

  return {
    plugins: [
      react(),
      tailwindcss(),

      {
        name: "corestat-csp",

        transformIndexHtml() {
          return [
            {
              tag: "meta",
              attrs: {
                "http-equiv": "Content-Security-Policy",
                content: csp,
              },
              injectTo: "head",
            },
          ];
        },
      },
    ],

    base: "./",

    server: {
      host: "127.0.0.1",
      port: 5173,
      strictPort: true,
    },

    build: {
      outDir: "dist",
      emptyOutDir: true,
    },
  };
});
