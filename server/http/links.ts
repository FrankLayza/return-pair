import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import type { openAccounts } from '../accounts.ts';
import type { openLinks } from '../links.ts';
import { Conflict } from '../demo.ts';

type Accounts = ReturnType<typeof openAccounts>;
type Links = ReturnType<typeof openLinks>;

export function createLinksHandler(accounts: Accounts, links: Links) {
  return async function linksHandler(req: IncomingMessage, res: ServerResponse) {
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
          return send(links.list(requireRole('merchant'), cmd));
        case 'overview':
          return send(links.overview(requireRole('merchant')));
        case 'detail':
          return send(links.detail(requireRole('merchant'), cmd.id));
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
  };
}
