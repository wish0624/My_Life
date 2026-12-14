import { validate, write } from './records';
import { emptyHome } from '../src/storage/inventory';

type Env = { DB: D1Database; BUCKET: R2Bucket; ASSETS: Fetcher };
const maxBytes = 4 * 1024 * 1024;
const maxDocument = 1_500_000;
const imagePath = '/api/images/';
const headers = {
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
};
const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
const error = (message: string, status: number) => json({ message }, status);

async function digest(bytes: ArrayBuffer | Uint8Array) {
  const result = await crypto.subtle.digest('SHA-256', bytes as ArrayBuffer);
  return Array.from(new Uint8Array(result), n => n.toString(16).padStart(2, '0')).join('');
}

async function readBytes(req: Request, limit: number) {
  if (Number(req.headers.get('content-length')) > limit || !req.body) return null;
  const reader = req.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > limit) { await reader.cancel(); return null; }
    parts.push(chunk.value);
  }
  if (!size) return null;
  const bytes = new Uint8Array(size);
  let start = 0;
  for (const part of parts) { bytes.set(part, start); start += part.length; }
  return bytes;
}

function imageType(bytes: Uint8Array) {
  if (bytes.length < 24) return;
  const tag = (off: number, length: number) => String.fromCharCode(...bytes.slice(off, off + length));
  if (tag(0, 4) === 'RIFF' && tag(8, 7) === 'WEBPVP8') return 'image/webp';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 && bytes.at(-2) === 255 && bytes.at(-1) === 217) return 'image/jpeg';
  if (tag(0, 8) === '\x89PNG\r\n\x1a\n' && tag(12, 4) === 'IHDR') return 'image/png';
}

async function upload(req: Request, env: Env, owner: string) {
  const bytes = await readBytes(req, maxBytes);
  if (!bytes) return error('压缩后的照片不得超过 4 MB。', 413);
  const type = imageType(bytes);
  if (!type || type !== req.headers.get('content-type')) return error('请选择 JPEG、WebP 或 PNG 照片。', 415);
  const hash = await digest(bytes);
  const ready = () => json({ url: imagePath + hash }, 201);
  const renew = async () => (await env.DB.prepare('UPDATE images SET created=? WHERE owner=? AND hash=?')
    .bind(Date.now(), owner, hash).run()).meta.changes;
  if (await renew()) return ready();

  // Publish a reference only after R2 has accepted the bytes. Unique object keys prevent
  // a delayed garbage collection job from deleting a new upload of the same content.
  const objectKey = crypto.randomUUID();
  const key = owner + '/' + objectKey;
  await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: type } });
  const saved = await env.DB.prepare(`INSERT OR IGNORE INTO images(owner, hash, object_key, bytes, created)
    SELECT ?,?,?,?,? WHERE (SELECT COALESCE(SUM(bytes),0) FROM images WHERE owner=?) + ? <= ?`)
    .bind(owner, hash, objectKey, bytes.length, Date.now(), owner, bytes.length, 512 * 1024 * 1024).run();
  if (!saved.meta.changes) {
    await env.BUCKET.delete(key);
    if (!(await renew())) return error('账号的图片空间已满，请先整理照片。', 413);
  }
  return ready();
}

// D1 deletes only stale, unreferenced objects. Active records, trash and the rollback snapshot all protect photos.
async function collect(env: Env, owner: string) {
  const stale = await env.DB.prepare(`DELETE FROM images WHERE owner=? AND hash IN (
    SELECT hash FROM images i WHERE i.owner=? AND created<? AND NOT EXISTS
    (SELECT 1 FROM documents d WHERE d.owner=i.owner AND instr(d.data,i.hash)>0) LIMIT 20
  ) RETURNING hash, object_key`).bind(owner, owner, Date.now() - 86400000).all<{hash: string; object_key: string}>();
  if (stale.results.length) await env.BUCKET.delete(stale.results.map(row => owner + '/' + (row.object_key || row.hash)));
}

async function session(env: Env, owner: string, email: string) {
  const rows = await env.DB.prepare(`SELECT kind,revision,updated,CASE WHEN kind='profile' THEN data END AS profile
    FROM documents WHERE owner=?`).bind(owner).all<{ kind: string; revision: number; updated: number; profile: string | null }>();
  const profile = rows.results.find(row => row.kind === 'profile');
  return json({
    owner, email, profile: profile?.profile ? JSON.parse(profile.profile) : null,
    revisions: Object.fromEntries(rows.results.map(r => [r.kind, r.revision])),
    backupDate: rows.results.find(r => r.kind === 'rollback')?.updated,
  });
}

async function documentRoute(req: Request, env: Env, ctx: ExecutionContext, owner: string, kind: string) {
  const db = env.DB;
  if (req.method === 'GET') {
    const row = await db.prepare('SELECT revision,data,updated FROM documents WHERE owner=? AND kind=?')
      .bind(owner, kind).first<{ revision: number; data: string; updated: number }>();
    return json(row ? { ...row, data: JSON.parse(row.data) } : { revision: 0, data: null });
  }
  if (req.method !== 'PUT' || kind === 'rollback') return error('此操作不可用。', 405);
  const bytes = await readBytes(req, maxDocument + 512);
  if (!bytes) return error('记录太大或为空，尚未保存。请先导出备份。', 413);
  let payload;
  let parsed;
  try {
    payload = write.parse(JSON.parse(new TextDecoder().decode(bytes)));
    parsed = validate(kind, payload.data, payload.revision);
  } catch { return error('资料格式有误，请检查内容后再试。', 422); }
  const { revision, snapshot } = payload;
  const { data, photos } = parsed;
  const encoded = JSON.stringify(data);
  if (new TextEncoder().encode(encoded).length > maxDocument) return error('记录超出容量，请先导出备份。', 413);
  if (photos.length) {
    const hashes = [...new Set(photos.map(url => url.slice(imagePath.length)))];
    // Renew old references before checking them, so collection cannot race with the document save.
    const params = JSON.stringify(hashes);
    const [, counts] = await db.batch<{ total: number }>([
      db.prepare(`UPDATE images SET created=? WHERE owner=? AND created<? AND hash IN (SELECT value FROM json_each(?))`)
        .bind(Date.now(), owner, Date.now() - 43200000, params),
      db.prepare(`SELECT count(*) AS total FROM images WHERE owner=? AND hash IN (SELECT value FROM json_each(?))`)
        .bind(owner, params),
    ]);
    if (counts.results[0].total !== hashes.length) return error('照片不存在，请重新上传。', 422);
  }
  const now = Date.now();
  const operations: D1PreparedStatement[] = [];
  if (snapshot && kind === 'home' && revision === 0) {
    operations.push(db.prepare(`INSERT OR IGNORE INTO documents(owner,kind,revision,data,updated)
      SELECT ?,'rollback',0,?,? WHERE NOT EXISTS (SELECT 1 FROM documents WHERE owner=? AND kind='home')`)
      .bind(owner, JSON.stringify(emptyHome()), now, owner));
  } else if (snapshot && kind === 'home') {
    operations.push(db.prepare(`INSERT INTO documents(owner,kind,revision,data,updated)
      SELECT owner,'rollback',revision,data,? FROM documents WHERE owner=? AND kind='home' AND revision=?
      ON CONFLICT(owner,kind) DO UPDATE SET data=excluded.data, revision=excluded.revision, updated=excluded.updated`)
      .bind(now, owner, revision));
  }
  // An absent document can only be created with revision zero. The compare and write are atomic.
  operations.push(revision === 0
    ? db.prepare('INSERT OR IGNORE INTO documents(owner,kind,revision,data,updated) VALUES(?,?,1,?,?)').bind(owner, kind, encoded, now)
    : db.prepare('UPDATE documents SET revision=revision+1,data=?,updated=? WHERE owner=? AND kind=? AND revision=?')
      .bind(encoded, now, owner, kind, revision));
  const saved = (await db.batch(operations)).at(-1)!;
  if (!saved.meta.changes) return error('另一台设备已保存了新版本。请核对最新记录，再提交本次修改。', 409);
  if (kind !== 'profile') ctx.waitUntil(collect(env, owner));
  return json({ revision: revision + 1, updated: now });
}

// Trust only the identity supplied by the private Sites gateway. Never expose this Worker directly
// to an origin that forwards client-provided oai-authenticated-* headers.
async function api(req: Request, env: Env, ctx: ExecutionContext, url: URL) {
  const userId = req.headers.get('oai-authenticated-user-id');
  const email = req.headers.get('oai-authenticated-user-email');
  if (!userId || !email) return error('请登录已获邀请的账号。', 401);
  const owner = await digest(new TextEncoder().encode(userId));
  if (req.headers.get('sec-fetch-site') === 'cross-site') return error('请在 MyLife 内操作。', 403);
  if (url.pathname === '/api/session' && req.method === 'GET') return session(env, owner, email);
  if (req.method === 'GET' && /^\/api\/images\/[a-f0-9]{64}$/.test(url.pathname)) {
    const hash = url.pathname.slice(imagePath.length);
    const row = await env.DB.prepare('SELECT object_key FROM images WHERE owner=? AND hash=?')
      .bind(owner, hash).first<{ object_key: string }>();
    if (!row) return error('照片不存在。', 404);
    const object = await env.BUCKET.get(owner + '/' + (row.object_key || hash));
    if (!object) return error('照片不存在。', 404);
    return new Response(object.body, { headers: { ...headers, 'Content-Type': object.httpMetadata?.contentType ?? 'application/octet-stream',
      'Content-Security-Policy': "default-src 'none'; sandbox" } });
  }
  if (req.headers.get('x-mylife-owner') !== owner) return error('当前账号已切换，请重新进入。', 401);
  if (req.method !== 'GET' && req.headers.get('origin') !== url.origin) return error('请从当前站点提交。', 403);
  if (url.pathname === '/api/images' && req.method === 'POST') return upload(req, env, owner);
  const match = /^\/api\/documents\/(profile|home|wardrobe|rollback)$/.exec(url.pathname);
  if (match) return documentRoute(req, env, ctx, owner, match[1]);
  return error('找不到请求的内容。', 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try { return await api(request, env, ctx, url); }
      catch { return error('同步服务暂时不可用，请稍后重试。', 503); }
    }
    if (/^\/design-preview(?:\/core)?\/?$/.test(url.pathname)) url.pathname = '/';
    return env.ASSETS.fetch(new Request(url, request));
  },
} satisfies ExportedHandler<Env>;
