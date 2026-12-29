import { defineConfig, type ViteDevServer, type PreviewServer } from "vite";
import { existsSync, mkdirSync } from "node:fs";
import { openDemo, Conflict } from "./server/demo.ts";
import { action } from "./server/actions.ts";

function install(server: ViteDevServer | PreviewServer) {
  mkdirSync(".data", { recursive: true });
  const store = openDemo(
    process.env.RETURN_PAIR_TEST ? ":memory:" : ".data/demo.sqlite",
  );
  server.httpServer?.once("close", () => store.close());
  server.middlewares.use("/api/demo", async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    if (
      req.method !== "POST" ||
      req.headers.origin !== `http://${req.headers.host}` ||
      req.headers["content-type"] !== "application/json"
    ) {
      res.statusCode = 403;
      return res.end(JSON.stringify({ error: "Use the local demo page." }));
    }
    try {
      let body = "";
      for await (const part of req) {
        body += part;
        if (body.length > 4096) throw new Conflict("Request too large.");
      }
      const cmd = JSON.parse(body);
      if (!cmd || typeof cmd.type !== "string")
        throw new Conflict("Missing action.");
      res.end(JSON.stringify(action(store, cmd)));
    } catch (err) {
      res.statusCode = err instanceof Conflict ? 409 : 400;
      res.end(
        JSON.stringify({
          error:
            err instanceof Conflict
              ? err.message
              : "Unable to process action. Refresh the order.",
        }),
      );
    }
  });
}
export default defineConfig({
  server: {
    cors: false,
    fs: {
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.data/**"],
    },
  },
  plugins: [
    {
      name: "optional-tt-norms",
      transformIndexHtml() {
        const available = ["regular", "semibold"].every((weight) =>
          existsSync(`public/fonts/tt-norms-pro-${weight}.woff2`),
        );
        return available
          ? [
              {
                tag: "link",
                attrs: { rel: "stylesheet", href: "/fonts/tt-norms.css" },
                injectTo: "head",
              },
            ]
          : [];
      },
    },
    {
      name: "local-bookings",
      configureServer: install,
      configurePreviewServer: install,
    },
  ],
});
