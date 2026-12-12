// Hands the recorded app and portal pictures (video-demo/captures, read only) to the renderer.
import { createServer } from 'node:http'; import { createReadStream, existsSync } from 'node:fs'; import { join, normalize } from 'node:path';
const root = normalize(process.argv[2] ?? '../video-demo/captures');
createServer((q, r) => { const f = normalize(join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (!f.startsWith(root) || !existsSync(f)) { r.writeHead(404, { 'Access-Control-Allow-Origin': '*' }); return r.end(); } r.writeHead(200, { 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=3600' }); createReadStream(f).pipe(r); }).listen(4467, '127.0.0.1', () => console.log('captures on 4467'));
