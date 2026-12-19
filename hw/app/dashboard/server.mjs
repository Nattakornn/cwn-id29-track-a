import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: {
  port: {type:'string'}, 'agent-port': {type:'string'}, nonce: {type:'string'}, help: {type:'boolean'}
}});
const nonce = values.nonce ?? process.env.NONCE;
if (values.help || !nonce) {
  console.log('node server.mjs --nonce NONCE [--port 9200] [--agent-port 9100]');
  process.exit(values.help ? 0 : 1);
}
const port = Number(values.port ?? process.env.DASHBOARD_PORT ?? 9200);
const agent = Number(values['agent-port'] ?? process.env.AGENT_PORT ?? 9100);
const html = await readFile(new URL('./index.html', import.meta.url));
let photo;
createServer(async (req, res) => {
  function send(status, body, type='text/plain') {
    res.writeHead(status, {'Content-Type':type, 'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff', 'Cross-Origin-Resource-Policy':'same-origin'});
    res.end(body);
  }
  if (!['localhost','127.0.0.1'].includes(req.headers.host?.split(':')[0])) return send(403);
  try {
    if (req.url === '/vast.jpg' && req.method === 'PUT' && req.headers['content-type'] === 'image/jpeg') {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 2000000) return send(413);
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      if (data.length < 4 || data.readUInt16BE() !== 0xffd8 || data.readUInt16BE(size-2) !== 0xffd9) return send(400);
      photo = data;
      return send(204);
    }
    if (req.method !== 'GET') return send(405);
    if (req.url === '/' || req.url === '/index.html') return send(200, html, 'text/html; charset=utf-8');
    if (req.url === '/vast.jpg') return photo ? send(200, photo, 'image/jpeg') : send(404);
    if (req.url === '/agent') {
      const r = await fetch(`http://127.0.0.1:${agent}/`, {signal:AbortSignal.timeout(3500), redirect:'error'});
      if (!r.ok) return send(502);
      return send(200, JSON.stringify({...await r.json(), nonce}), 'application/json');
    }
    send(404);
  } catch { send(502, 'Agent unavailable'); }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
