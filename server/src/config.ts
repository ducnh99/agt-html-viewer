export function parseAllowedOrigins(value = '', production = false): string[] {
  const origins = value.split(',').map(value => value.trim()).filter(Boolean).map(value => {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.hostname.includes('*') || (production && url.protocol !== 'https:')) {
      throw new Error('FRONTEND_ORIGINS must contain exact HTTP(S) origins without paths, credentials or wildcards; production requires HTTPS.');
    }
    return url.origin;
  });
  if (production && !origins.length) throw new Error('FRONTEND_ORIGINS is required in production.');
  return [...new Set(origins)];
}

export function readServerConfig(env: NodeJS.ProcessEnv = process.env) {
  const production = env.NODE_ENV === 'production';
  const allowedOrigins = parseAllowedOrigins(env.FRONTEND_ORIGINS, production);
  if (production && !env.MONGODB_URI?.trim()) throw new Error('MONGODB_URI is required in production.');
  if (env.TRUST_PROXY && !['false', 'loopback'].includes(env.TRUST_PROXY)) throw new Error('TRUST_PROXY must be false or loopback.');
  if (env.SERVE_CLIENT && !['true', 'false'].includes(env.SERVE_CLIENT)) throw new Error('SERVE_CLIENT must be true or false.');
  return {
    allowedOrigins,
    mongodbUri: env.MONGODB_URI || 'mongodb://127.0.0.1:27018',
    trustProxy: env.TRUST_PROXY === 'loopback' || (!production && env.TRUST_PROXY !== 'false') ? ['127.0.0.1', '::1'] : false as const,
    serveClient: env.SERVE_CLIENT === 'true',
  };
}
