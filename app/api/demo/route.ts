import { createDemoHandler } from '../../../server/http/demo.ts';
import { adaptNodeHandler } from '../../../server/http/next.ts';
import { getDemo } from '../../../server/http/stores.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Handler = ReturnType<typeof adaptNodeHandler>;
let cached: Handler | undefined;

function handler(request: Request) {
  cached ??= adaptNodeHandler(createDemoHandler(getDemo()));
  return cached(request);
}

export const POST = handler;
export const GET = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
