import assert from 'node:assert/strict';
import { Miniflare } from 'miniflare';
import { readFile, readdir } from 'node:fs/promises';

// Only used in an isolated local test Worker. The deployed app relies on the managed Sites gateway.
export async function cloudFixture({ assets = false } = {}) {
  const mf = new Miniflare({
    modules: true, scriptPath: './dist/server/index.js', compatibilityDate: '2026-03-25',
    assets: assets ? {
      directory: './dist/client', binding: 'ASSETS',
      routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
    } : undefined,
    d1Databases: ['DB'], r2Buckets: ['BUCKET'], host: '127.0.0.1', port: 0,
    outboundService: () => new Response(null, { status: 403 }),
  });
  try {
    const db = await mf.getD1Database('DB');
    for (const file of (await readdir('drizzle')).filter(f => f.endsWith('.sql')).sort()) {
      const sql = await readFile('drizzle/' + file, 'utf8');
      await db.batch(sql.split('--> statement-breakpoint').filter(x => x.trim()).map(statement => db.prepare(statement)));
    }
  } catch (e) { await mf.dispose(); throw e; }
  return mf;
}

export function identity(id) {
  return id ? { 'oai-authenticated-user-id': id, 'oai-authenticated-user-email': id + '@example.org' } : {};
}

// Simulate only the trusted identity boundary. Static assets, API, D1 and R2 use the built Worker.
export async function attachGateway(ctx, worker, origin, state) {
  await ctx.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    assert.equal(url.origin, origin);
    if (state.offline && url.pathname.startsWith('/api/')) return route.abort('internetdisconnected');
    if (state.revoked && url.pathname.startsWith('/api/')) return route.fulfill({ status: 403, body: 'Access denied' });
    const headers = { ...req.headers(), ...identity(state.name) };
    delete headers['content-length'];
    const result = await worker.dispatchFetch(req.url(), {
      method: req.method(), headers, body: req.postDataBuffer() || undefined,
    });
    const body = Buffer.from(await result.arrayBuffer());
    const reply = Object.fromEntries(result.headers);
    delete reply['content-encoding']; delete reply['content-length'];
    return route.fulfill({ status: result.status, headers: reply, body });
  });
}
