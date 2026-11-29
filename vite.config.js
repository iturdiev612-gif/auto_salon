import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import handler, { setLocalStoreAdapter } from './api/router.js';
import { seedCars } from './src/data.js';
import { PUBLIC_ENV_KEYS, assertPublicEnvironment } from './config/public-env.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const storePath = path.join(root, 'data', 'store.json');
export function apiPlugin() {
  let io;
  const attach = (server, realtime = false) => {
    setLocalStoreAdapter({
      async read() {
        try {
          return JSON.parse(await readFile(storePath, 'utf8'));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          return { cars: structuredClone(seedCars) };
        }
      },
      async write(store) {
        await mkdir(path.dirname(storePath), { recursive: true });
        const temporary = storePath + '.' + randomBytes(8).toString('hex') + '.tmp';
        await writeFile(temporary, JSON.stringify(store, null, 2));
        await rename(temporary, storePath);
      },
    });
    if (realtime && server.httpServer) io = new Server(server.httpServer);
    server.middlewares.use(async (req, res, next) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('X-Frame-Options', 'DENY');
      let pathname;
      try {
        pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replaceAll(
          '\\',
          '/',
        );
      } catch {
        res.statusCode = 400;
        res.end('Invalid URL');
        return;
      }
      if (/^\/(?:data(?:\/|$)|\.env(?:\.|\/|$)|\.git(?:\/|$))/.test(pathname)) {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }
      if (!req.url.startsWith('/api/')) return next();
      res.status = (code) => {
        res.statusCode = code;
        return res;
      };
      res.json = (data) => {
        res.end(JSON.stringify(data));
        return res;
      };
      try {
        if (!['GET', 'HEAD'].includes(req.method)) {
          const chunks = [];
          let size = 0;
          for await (const chunk of req) {
            size += Buffer.byteLength(chunk);
            if (size > 1000000) {
              res.status(413).json({ error: 'Слишком большой запрос' });
              return;
            }
            chunks.push(Buffer.from(chunk));
          }
          const body = Buffer.concat(chunks).toString('utf8');
          req.body = body ? JSON.parse(body) : {};
          if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
            res.status(400).json({ error: 'Ожидается JSON-объект' });
            return;
          }
        }
        await handler(req, res);
        if (res.statusCode < 300 && !['GET', 'HEAD'].includes(req.method)) {
          if (req.url.startsWith('/api/cars')) io?.emit('cars:changed');
          if (req.url.startsWith('/api/reviews')) io?.emit('reviews:changed');
        }
      } catch (error) {
        if (!(error instanceof SyntaxError)) console.error(error);
        if (!res.writableEnded) res.status(400).json({ error: 'Не удалось обработать запрос' });
      }
    });
  };
  return {
    name: 'family-auto-api',
    configResolved(config) {
      const environment = loadEnv(config.mode, root, '');
      assertPublicEnvironment(environment);
      Object.assign(process.env, environment);
    },
    configureServer(server) {
      attach(server, true);
    },
    configurePreviewServer(server) {
      attach(server);
    },
    closeBundle() {
      io?.close();
    },
  };
}
export default defineConfig({
  envPrefix: PUBLIC_ENV_KEYS,
  cacheDir: path.join(root, '.vite-cache'),
  server: {
    fs: {
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12}',
        '**/.git/**',
        ...['data', 'server', 'api', 'config'].map((folder) =>
          path.join(root, folder, '**').replaceAll('\\', '/'),
        ),
      ],
    },
  },
  preview: {
    headers: Object.fromEntries(
      JSON.parse(
        readFileSync(new URL('./vercel.json', import.meta.url), 'utf8'),
      ).headers[0].headers.map((item) => [item.key, item.value]),
    ),
  },
  plugins: [react(), apiPlugin()],
});
