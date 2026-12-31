import type { IncomingMessage, ServerResponse } from 'node:http';
import { Conflict, type openDemo } from '../demo.ts';
import { action } from '../actions.ts';

type Store = ReturnType<typeof openDemo>;

export function createDemoHandler(store: Store) {
  return async function demoHandler(req: IncomingMessage, res: ServerResponse) {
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
  };
}
