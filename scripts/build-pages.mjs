import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = join(root, 'dist-pages');
const maxBytes = 25 * 1024 * 1024;
const rawBase = 'https://raw.githubusercontent.com/rsquaredacademy-publications/tutorial_slides/master/';

// Netlify publishes the checked-in root. Keep source/data/project files too:
// live probes confirm that .Rproj, .Rmd and README.md are public assets.
// .gitignore returns 404; the remaining exclusions are Pages build machinery.
// Files are read from Git blobs at HEAD, never from the checkout: a Windows
// checkout with core.autocrlf=true has CRLF in 381 files that Git (and so
// Netlify) holds as LF. The output must equal what Netlify serves.
const entries = new Map(
  execFileSync('git', ['ls-tree', '-r', '-z', 'HEAD'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\0')
    .filter(Boolean)
    .map(line => {
      const [meta, path] = line.split('\t');
      const [mode, type, oid] = meta.split(' ');
      return [path, { mode, type, oid }];
    })
    .filter(([, entry]) => entry.type === 'blob' && entry.mode !== '120000'),
);
const files = [...entries.keys()]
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

function readBlobs(paths) {
  const result = spawnSync('git', ['cat-file', '--batch'], {
    cwd: root,
    input: paths.map(path => entries.get(path).oid).join('\n') + '\n',
    maxBuffer: 2 * 1024 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`git cat-file failed: ${result.stderr}`);
  const out = result.stdout;
  const blobs = new Map();
  let offset = 0;
  for (const path of paths) {
    const end = out.indexOf(0x0a, offset);
    const [oid, type, sizeText] = out.subarray(offset, end).toString('utf8').split(' ');
    if (oid !== entries.get(path).oid || type !== 'blob') throw new Error(`Unexpected cat-file header for ${path}`);
    const size = Number(sizeText);
    blobs.set(path, out.subarray(end + 1, end + 1 + size));
    offset = end + 1 + size + 1;
  }
  return blobs;
}

const blobs = readBlobs(files);
for (const path of files) {
  const data = blobs.get(path);
  const size = data.length;
  if (size > maxBytes) {
    const urlPath = '/' + path.split('/').map(encodeURIComponent).join('/');
    redirects.push(`${urlPath} ${rawBase}${urlPath.slice(1)} 302`);
    console.log(`Redirect: ${path} (${size} bytes)`);
    continue;
  }
  writeAsset(path, data);
}

if (!existsSync(join(output, '404.html'))) {
  // Plain Rsquared Academy 404; a root 404.html also disables Pages' SPA fallback.
  writeAsset('404.html', readFileSync(join(root, 'scripts/pages-404.html')));
}
writeAsset('_redirects', Buffer.from(redirects.join('\n') + (redirects.length ? '\n' : '')));
if (files.includes('_headers')) {
  throw new Error('Root _headers exists; merge its rules explicitly before building Pages.');
}
// Cloudflare Pages copies (rsq-slides.pages.dev and per-deployment URLs) are
// duplicates of the real hostname: keep them out of search indexes. The real
// hostname matches neither rule and stays indexable.
writeAsset('_headers', Buffer.from([
  'https://:project.pages.dev/*',
  '  X-Robots-Tag: noindex',
  'https://:version.:project.pages.dev/*',
  '  X-Robots-Tag: noindex',
  '',
].join('\n')));
console.log(JSON.stringify({ output, files: count, bytes, maxFileBytes: maxBytes, redirects: redirects.length }, null, 2));
