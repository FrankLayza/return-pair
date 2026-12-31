import { openAccounts } from './server/accounts.ts';
import { openLinks } from './server/links.ts';
import { defineConfig, type ViteDevServer, type PreviewServer } from 'vite';
import { existsSync, mkdirSync } from 'node:fs';
import { openDemo } from './server/demo.ts';
import { createLinksHandler } from './server/http/links.ts';
import { createDemoHandler } from './server/http/demo.ts';

function install(server: ViteDevServer | PreviewServer) {
  mkdirSync('.data', { recursive: true });
  const links = openLinks(process.env.RETURN_PAIR_TEST ? ':memory:' : '.data/links.sqlite');
  server.httpServer?.once('close', links.close);
  const accounts = openAccounts(process.env.RETURN_PAIR_TEST ? ':memory:' : '.data/accounts.sqlite');
  server.httpServer?.once('close', accounts.close);
  server.middlewares.use('/api/links', createLinksHandler(accounts, links));
  const store = openDemo(process.env.RETURN_PAIR_TEST ? ':memory:' : '.data/demo.sqlite');
  server.httpServer?.once('close', () => store.close());
  server.middlewares.use('/api/demo', createDemoHandler(store));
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
