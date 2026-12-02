import fs from 'node:fs';
import path from 'node:path';

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

export function mountStorefront(app, directory) {
  const root = fs.realpathSync(directory);
  const index = path.join(root, 'index.html');
  if (!fs.statSync(index).isFile()) throw new Error('Storefront has no index.html');
  app.get('/*', (request, reply) => {
    let relative;
    try {
      relative = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      return reply.callNotFound();
    }
    if (relative === '/api' || relative.startsWith('/api/') || relative.includes('\\') || relative.includes('\0')) return reply.callNotFound();
    const ext = path.extname(relative).toLowerCase();
    if (ext && !Object.hasOwn(contentTypes, ext)) return reply.callNotFound();
    let file = index;
    if (ext) {
      const candidate = path.resolve(root, '.' + relative);
      if (!candidate.startsWith(root + path.sep)) return reply.callNotFound();
      try {
        file = fs.realpathSync(candidate);
        if (!file.startsWith(root + path.sep) || !fs.statSync(file).isFile()) return reply.callNotFound();
      } catch {
        return reply.callNotFound();
      }
    }
    reply.header('Cache-Control', ext && ext !== '.html' ? 'public, max-age=3600' : 'no-cache');
    return reply.type(contentTypes[ext || '.html']).send(fs.createReadStream(file));
  });
}
