import { randomBytes, createHash } from 'node:crypto';
import { openLinks } from './server/links.ts';
import { defineConfig, type ViteDevServer, type PreviewServer } from "vite";
import { existsSync, mkdirSync } from "node:fs";
import { openDemo, Conflict } from "./server/demo.ts";
import { action } from "./server/actions.ts";

function install(server: ViteDevServer | PreviewServer) {
  mkdirSync(".data", { recursive: true });
  const links = openLinks(process.env.RETURN_PAIR_TEST ? ':memory:' : '.data/links.sqlite');
  server.httpServer?.once('close', links.close);
  server.middlewares.use('/api/links', async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST' || req.headers.origin !== `http://${req.headers.host}` ||
        req.headers['content-type'] !== 'application/json' || !/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host ?? '')) {
      res.statusCode = 403;
      return res.end('{}');
    }
    try {
      let body = '';
      for await (const part of req) {
        body += part;
        if (body.length > 8192) throw new Conflict('Request too large.');
      }
      const cmd = JSON.parse(body);
      const cookie = req.headers.cookie?.match(/(?:^|; *)rpBooking=([a-f0-9]{64})(?:;|$)/)?.[1];
      const token = cookie ?? randomBytes(32).toString('hex');
      if (!cookie) res.setHeader('Set-Cookie', `rpBooking=${token}; Path=/api/links; HttpOnly; SameSite=Strict; Max-Age=2592000`);
      const session = createHash('sha256').update(token).digest('hex');
      switch (cmd.action) {
        case 'list': return res.end(JSON.stringify(links.list(session)));
        case 'create': return res.end(JSON.stringify(links.create(session, cmd)));
        case 'view': return res.end(JSON.stringify(links.view(session, cmd.id)));
        case 'pair': return res.end(JSON.stringify(links.pair(session, cmd.id, cmd.destination)));
        case 'cancel': return res.end(JSON.stringify(links.cancel(session, cmd.id)));
        default: throw new Conflict('Unknown booking action.');
      }
    } catch (err) {
      res.statusCode = 409;
      res.end(JSON.stringify({ error: err instanceof Conflict ? err.message : 'Check your booking details and try again.' }));
    }
  });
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
  optimizeDeps: { include: ['buffer/', '@0xbow/privacy-pools-v2-sdk'] },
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
