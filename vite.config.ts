import { randomBytes } from 'node:crypto';
import { openAccounts } from './server/accounts.ts';
import { openLinks } from './server/links.ts';
import { defineConfig, type ViteDevServer, type PreviewServer } from 'vite';
import { existsSync, mkdirSync } from 'node:fs';
import { openDemo, Conflict } from './server/demo.ts';
import { action } from './server/actions.ts';

function install(server: ViteDevServer | PreviewServer) {
  mkdirSync('.data', { recursive: true });
  const links = openLinks(process.env.RETURN_PAIR_TEST ? ':memory:' : '.data/links.sqlite');
  server.httpServer?.once('close', links.close);
  const accounts = openAccounts(process.env.RETURN_PAIR_TEST ? ':memory:' : '.data/accounts.sqlite');
  server.httpServer?.once('close', accounts.close);
  server.middlewares.use('/api/links', async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.method !== 'POST' ||
      req.headers.origin !== `http://${req.headers.host}` ||
      req.headers['content-type'] !== 'application/json' ||
      !/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host ?? '')
    ) {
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
      const origin = `http://${req.headers.host}`;
      const cookie = req.headers.cookie?.match(/(?:^|; *)rpAccount=([a-f0-9]{64})(?:;|$)/)?.[1];
      const token = cookie ?? randomBytes(32).toString('hex');
      function setCookie(value: string) {
        res.setHeader(
          'Set-Cookie',
          `rpAccount=${value}; Path=/api/links; HttpOnly; SameSite=Strict; Max-Age=${value ? 86400 : 0}`,
        );
      }
      const send = (value: unknown) => res.end(JSON.stringify(value));
      const publicProfile = (p: { address: string; role: string } | null) =>
        p && { address: p.address, role: p.role };
      function requireRole(role: string) {
        const profile = accounts.profile(token, role);
        if (!profile || cmd.address !== profile.address) {
          res.statusCode = 401;
          throw new Conflict(`Sign in to your ${role} account again.`);
        }
        return profile.id;
      }
      switch (cmd.action) {
        case 'challenge':
          if (!cookie) setCookie(token);
          return send(accounts.challenge(token, origin, cmd));
        case 'verify': {
          const session = accounts.verify(token, origin, cmd);
          setCookie(session.token);
          return send(publicProfile(session.profile));
        }
        case 'logout':
          accounts.logout(token);
          setCookie('');
          return send(null);
        case 'profile':
          return send(
            publicProfile(accounts.profile(token, 'merchant') ?? accounts.profile(token, 'customer')),
          );
        case 'view':
          return send(
            links.view(
              accounts.profile(token, 'customer')?.id ?? accounts.profile(token, 'merchant')?.id ?? '',
              cmd.id,
            ),
          );
        case 'list':
          return send(links.list(requireRole('merchant')));
        case 'bookings':
          return send(links.bookings(requireRole('customer')));
        case 'create':
          return send(links.create(requireRole('merchant'), cmd));
        case 'pair':
          return send(links.pair(requireRole('customer'), cmd.id, cmd.destination));
        case 'cancel':
          return send(links.cancel(requireRole('merchant'), cmd.id));
        default:
          throw new Conflict('Unknown booking action.');
      }
    } catch (err) {
      if (res.statusCode !== 401) res.statusCode = 409;
      res.end(
        JSON.stringify({
          error: err instanceof Conflict ? err.message : 'Check your booking details and try again.',
        }),
      );
    }
  });
  const store = openDemo(process.env.RETURN_PAIR_TEST ? ':memory:' : '.data/demo.sqlite');
  server.httpServer?.once('close', () => store.close());
  server.middlewares.use('/api/demo', async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    if (
      req.method !== 'POST' ||
      req.headers.origin !== `http://${req.headers.host}` ||
      req.headers['content-type'] !== 'application/json'
    ) {
      res.statusCode = 403;
      return res.end(JSON.stringify({ error: 'Use the local demo page.' }));
    }
    try {
      let body = '';
      for await (const part of req) {
        body += part;
        if (body.length > 4096) throw new Conflict('Request too large.');
      }
      const cmd = JSON.parse(body);
      if (!cmd || typeof cmd.type !== 'string') throw new Conflict('Missing action.');
      res.end(JSON.stringify(action(store, cmd)));
    } catch (err) {
      res.statusCode = err instanceof Conflict ? 409 : 400;
      res.end(
        JSON.stringify({
          error: err instanceof Conflict ? err.message : 'Unable to process action. Refresh the order.',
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
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.data/**'],
    },
  },
  plugins: [
    {
      name: 'optional-tt-norms',
      transformIndexHtml() {
        const available = ['regular', 'semibold'].every((weight) =>
          existsSync(`public/fonts/tt-norms-pro-${weight}.woff2`),
        );
        return available
          ? [
              {
                tag: 'link',
                attrs: { rel: 'stylesheet', href: '/fonts/tt-norms.css' },
                injectTo: 'head',
              },
            ]
          : [];
      },
    },
    {
      name: 'local-bookings',
      configureServer: install,
      configurePreviewServer: install,
    },
  ],
});
