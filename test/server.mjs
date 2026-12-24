// Stands in for the Android side: serves the page and the songs.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', webp: 'image/webp' };
const root = new URL('..', import.meta.url).pathname;
createServer(async (q, r) => {
  const path = new URL(q.url, 'http://x').pathname;
  try {
    const file = path.startsWith('/song/') ? `${root}test/songs/${path.slice(6)}` : `${root}app/src/main/assets${path}`;
    r.writeHead(200, { 'content-type': types[path.split('.').pop()] ?? 'application/octet-stream' }).end(await readFile(file));
  } catch { r.writeHead(404).end(); }
}).listen(8124);
