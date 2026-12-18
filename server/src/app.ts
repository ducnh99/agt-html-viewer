import Fastify, { type FastifyError } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import cors from '@fastify/cors';
import { parseAllowedOrigins } from './config.js';
import fastifyStatic from '@fastify/static';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MongoServerError, type Db } from 'mongodb';
import { hashPassword, verifyPassword } from './security.js';
import { MAX_HTML_BYTES, MAX_HTML_CHARACTERS, MIN_SHARE_PASSWORD_LENGTH } from '../../shared/limits.js';
export { MAX_HTML_BYTES, MAX_HTML_CHARACTERS } from '../../shared/limits.js';

export const MAX_ACTIVE_LINKS_PER_IP = 3;
export const SLUG_LENGTH = 5;
export const LIFETIME_MS = 24 * 60 * 60 * 1000;

export interface Preview {
  slug: string;
  title: string;
  html: string;
  passwordHash: string | null;
  createdAt: Date;
  expiresAt: Date;
  creatorIp?: string;
  creatorSlot?: number;
}

const slugParams = {
  type: 'object', required: ['slug'],
  properties: { slug: { type: 'string', pattern: '^(?:[A-Za-z0-9_-]{5}|[A-Za-z0-9_-]{10}|[A-Za-z0-9_-]{16})$' } },
} as const;

function publicInfo(preview: Preview) {
  return {
    slug: preview.slug, title: preview.title, editorPath: '/e/' + preview.slug,
    protected: Boolean(preview.passwordHash),
    createdAt: preview.createdAt, expiresAt: preview.expiresAt,
  };
}

function getLocalOrigins(): string[] {
    const localOrigins: string[] = [];
    if (process.env.NODE_ENV !== 'production') {
      for (const [name, addresses] of Object.entries(networkInterfaces())) {
        if (/vmware|vethernet|virtualbox|docker|wsl|tailscale/i.test(name)) continue;
        for (const address of addresses ?? []) {
          if (address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.')) {
            localOrigins.push(`http://${address.address}:5173`);
          }
        }
      }
    }
    return localOrigins;
}

export async function createApp(db: Db, options: { logger?: boolean; rateLimit?: boolean; now?: () => number; trustProxy?: false | string[]; generateSlug?: () => string; allowedOrigins?: string[]; serveClient?: boolean } = {}) {
  const app = Fastify({
    logger: options.logger ?? true,
    bodyLimit: MAX_HTML_CHARACTERS * 6 + 4096,
    requestTimeout: 30000,
    connectionTimeout: 15000,
    keepAliveTimeout: 5000,
    // Do not trust forwarded headers from arbitrary clients on the LAN.
    trustProxy: options.trustProxy ?? false,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });
  const allowedOrigins = parseAllowedOrigins((options.allowedOrigins ?? []).join(','));
  const now = options.now ?? Date.now;
  const generateSlug = options.generateSlug ?? (() => randomBytes(4).toString('base64url').slice(0, SLUG_LENGTH));
  const normalizeIp = (ip: string) => ip.replace(/^::ffff:/i, '');
  const previews = db.collection<Preview>('previews');
  await previews.createIndex({ slug: 1 }, { unique: true });
  await previews.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  // Exactly three persistent slots per IP. An expired slot can be replaced
  // atomically even when MongoDB's TTL cleanup has not run yet.
  await previews.createIndex({ creatorIp: 1, creatorSlot: 1 }, {
    unique: true,
    partialFilterExpression: { creatorIp: { $exists: true }, creatorSlot: { $exists: true } },
  });

  await app.register(rateLimit, { global: options.rateLimit !== false, max: 180, timeWindow: '1 minute', keyGenerator: request => normalizeIp(request.ip) });
  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    let allowed = false;
    if (origin) {
      try {
        const parsed = new URL(origin);
        const valid = ['http:', 'https:'].includes(parsed.protocol) && parsed.origin === origin;
        allowed = valid && (allowedOrigins.includes(origin) || (!allowedOrigins.length && parsed.host.toLowerCase() === request.headers.host?.toLowerCase() && parsed.protocol === request.protocol + ':'));
      } catch { /* Opaque or malformed origins stay blocked. */ }
      if (!allowed) return reply.code(403).send({ message: 'Không cho phép yêu cầu từ website khác.' });
    }
    if (!origin && request.headers['sec-fetch-site'] === 'cross-site') {
      return reply.code(403).send({ message: 'Không cho phép yêu cầu từ website khác.' });
    }
  });
  await app.register(cors, {
    origin: allowedOrigins.length ? allowedOrigins : false,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    exposedHeaders: ['Retry-After'],
    credentials: false,
    maxAge: 600,
  });
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Cross-Origin-Resource-Policy', 'same-origin');
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=(self), clipboard-write=(self)');
    if (request.url.startsWith('/api/')) reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox");
    return payload;
  });
  app.setErrorHandler<FastifyError>((error, _request, reply) => {
    const htmlSizeError = error.validation?.some(issue => issue.instancePath === '/html' && issue.keyword === 'maxLength');
    const status = htmlSizeError ? 413 : error.statusCode ?? 500;
    if (status >= 500) app.log.error(error);
    const passwordError = error.validation?.some(issue => issue.instancePath === '/password' || issue.params.missingProperty === 'password');
    const message = htmlSizeError ? 'HTML vượt giới hạn 500.000 ký tự.'
      : passwordError ? 'Mật khẩu cần ít nhất 6 ký tự.'
      : error.validation ? 'Dữ liệu không hợp lệ. Vui lòng kiểm tra lại.'
      : status === 429 ? 'Bạn thao tác quá nhanh. Vui lòng thử lại sau một phút.'
      : status === 413 ? 'HTML quá lớn. Giới hạn là 1 MB.'
      : status >= 500 ? 'Không thể xử lý yêu cầu. Vui lòng thử lại.' : error.message;
    reply.code(status).send({ message });
  });

  app.get('/api/health', async (_request, reply) => {
    try { await db.command({ ping: 1 }); }
    catch { return reply.code(503).send({ database: 'disconnected', message: 'Không kết nối được MongoDB.' }); }
    const localOrigins = getLocalOrigins();
    return { database: 'connected', lifetimeHours: 24, maxHtmlBytes: MAX_HTML_BYTES, maxHtmlCharacters: MAX_HTML_CHARACTERS, maxActiveLinksPerIp: MAX_ACTIVE_LINKS_PER_IP, localOrigins };
  });

  app.post<{ Body: { html: string; title?: string; password: string } }>('/api/previews', {
    config: { rateLimit: options.rateLimit === false ? false : { max: 20, timeWindow: '1 hour' } },
    schema: { body: {
      type: 'object', additionalProperties: false, required: ['html', 'password'],
      properties: {
        html: { type: 'string', minLength: 1, maxLength: MAX_HTML_CHARACTERS },
        title: { type: 'string', maxLength: 100 },
        password: { type: 'string', minLength: MIN_SHARE_PASSWORD_LENGTH, maxLength: 128, pattern: '\\S' },
      },
    } },
  }, async (request, reply) => {
    const { html, title, password } = request.body;
    if (!html.trim()) return reply.code(400).send({ message: 'Hãy dán một chút HTML trước khi tạo link.' });
    if (Buffer.byteLength(html, 'utf8') > MAX_HTML_BYTES) return reply.code(413).send({ message: 'HTML quá lớn. Giới hạn là 1 MB.' });
    const passwordHash = await hashPassword(password);
    const creatorIp = normalizeIp(request.ip);
    const createdAt = new Date(now());
    const base = {
      title: title?.trim() || html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, 100) || 'HTML Viewer',
      html, passwordHash, creatorIp, createdAt,
      expiresAt: new Date(createdAt.getTime() + LIFETIME_MS),
    };
    for (let creatorSlot = 0; creatorSlot < MAX_ACTIVE_LINKS_PER_IP; creatorSlot++) {
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const preview = await previews.findOneAndUpdate(
            { creatorIp, creatorSlot, expiresAt: { $lte: createdAt } },
            { $set: { ...base, creatorSlot, slug: generateSlug() } },
            { upsert: true, returnDocument: 'after' },
          );
          if (!preview) throw new Error('Unable to reserve a preview slot');
          return reply.code(201).send({ ...publicInfo(preview), localOrigins: getLocalOrigins() });
        } catch (error) {
          if (!(error instanceof MongoServerError) || error.code !== 11000) throw error;
          if (error.keyPattern?.slug) {
            // Retry a random-slug collision without consuming another slot.
            if (attempt === 4) throw new Error('Unable to generate a unique preview slug');
            continue;
          }
          if (error.keyPattern?.creatorIp) break;
          throw error;
        }
      }
    }
    const earliest = await previews.find({ creatorIp, expiresAt: { $gt: new Date(now()) } })
      .sort({ expiresAt: 1 }).limit(1).next();
    const retryAfter = Math.max(1, Math.ceil(((earliest?.expiresAt.getTime() ?? now() + 60000) - now()) / 1000));
    return reply.header('Retry-After', retryAfter).code(429).send({
      code: 'ACTIVE_LINK_LIMIT',
      message: 'Mỗi IP chỉ được có tối đa 3 link còn hạn. Vui lòng đợi một link hết hạn rồi thử lại.',
    });
  });

  async function findActive(slug: string) {
    return previews.findOne({ slug, expiresAt: { $gt: new Date(now()) } });
  }

  app.get<{ Params: { slug: string } }>('/api/previews/:slug', { schema: { params: slugParams } }, async (request, reply) => {
    const preview = await findActive(request.params.slug);
    if (!preview) return reply.code(404).send({ message: 'Link không tồn tại hoặc đã hết hạn sau 24 giờ.' });
    return { ...publicInfo(preview), title: preview.passwordHash ? 'HTML Viewer' : preview.title };
  });

  app.post<{ Params: { slug: string }; Body: { password?: string } }>('/api/previews/:slug/open', {
    config: { rateLimit: options.rateLimit === false ? false : { max: 5, timeWindow: '1 minute' } },
    schema: {
      params: slugParams,
      body: { type: 'object', additionalProperties: false, properties: { password: { type: 'string', maxLength: 128 } } },
    },
  }, async (request, reply) => {
    const preview = await findActive(request.params.slug);
    if (!preview) return reply.code(404).send({ message: 'Link không tồn tại hoặc đã hết hạn sau 24 giờ.' });
    if (preview.passwordHash && !await verifyPassword(request.body.password ?? '', preview.passwordHash)) {
      return reply.code(401).send({ message: 'Mật khẩu chưa đúng. Vui lòng thử lại.' });
    }
    // Password verification can cross the expiry boundary.
    if (preview.expiresAt.getTime() <= now()) return reply.code(404).send({ message: 'Link này đã hết hạn.' });
    return { ...publicInfo(preview), html: preview.html };
  });

  const clientDist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  if (options.serveClient && existsSync(clientDist)) {
    await app.register(fastifyStatic, { root: clientDist });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api/')) return reply.code(404).send({ message: 'API không tồn tại.' });
      return reply.sendFile('index.html');
    });
  }
  return app;
}
