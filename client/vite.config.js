import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'VITE_'), ...process.env };
  const apiBase = env.VITE_API_BASE_URL?.trim();
  if (env.VERCEL && !apiBase) throw new Error('Set VITE_API_BASE_URL to the HTTPS API origin before building on Vercel.');
  if (apiBase) {
    const url = new URL(apiBase);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname !== '/' || (env.VERCEL && url.protocol !== 'https:')) {
      throw new Error('VITE_API_BASE_URL must be an API origin such as https://api.example.com, without /api, credentials, query or fragment. Vercel requires HTTPS.');
    }
  }
  return {
  plugins: [react()],
  server: { headers: {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), clipboard-read=(self), clipboard-write=(self)',
  }, proxy: { '/api': {
    target: 'http://127.0.0.1:3001',
    configure(proxy) {
      proxy.on('proxyReq', (proxyRequest, request) => {
        // Overwrite client-supplied forwarding headers instead of trusting them.
        proxyRequest.setHeader('X-Forwarded-For', request.socket.remoteAddress || '127.0.0.1');
      });
    },
  } } },
  build: { rollupOptions: { output: { onlyExplicitManualChunks: true, manualChunks(id) {
    if (id.endsWith('/src/sample.js')) return 'sample';
    if (id.includes('@lezer/')) return 'parser';
    if (id.includes('@codemirror/') || id.includes('@uiw/') || id.includes('codemirror/')) return 'editor';
  } } } },
  };
});
