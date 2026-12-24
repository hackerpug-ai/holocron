// The reader and the operator's channel have independent failure modes.
import { createServer } from 'node:http';

const [page, receiver, marker] = process.argv.slice(2);
let mode = 'ok';
let refuse = false;
const messages = [];

createServer((req, res) => {
  if (req.url === '/state') {
    res.end(JSON.stringify({ mode }));
  } else if (req.method === 'PUT' && /^\/(ok|wrong|down)$/.test(req.url)) {
    mode = req.url.slice(1);
    res.end(mode);
  } else {
    res.writeHead(mode === 'down' ? 503 : 200, { 'content-type': 'text/html' });
    res.end(mode === 'ok' ? marker : 'Page unavailable');
  }
}).listen(Number(page), '127.0.0.1');

createServer(async (req, res) => {
  if (req.method === 'PUT' && req.url === '/refuse') {
    refuse = true;
    res.end('refusing next message');
  } else if (req.method === 'POST') {
    let body = '';
    for await (const chunk of req) body += chunk;
    messages.push({ at: Date.now(), title: req.headers.title, body, accepted: !refuse });
    res.writeHead(refuse ? 503 : 200);
    refuse = false;
    res.end();
  } else {
    res.end(JSON.stringify({ refuse, messages }));
  }
}).listen(Number(receiver), '127.0.0.1');
