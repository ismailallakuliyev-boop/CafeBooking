import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { BookingError, createBookingStore } from './src/booking.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
  ['/cafe.svg', ['cafe.svg', 'image/svg+xml']],
  ['/mark.svg', ['mark.svg', 'image/svg+xml']]
]);

export function createApp(store) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    function json(status, data) {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    }
    try {
      if (req.method === 'GET' && url.pathname === '/api/menu') {
        res.setHeader('Cache-Control', 'no-store');
        return json(200, store.menu());
      }
      if (req.method === 'GET' && url.pathname === '/api/availability') {
        return json(200, store.availability(url.searchParams.get('date'), url.searchParams.get('guests'), url.searchParams.get('exclude')));
      }
      if (req.method === 'GET' && url.pathname === '/api/bookings') return json(200, store.list());
      const match = url.pathname.match(/^\/api\/bookings\/([a-f0-9-]+)$/);
      if (req.method === 'GET' && match) return json(200, store.details(match[1]));
      if ((req.method === 'POST' && url.pathname === '/api/bookings') || (req.method === 'PATCH' && match)) {
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 4096) throw new BookingError('Request is too large.', 413);
        }
        let input;
        try { input = JSON.parse(body); } catch { throw new BookingError('Invalid request.'); }
        if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BookingError('Invalid request.');
        return req.method === 'PATCH' ? json(200, store.update(match[1], input)) : json(201, store.create(input));
      }
      if (req.method === 'DELETE' && match) return json(200, store.cancel(match[1]));
      if (req.method === 'GET' && assets.has(url.pathname)) {
        const [file, type] = assets.get(url.pathname);
        const content = await readFile(path.join(root, 'public', file));
        res.writeHead(200, { 'Content-Type': type });
        return res.end(content);
      }
      return json(404, { error: 'Not found.' });
    } catch (error) {
      if (!(error instanceof BookingError)) console.error(error);
      return json(error.status || 500, { error: error instanceof BookingError ? error.message : 'Something went wrong.' });
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const data = path.join(root, 'data');
  mkdirSync(data, { recursive: true });
  const store = createBookingStore(path.join(data, 'bookings.sqlite'));
  const server = createApp(store);
  const port = Number(process.env.PORT || 3000);
  server.listen(port, '127.0.0.1', () => console.log(`CafeBooking is running at http://localhost:${port}`));
  const stop = () => server.close(() => { store.close(); process.exit(0); });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
