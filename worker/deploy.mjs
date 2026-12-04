import { readFile } from 'node:fs/promises';

const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN } = process.env;
if (!CLOUDFLARE_ACCOUNT_ID || !CLOUDFLARE_API_TOKEN) {
  throw new Error('Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN before deploying.');
}

await import('./build.mjs');

const mainModule = 'index.js';
const source = await readFile(new URL('../dist/server/index.js', import.meta.url));
const metadata = {
  main_module: mainModule,
  compatibility_date: '2026-01-01',
  keep_bindings: ['secret_text'],
  bindings: [{ type: 'd1', name: 'DB', id: 'dfafe765-b3e3-4d6c-ba7d-56db53119016' }],
};
const form = new FormData();
form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
form.append(mainModule, new Blob([source], { type: 'application/javascript+module' }), mainModule);

const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(CLOUDFLARE_ACCOUNT_ID)}/workers/scripts/klangatlas`;
const response = await fetch(url, {
  method: 'PUT',
  headers: { Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` },
  body: form,
});
const result = await response.json();
if (!response.ok || !result.success) {
  const details = result.errors?.map(error => error.message).join(', ');
  throw new Error(`Cloudflare deployment failed (${response.status})${details ? `: ${details}` : ''}`);
}
console.log('Klangatlas deployed to Cloudflare Workers.');
