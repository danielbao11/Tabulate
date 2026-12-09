import { calculate, normalizeBill, InputError } from '../server/calculate.js';
import assets from 'tabulate:public-assets';

const missing = () => new InputError('Saved bill could not be found.', 404);
const stale = () => new InputError('This bill changed in another window. Reopen the saved bill before editing it again.', 409);
const maxBodyBytes = 2 * 1024 * 1024;
const cacheHeaders = {'Cache-Control': 'no-store'};

function json(value, status = 200, headers = {}) {
  return Response.json(value, {status, headers: {...cacheHeaders, ...headers}});
}

async function readBill(request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new InputError('Bill must be an object.');
  }
  if (Number(request.headers.get('content-length')) > maxBodyBytes) throw new InputError('This bill is too large to save.', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new InputError('The request must contain valid JSON.');
  const decoder = new TextDecoder();
  const text = [];
  let bytes = 0;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) {
        await reader.cancel();
        throw new InputError('This bill is too large to save.', 413);
      }
      text.push(decoder.decode(value, {stream: true}));
    }
  } finally {
    reader.releaseLock();
  }
  text.push(decoder.decode());
  try { return JSON.parse(text.join('')); }
  catch { throw new InputError('The request must contain valid JSON.'); }
}

function storedBill(row) {
  return {...JSON.parse(row.bill), id: row.id, createdAt: row.created_at, updatedAt: row.updated_at, version: row.version};
}

const fields = 'id, bill, created_at, updated_at, version';

async function api(request, env, path) {
  const method = request.method;
  if (path === '/api/health' && method === 'GET') return json({status:'ok', storage:'Cloudflare D1'});
  if (path === '/api/calculate' && method === 'POST') return json(calculate(await readBill(request)));
  const route = /^\/api\/bills(?:\/([^/]+))?$/.exec(path);
  if (!route) throw new InputError('This API endpoint does not exist.', 404);

  const owner = request.headers.get('oai-authenticated-user-id');
  if (!owner) throw new InputError('Sign in to use your saved receipts.', 401);
  const db = env.DB;
  const id = route[1];
  if (method === 'GET' && !id) {
    const {results} = await db.prepare('SELECT ' + fields + ' FROM receipts WHERE owner = ? ORDER BY updated_at DESC, id')
      .bind(owner).all();
    return json(results.map(storedBill));
  }
  if (method === 'GET' && id) {
    const row = await db.prepare('SELECT ' + fields + ' FROM receipts WHERE owner = ? AND id = ?').bind(owner, id).first();
    if (!row) throw missing();
    return json(storedBill(row));
  }
  if (method === 'POST' && !id) {
    const bill = normalizeBill(await readBill(request));
    const stamp = new Date().toISOString();
    const newId = crypto.randomUUID();
    await db.prepare('INSERT INTO receipts (id, owner, bill, created_at, updated_at, version) VALUES (?, ?, ?, ?, ?, 1)')
      .bind(newId, owner, JSON.stringify(bill), stamp, stamp).run();
    return json({...bill, id:newId, createdAt:stamp, updatedAt:stamp, version:1}, 201, {Location:'/api/bills/' + newId});
  }
  if (method === 'PUT' && id) {
    const body = await readBill(request);
    const bill = normalizeBill(body);
    const expected = body.version ?? null;
    if (expected !== null && (!Number.isSafeInteger(expected) || expected < 1)) {
      throw new InputError('Receipt version must be a positive whole number.');
    }
    const row = await db.prepare(
      'UPDATE receipts SET bill = ?, updated_at = ?, version = version + 1 ' +
      'WHERE owner = ? AND id = ? AND (? IS NULL OR version = ?) RETURNING ' + fields
    ).bind(JSON.stringify(bill), new Date().toISOString(), owner, id, expected, expected).first();
    if (row) return json(storedBill(row));
    const prior = await db.prepare('SELECT id FROM receipts WHERE owner = ? AND id = ?').bind(owner, id).first();
    throw prior ? stale() : missing();
  }
  if (method === 'DELETE' && id) {
    const result = await db.prepare('DELETE FROM receipts WHERE owner = ? AND id = ?').bind(owner, id).run();
    if (result.meta.changes === 0) throw missing();
    return new Response(null, {status:204, headers:cacheHeaders});
  }
  throw new InputError('This API endpoint does not exist.', 404);
}

function staticFile(path, method) {
  const entry = assets[path === '/' ? '/index.html' : path];
  if (!entry || !['GET', 'HEAD'].includes(method)) return new Response('Page not found.', {status:404});
  const [type, encoded] = entry;
  const body = method === 'HEAD' ? null : Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  return new Response(body, {headers:{'Content-Type':type, 'Cache-Control':'no-cache'}});
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path !== '/api' && !path.startsWith('/api/')) return staticFile(path, request.method);
    try { return await api(request, env, path.replace(/\/$/, '')); }
    catch (error) {
      if (error instanceof InputError) return json({error:error.message}, error.status);
      console.error('Tabulate receipt store request failed.');
      return json({error:'Could not access bill data. Please try again.'}, 500);
    }
  }
};
