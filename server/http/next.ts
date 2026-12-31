import { Readable } from 'node:stream';
import type { IncomingMessage, ServerResponse } from 'node:http';

type NodeHandler = (req: IncomingMessage, res: ServerResponse) => Promise<unknown>;

/**
 * Bridge a Node-style (req, res) handler to a Next.js Route Handler.
 * The handler owns all validation and response semantics; this adapter only
 * translates transports so Vite and Next cannot drift.
 */
export function adaptNodeHandler(handler: NodeHandler) {
  return async (request: Request) => {
    const body = await request.text();
    const headers: Record<string, string> = {};
    request.headers.forEach((value, key) => {
      headers[key] = value;
    });
    const req = Readable.from(body ? [Buffer.from(body)] : []) as unknown as IncomingMessage;
    Object.assign(req, { method: request.method, headers });

    const resHeaders = new Headers();
    let resBody = '';
    const res = {
      statusCode: 200,
      setHeader(name: string, value: string) {
        resHeaders.set(name, value);
      },
      getHeader(name: string) {
        return resHeaders.get(name) ?? undefined;
      },
      end(chunk?: string | Buffer) {
        if (chunk) resBody += chunk.toString();
        return res as unknown as ServerResponse;
      },
    };

    await handler(req, res as unknown as ServerResponse);
    return new Response(resBody, { status: res.statusCode, headers: resHeaders });
  };
}
