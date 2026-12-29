import { handle } from '../api/rentox.js';

// Run exactly the same Web Request handler for local Vite development and preview.
export function attachApi(server, env) {
  server.middlewares.use('/api/rentox', async (req, res, next) => {
    try {
      const { hostname } = new URL('http://' + req.headers.host);
      if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
        res.writeHead(403).end();
        return;
      }
      const base = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host;
      const request = new Request(new URL(req.originalUrl, base), {
        headers: req.headers, method: req.method,
        body: req.method === 'POST' ? req : undefined, duplex: 'half',
      });
      const response = await handle(request, env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      next(error);
    }
  });
}
