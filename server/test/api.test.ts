import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongoClient } from 'mongodb';
import { fileURLToPath } from 'node:url';
import { createApp, LIFETIME_MS, MAX_ACTIVE_LINKS_PER_IP, MAX_HTML_CHARACTERS } from '../src/app.js';

let mongo: MongoMemoryServer;
let client: MongoClient;
let app: Awaited<ReturnType<typeof createApp>>;
let clock = Date.now();

before(async () => {
  mongo = await MongoMemoryServer.create({
    binary: { version: '8.3.16', downloadDir: fileURLToPath(new URL('../../node_modules/.cache/mongodb-memory-server/', import.meta.url)) },
    instance: { ip: '127.0.0.1', storageEngine: 'wiredTiger' },
  });
  client = await new MongoClient(mongo.getUri()).connect();
  app = await createApp(client.db('html_drop_tests'), { logger: false, rateLimit: false, now: () => clock });
});

beforeEach(async () => {
  clock = Date.now();
  await client.db('html_drop_tests').collection('previews').deleteMany({});
});

after(async () => { await app?.close(); await client?.close(); await mongo?.stop(); });

test('new preview is protected, persists HTML, exposes metadata only, and expires after 24 hours', async () => {
  const response = await app.inject({ method: 'POST', url: '/api/previews', payload: { password: 'test-password-123', title: 'Trang thử', html: '<h1>Xin chào</h1><script>window.test=1</script>' } });
  assert.equal(response.statusCode, 201);
  const info = response.json();
  assert.match(info.slug, /^[A-Za-z0-9_-]{5}$/);
  assert.equal(info.editorPath, '/e/' + info.slug);
  assert.equal(info.protected, true);
  assert.ok(Array.isArray(info.localOrigins));
  assert.equal(info.html, undefined);
  assert.equal(info.passwordHash, undefined);
  assert.equal(info.creatorIp, undefined);
  assert.equal(info.creatorSlot, undefined);
  assert.equal(Date.parse(info.expiresAt) - Date.parse(info.createdAt), LIFETIME_MS);
  const stored = await client.db('html_drop_tests').collection('previews').findOne({ slug: info.slug });
  assert.equal(stored?.html, '<h1>Xin chào</h1><script>window.test=1</script>');
  const metadata = await app.inject(`/api/previews/${info.slug}`);
  assert.equal(metadata.json().html, undefined);
  assert.equal(metadata.json().title, 'HTML Viewer');
  const opened = await app.inject({ method: 'POST', url: `/api/previews/${info.slug}/open`, payload: { password: 'test-password-123' } });
  assert.equal(opened.statusCode, 200);
  assert.equal(opened.json().html, stored?.html);
  assert.equal(opened.headers['cache-control'], 'no-store');
  assert.equal(opened.headers['x-content-type-options'], 'nosniff');
});

test('protected preview hashes the password and never releases HTML before correct authentication', async () => {
  const created = await app.inject({ method: 'POST', url: '/api/previews', payload: { html: '<p>Riêng tư</p>', password: 'password-123456789' } });
  const info = created.json();
  assert.equal(info.protected, true);
  const stored = await client.db('html_drop_tests').collection('previews').findOne({ slug: info.slug });
  assert.notEqual(stored?.passwordHash, 'password-123456789');
  assert.equal(created.body.includes('password-123456789'), false);
  for (const payload of [{}, { password: 'wrong' }]) {
    const response = await app.inject({ method: 'POST', url: `/api/previews/${info.slug}/open`, payload });
    assert.equal(response.statusCode, 401);
    assert.equal(response.json().html, undefined);
    assert.equal(response.body.includes('Riêng tư'), false);
  }
  const opened = await app.inject({ method: 'POST', url: `/api/previews/${info.slug}/open`, payload: { password: 'password-123456789' } });
  assert.equal(opened.statusCode, 200);
  assert.equal(opened.json().html, '<p>Riêng tư</p>');
  assert.equal(opened.json().passwordHash, undefined);
});

test('link becomes inaccessible exactly at expiry even while MongoDB still holds the document', async () => {
  const created = await app.inject({ method: 'POST', url: '/api/previews', payload: { html: '<p>Temporary</p>', password: 'test-password-123' } });
  const { slug, expiresAt } = created.json();
  clock = Date.parse(expiresAt);
  try {
    assert.ok(await client.db('html_drop_tests').collection('previews').findOne({ slug }));
    assert.equal((await app.inject(`/api/previews/${slug}`)).statusCode, 404);
    assert.equal((await app.inject({ method: 'POST', url: `/api/previews/${slug}/open`, payload: {} })).statusCode, 404);
  } finally { clock = Date.now(); }
});

test('validates input, rejects blank HTML, short passwords, injection objects and oversized UTF-8', async () => {
  for (const payload of [{ html: '   ' }, { html: '<p>x</p>', password: '123' }, { html: { $ne: null } }, { html: '<p>x</p>', title: { $ne: null } }, { html: '<p>x</p>', extra: true }]) {
    assert.equal((await app.inject({ method: 'POST', url: '/api/previews', payload: { password: 'test-password-123', ...payload } })).statusCode, 400);
  }
  const large = await app.inject({ method: 'POST', url: '/api/previews', payload: { html: 'あ'.repeat(400000), password: 'test-password-123' } });
  assert.equal(large.statusCode, 413);
  assert.equal((await app.inject('/api/previews/not-valid')).statusCode, 400);
  assert.equal((await app.inject('/api/previews/0000000000000000')).statusCode, 404);
});

test('database has unique slugs and TTL cleanup index', async () => {
  const indexes = await client.db('html_drop_tests').collection('previews').indexes();
  assert.ok(indexes.some(index => index.key.slug === 1 && index.unique));
  assert.ok(indexes.some(index => index.key.expiresAt === 1 && index.expireAfterSeconds === 0));
  const health = await app.inject('/api/health');
  assert.equal(health.statusCode, 200);
  assert.equal(health.json().database, 'connected');
});

test('limits attempts to open protected content', async () => {
  const limited = await createApp(client.db('html_drop_tests'), { logger: false });
  try {
    let result;
    for (let i = 0; i < 16; i++) result = await limited.inject({ method: 'POST', url: '/api/previews/0000000000000000/open', payload: {} });
    assert.equal(result?.statusCode, 429);
    assert.ok(result?.headers['retry-after']);
  } finally { await limited.close(); }
});

test('creation requires a valid password and missing/invalid passwords never insert a document', async () => {
  const collection = client.db('html_drop_tests').collection('previews');
  const count = await collection.countDocuments();
  for (const password of [undefined, '', '123', '    ', '12345', null, 1234, { $ne: null }, 'x'.repeat(129)]) {
    const response = await app.inject({ method: 'POST', url: '/api/previews', payload: { html: '<h1>Private</h1>', ...(password === undefined ? {} : { password }) } });
    assert.equal(response.statusCode, 400);
  }
  assert.equal(await collection.countDocuments(), count);
  const response = await app.inject({ method: 'POST', url: '/api/previews', payload: { html: '<title>Automatic title</title><h1>Private</h1>', password: 'abc123' } });
  assert.equal(response.statusCode, 201);
  const info = response.json();
  assert.equal(info.protected, true);
  assert.equal(info.title, 'Automatic title');
  const stored = await collection.findOne({ slug: info.slug });
  assert.ok(stored?.passwordHash);
  assert.equal(stored?.password, undefined);
  assert.notEqual(stored?.passwordHash, 'abc123');
  const denied = await app.inject({ method: 'POST', url: '/api/previews/' + info.slug + '/open', payload: {} });
  assert.equal(denied.statusCode, 401);
  assert.equal(denied.json().html, undefined);
});


test('each IP has at most three active links and another IP has its own quota', async () => {
  const payload = { html: '<h1>Quota</h1>', password: 'quota-password-123' };
  for (let i = 0; i < MAX_ACTIVE_LINKS_PER_IP; i++) {
    assert.equal((await app.inject({ method: 'POST', url: '/api/previews', remoteAddress: '198.51.100.10', payload })).statusCode, 201);
  }
  const denied = await app.inject({ method: 'POST', url: '/api/previews', remoteAddress: '198.51.100.10', payload });
  assert.equal(denied.statusCode, 429);
  assert.equal(denied.json().code, 'ACTIVE_LINK_LIMIT');
  assert.ok(Number(denied.headers['retry-after']) > 0);
  const other = await app.inject({ method: 'POST', url: '/api/previews', remoteAddress: '198.51.100.11', payload });
  assert.equal(other.statusCode, 201);
  assert.match(other.json().slug, /^[A-Za-z0-9_-]{5}$/);
});

test('an expired link releases a slot immediately without waiting for TTL deletion', async () => {
  const payload = { html: '<p>Expires</p>', password: 'quota-password-123' };
  const created = [];
  for (let i = 0; i < 3; i++) created.push((await app.inject({ method: 'POST', url: '/api/previews', payload })).json());
  const collection = client.db('html_drop_tests').collection('previews');
  // The database's actual clock still sees this document as unexpired.
  await collection.updateOne({ slug: created[0].slug }, { $set: { expiresAt: new Date(clock + 60000) } });
  clock += 60000;
  assert.equal(await collection.countDocuments(), 3);
  const replacement = await app.inject({ method: 'POST', url: '/api/previews', payload });
  assert.equal(replacement.statusCode, 201);
  assert.equal(await collection.countDocuments(), 3);
  assert.equal((await app.inject('/api/previews/' + created[0].slug)).statusCode, 404);
  assert.equal((await app.inject('/api/previews/' + created[1].slug)).statusCode, 200);
});

test('concurrent requests across API instances cannot exceed three active links for an IP', async () => {
  const second = await createApp(client.db('html_drop_tests'), { logger: false, rateLimit: false, now: () => clock });
  try {
    const responses = await Promise.all(Array.from({ length: 12 }, (_, index) => (index % 2 ? app : second).inject({
      method: 'POST', url: '/api/previews', remoteAddress: '198.51.100.12', payload: { html: '<p>Concurrent</p>', password: 'quota-password-123' },
    })));
    assert.equal(responses.filter(response => response.statusCode === 201).length, 3);
    assert.equal(responses.filter(response => response.statusCode === 429 && response.json().code === 'ACTIVE_LINK_LIMIT').length, 9);
    assert.equal(await client.db('html_drop_tests').collection('previews').countDocuments({ creatorIp: '198.51.100.12' }), 3);
  } finally { await second.close(); }
});

test('quota survives API recreation and untrusted forwarding headers cannot bypass it', async () => {
  const payload = { html: '<p>Headers</p>', password: 'quota-password-123' };
  for (let i = 0; i < 3; i++) assert.equal((await app.inject({
    method: 'POST', url: '/api/previews', remoteAddress: '198.51.100.13', headers: { 'x-forwarded-for': '203.0.113.' + i }, payload,
  })).statusCode, 201);
  const restarted = await createApp(client.db('html_drop_tests'), { logger: false, rateLimit: false, now: () => clock });
  try {
    const denied = await restarted.inject({ method: 'POST', url: '/api/previews', remoteAddress: '198.51.100.13', headers: { 'x-forwarded-for': '203.0.113.99' }, payload });
    assert.equal(denied.statusCode, 429);
    assert.equal(denied.json().code, 'ACTIVE_LINK_LIMIT');
  } finally { await restarted.close(); }
});

test('a slug collision retries safely and does not consume an extra quota slot', async () => {
  const payload = { html: '<p>Collision</p>', password: 'quota-password-123' };
  const existing = (await app.inject({ method: 'POST', url: '/api/previews', remoteAddress: '198.51.100.14', payload })).json();
  const slugs = [existing.slug, 'AbCd1'];
  const collisionApp = await createApp(client.db('html_drop_tests'), { logger: false, rateLimit: false, now: () => clock, generateSlug: () => slugs.shift() ?? 'ZyXw9' });
  try {
    const created = await collisionApp.inject({ method: 'POST', url: '/api/previews', remoteAddress: '198.51.100.15', payload });
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().slug, 'AbCd1');
    assert.equal(await client.db('html_drop_tests').collection('previews').countDocuments({ creatorIp: '198.51.100.15' }), 1);
  } finally { await collisionApp.close(); }
});

test('legacy 10- and 16-character links remain readable', async () => {
  for (const slug of ['legacy1234', 'legacy1234567890']) {
    await client.db('html_drop_tests').collection('previews').insertOne({ slug, title: 'Legacy', html: '<p>Legacy</p>', passwordHash: null, createdAt: new Date(clock), expiresAt: new Date(clock + LIFETIME_MS) });
    const response = await app.inject({ method: 'POST', url: '/api/previews/' + slug + '/open', payload: {} });
    assert.equal(response.statusCode, 200);
    assert.equal(response.json().html, '<p>Legacy</p>');
  }
});

test('HTML allows both many lines and one long line within the byte limit', async () => {
  for (const html of ['x'.repeat(MAX_HTML_CHARACTERS), '<p>x</p>\n'.repeat(50000)]) {
    const response = await app.inject({ method: 'POST', url: '/api/previews', payload: { html, password: 'test-password-123' } });
    assert.equal(response.statusCode, 201);
  }
  const oversized = await app.inject({ method: 'POST', url: '/api/previews', payload: { html: 'x'.repeat(1024 * 1024 + 1), password: 'test-password-123' } });
  assert.ok(oversized.statusCode === 400 || oversized.statusCode === 413);
});


test('Unicode character cap and UTF-8 byte cap are independently enforced', async () => {
  const payload = { password: 'test-password-123' };
  const tooMany = await app.inject({ method: 'POST', url: '/api/previews', payload: { ...payload, html: 'x'.repeat(MAX_HTML_CHARACTERS + 1) } });
  assert.equal(tooMany.statusCode, 413);
  assert.equal(tooMany.json().message, 'HTML vượt giới hạn 500.000 ký tự.');
  const tooManyBytes = await app.inject({ method: 'POST', url: '/api/previews', payload: { ...payload, html: '😀'.repeat(300000) } });
  assert.equal(tooManyBytes.statusCode, 413);
  const unicode = await app.inject({ method: 'POST', url: '/api/previews', payload: { ...payload, html: '😀'.repeat(125000) } });
  assert.equal(unicode.statusCode, 201);
});

test('cross-site and opaque-origin writes are blocked before storing content', async () => {
  const payload = { html: '<h1>Cross site</h1>', password: 'test-password-123' };
  for (const headers of [
    { host: 'localhost:3001', origin: 'https://attacker.invalid' },
    { host: 'localhost:3001', origin: 'null' },
    { host: 'localhost:3001', 'sec-fetch-site': 'cross-site' },
  ]) {
    const response = await app.inject({ method: 'POST', url: '/api/previews', headers, payload });
    assert.equal(response.statusCode, 403);
  }
  assert.equal(await client.db('html_drop_tests').collection('previews').countDocuments(), 0);
  const allowed = await app.inject({ method: 'POST', url: '/api/previews', headers: { host: 'localhost:3001', origin: 'http://localhost:3001', 'sec-fetch-site': 'same-origin' }, payload });
  assert.equal(allowed.statusCode, 201);
});

test('JSON responses restrict embedding, sniffing and sensitive browser capabilities', async () => {
  const response = await app.inject('/api/health');
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['x-frame-options'], 'DENY');
  assert.equal(response.headers['cross-origin-resource-policy'], 'same-origin');
  assert.match(String(response.headers['content-security-policy']), /default-src 'none'/);
  assert.match(String(response.headers['permissions-policy']), /camera=\(\)/);
});

test('old password-protected links still open without exposing their title before authentication', async () => {
  const { hashPassword } = await import('../src/security.js');
  const slug = 'oldpw';
  await client.db('html_drop_tests').collection('previews').insertOne({ slug, title: 'Private title', html: '<h1>Old password</h1>', passwordHash: await hashPassword('1234'), createdAt: new Date(clock), expiresAt: new Date(clock + LIFETIME_MS) });
  assert.equal((await app.inject('/api/previews/' + slug)).json().title, 'HTML Viewer');
  const response = await app.inject({ method: 'POST', url: '/api/previews/' + slug + '/open', payload: { password: '1234' } });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().title, 'Private title');
});

test('password work is bounded under concurrent requests', async () => {
  const { hashPassword, verifyPassword } = await import('../src/security.js');
  const results = await Promise.allSettled(Array.from({ length: 32 }, () => hashPassword('test-password-123')));
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 16);
  assert.equal(results.filter(result => result.status === 'rejected' && result.reason.statusCode === 503).length, 16);
  assert.equal(await verifyPassword('anything', 'corrupt-hash'), false);
});


test('separate FE origin can preflight, create and open while other origins are rejected', async () => {
  const origin = 'https://viewer.example.com';
  const split = await createApp(client.db('html_drop_tests'), { logger: false, rateLimit: false, allowedOrigins: [origin] });
  try {
    const headers = { host: 'api.example.com', origin, 'sec-fetch-site': 'cross-site' };
    const preflight = await split.inject({ method: 'OPTIONS', url: '/api/previews', headers: { ...headers, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
    assert.equal(preflight.statusCode, 204);
    assert.equal(preflight.headers['access-control-allow-origin'], origin);
    assert.match(String(preflight.headers.vary), /Origin/);
    assert.equal(preflight.headers['access-control-allow-credentials'], undefined);
    const created = await split.inject({ method: 'POST', url: '/api/previews', headers, payload: { html: '<h1>Vercel FE</h1>', password: 'abc123' } });
    assert.equal(created.statusCode, 201);
    assert.equal(created.headers['access-control-allow-origin'], origin);
    const slug = created.json().slug;
    const opened = await split.inject({ method: 'POST', url: '/api/previews/' + slug + '/open', headers, payload: { password: 'abc123' } });
    assert.equal(opened.statusCode, 200);
    assert.equal(opened.json().html, '<h1>Vercel FE</h1>');
    assert.equal(opened.headers['access-control-allow-origin'], origin);
    for (const untrusted of ['https://viewer.example.com.attacker.invalid', 'https://other.vercel.app', 'http://viewer.example.com', 'null']) {
      for (const method of ['GET', 'POST', 'OPTIONS']) {
        const denied = await split.inject({ method, url: '/api/previews/' + slug + (method === 'POST' ? '/open' : ''), headers: { ...headers, origin: untrusted }, ...(method === 'POST' ? { payload: { password: 'abc123' } } : {}) });
        assert.equal(denied.statusCode, 403);
        assert.equal(denied.headers['access-control-allow-origin'], undefined);
        assert.equal(denied.json().html, undefined);
      }
    }
    const limited = await createApp(client.db('html_drop_tests'), { logger: false, allowedOrigins: [origin] });
    try {
      let response;
      for (let i = 0; i < 6; i++) response = await limited.inject({ method: 'POST', url: '/api/previews/' + slug + '/open', headers, payload: { password: 'wrong' } });
      assert.equal(response?.statusCode, 429);
      assert.equal(response?.headers['access-control-allow-origin'], origin);
      assert.match(String(response?.headers['access-control-expose-headers']), /Retry-After/i);
    } finally { await limited.close(); }
    assert.equal((await split.inject('/e/' + slug)).statusCode, 404);
    assert.equal((await split.inject('/')).statusCode, 404);
  } finally { await split.close(); }
});

test('production config requires explicit HTTPS FE origins and MongoDB, without wildcard access', async () => {
  const { parseAllowedOrigins, readServerConfig } = await import('../src/config.js');
  assert.throws(() => readServerConfig({ NODE_ENV: 'production' }), /FRONTEND_ORIGINS/);
  assert.throws(() => readServerConfig({ NODE_ENV: 'production', FRONTEND_ORIGINS: 'https://viewer.example.com' }), /MONGODB_URI/);
  for (const value of ['*', 'https://*.vercel.app', 'https://viewer.example.com/path', 'https://user:pass@viewer.example.com', 'null', 'http://viewer.example.com']) {
    assert.throws(() => parseAllowedOrigins(value, true));
  }
  const production = readServerConfig({ NODE_ENV: 'production', MONGODB_URI: 'mongodb://127.0.0.1:27017', FRONTEND_ORIGINS: ' https://viewer.example.com/,https://viewer.example.com,https://fixed-preview.vercel.app', TRUST_PROXY: 'loopback' });
  assert.deepEqual(production.allowedOrigins, ['https://viewer.example.com', 'https://fixed-preview.vercel.app']);
  assert.equal(production.serveClient, false);
  assert.deepEqual(production.trustProxy, ['127.0.0.1', '::1']);
  assert.equal(readServerConfig({ NODE_ENV: 'development', TRUST_PROXY: 'false' }).trustProxy, false);
  assert.throws(() => readServerConfig({ TRUST_PROXY: 'true' }), /TRUST_PROXY/);
});
