import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';

const root = fileURLToPath(new URL('./dist', import.meta.url));
const types = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  jsonl: 'application/x-ndjson; charset=utf-8', webp: 'image/webp', ico: 'image/x-icon'
};
const routes = new Set(['/', '/dashboard', '/dashboard/', '/knowledge', '/knowledge/']);
const port = Number(process.argv[2] || 4173);

createServer(async (request, response) => {
  try {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const target = resolve(root, '.' + (routes.has(path) ? '/index.html' : path));
    if (!target.startsWith(root + sep)) {
      response.writeHead(404).end();
      return;
    }
    const asset = await readFile(target);
    const type = types[target.split('.').pop()] || 'application/octet-stream';
    response.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : asset);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`Local preview at http://127.0.0.1:${port}/`));
