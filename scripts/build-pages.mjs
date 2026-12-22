import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'dist-pages');
const maxBytes = 25 * 1024 * 1024;
const rawBase = 'https://raw.githubusercontent.com/rsquaredacademy-publications/tutorial_slides/master/';

// Netlify publishes the checked-in root. Keep source/data/project files too:
// live probes confirm that .Rproj, .Rmd and README.md are public assets.
// .gitignore returns 404; the remaining exclusions are Pages build machinery.
const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean)
  .filter(path => path !== '.gitignore'
    && path !== 'docs/cloudflare-pages.md'
    && !['.git', 'scripts', 'dist-pages', '.wrangler'].includes(path.split('/')[0]))
  .sort();

if (files.includes('_redirects')) {
  throw new Error('Root _redirects exists; merge its rules explicitly before building Pages.');
}

// Fixed output anchored to this script, never to the caller's working directory.
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
const redirects = [];
let count = 0;
let bytes = 0;

function writeAsset(path, data) {
  const target = join(output, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, data);
  count++;
  bytes += data.length;
}

for (const path of files) {
  const source = join(root, path);
  const size = statSync(source).size;
  if (size > maxBytes) {
    const urlPath = '/' + path.split('/').map(encodeURIComponent).join('/');
    redirects.push(`${urlPath} ${rawBase}${urlPath.slice(1)} 302`);
    console.log(`Redirect: ${path} (${size} bytes)`);
    continue;
  }
  if (path === 'robots.txt') {
    // Windows autocrlf must not change the live LF robots response (no BOM).
    writeAsset(path, Buffer.from(readFileSync(source, 'utf8').replace(/\r\n/g, '\n')));
  } else {
    const target = join(output, path);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(source, target);
    count++;
    bytes += size;
  }
}

if (!existsSync(join(output, '404.html'))) {
  // Snapshot of the live Netlify default 404; also disables Pages' SPA fallback.
  writeAsset('404.html', readFileSync(join(root, 'scripts/pages-404.html')));
}
writeAsset('_redirects', Buffer.from(redirects.join('\n') + (redirects.length ? '\n' : '')));
console.log(JSON.stringify({ output, files: count, bytes, maxFileBytes: maxBytes, redirects: redirects.length }, null, 2));
