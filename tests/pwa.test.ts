import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const fromPublic = (path: string) => new URL(path.replace(/^\/+/, ''), new URL('public/', root));

/** Width and height straight out of a PNG's IHDR, so a mismatched icon cannot slip through. */
function pngSize(bytes: Buffer): { width: number; height: number } {
  assert.deepEqual([...bytes.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'not a PNG');
  assert.equal(bytes.subarray(12, 16).toString('ascii'), 'IHDR', 'missing IHDR');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test('the web app manifest is complete and its icons exist at the declared sizes', () => {
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.ok(typeof manifest.name === 'string' && manifest.name.length > 0);
  assert.ok(typeof manifest.short_name === 'string' && manifest.short_name.length > 0);
  assert.ok(manifest.start_url);
  assert.ok(manifest.scope);
  assert.ok(['standalone', 'fullscreen', 'minimal-ui'].includes(manifest.display));
  assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);

  const purposes = new Set<string>();
  const sizes = new Set<string>();
  for (const icon of manifest.icons) {
    const match = /^(\d+)x(\d+)$/.exec(icon.sizes);
    assert.ok(match, `icon ${icon.src} has malformed size ${icon.sizes}`);
    const file = fromPublic(icon.src);
    assert.ok(existsSync(file), `manifest names missing icon ${icon.src}`);
    assert.equal(icon.type, 'image/png');
    const actual = pngSize(readFileSync(file));
    assert.equal(actual.width, Number(match[1]), `${icon.src} width`);
    assert.equal(actual.height, Number(match[2]), `${icon.src} height`);
    for (const purpose of String(icon.purpose ?? 'any').split(/\s+/)) purposes.add(purpose);
    sizes.add(icon.sizes);
  }
  assert.ok(sizes.has('192x192') && sizes.has('512x512'), 'manifest needs 192 and 512 icons');
  assert.ok(purposes.has('any'), 'manifest needs a regular icon');
  assert.ok(purposes.has('maskable'), 'manifest needs a maskable icon');
});

test('the document advertises the manifest, icons and theme colours', () => {
  const html = read('index.html');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest"/);
  assert.match(html, /<link rel="icon"/);
  assert.match(html, /<link rel="apple-touch-icon"/);
  assert.match(html, /name="theme-color"/);
  assert.match(html, /apple-mobile-web-app-capable/);
});

test('the service worker defines an offline shell and the app registers it in production only', () => {
  const worker = read('public/sw.js');
  for (const hook of ['install', 'activate', 'fetch']) {
    assert.ok(worker.includes(`addEventListener('${hook}'`), `service worker has no ${hook} handler`);
  }
  assert.ok(worker.includes('caches.open(CACHE)'), 'service worker never opens a cache');
  assert.ok(worker.includes("cache.match(shell)"), 'navigations have no offline shell fallback');
  assert.ok(worker.includes('self.skipWaiting()') && worker.includes('self.clients.claim()'));

  const registration = read('src/pwa.ts');
  assert.ok(registration.includes('import.meta.env.PROD'), 'worker must not register in development');
  assert.ok(registration.includes('navigator.serviceWorker'), 'worker is never registered');
  assert.ok(registration.includes('sw.js'), 'registration names the wrong script');
  assert.ok(read('src/main.ts').includes('registerServiceWorker()'), 'entry point never registers the worker');
});
