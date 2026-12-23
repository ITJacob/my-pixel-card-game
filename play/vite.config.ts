import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { injectWikiBackButton, wikiGameHrefFromPath } from './src/wiki-back-link';

function listHtmlFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listHtmlFiles(full));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) out.push(full);
  }
  return out;
}

function wikiBackToGamePlugin(): Plugin {
  let outDir = '';
  let publicDir = '';
  let isBuild = true;

  return {
    name: 'mpcg-wiki-back-to-game',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      publicDir = path.resolve(config.root, config.publicDir);
      isBuild = config.command === 'build';
    },
    closeBundle() {
      if (!isBuild) return;
      const wikiOut = path.join(outDir, 'wiki');
      const files = listHtmlFiles(wikiOut);
      let injected = 0;
      for (const file of files) {
        const rel = path.relative(wikiOut, file).split(path.sep).join('/');
        const html = fs.readFileSync(file, 'utf8');
        const next = injectWikiBackButton(html, wikiGameHrefFromPath(rel));
        if (next !== html) {
          fs.writeFileSync(file, next, 'utf8');
          injected++;
        }
      }
      if (injected > 0) console.info(`[wiki] 返回游戏按钮已注入 ${injected} 个 Wiki 页面`);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const rawUrl = (req as { url?: string }).url ?? '';
        const urlPath = decodeURIComponent(rawUrl.split('?')[0]);
        if (urlPath === '/wiki') {
          res.statusCode = 302;
          res.setHeader('Location', '/wiki/');
          res.end();
          return;
        }
        const match = /^\/wiki\/(.*)$/.exec(urlPath);
        if (!match) return next();
        const rel = !match[1] || match[1].endsWith('/') ? `${match[1]}index.html` : match[1];
        if (!rel.endsWith('.html') || rel.split('/').includes('..')) return next();
        const file = path.join(publicDir, 'wiki', ...rel.split('/'));
        if (!file.startsWith(path.join(publicDir, 'wiki')) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return next();
        const html = fs.readFileSync(file, 'utf8');
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(injectWikiBackButton(html, wikiGameHrefFromPath(rel)));
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [wikiBackToGamePlugin()],
  build: {
    outDir: 'dist',
    target: 'es2022',
    assetsDir: 'assets',
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
