await import("../dusk/build.mjs");
await import('../console/build.mjs');
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
const assets = {};
const types = {html:'text/html; charset=utf-8', css:'text/css', js:'text/javascript', svg:'image/svg+xml', jpg:'image/jpeg', webp:'image/webp', woff2:'font/woff2', mp3:'audio/mpeg'};
async function add(directory) {
  for (const entry of await readdir('dist'+directory, {withFileTypes:true})) {
    const path = directory+'/'+entry.name;
    if (entry.name.startsWith('.') || path === '/server') continue;
    if (entry.isDirectory()) await add(path);
    else if (entry.isFile() && Object.hasOwn(types,path.split('.').pop())) {
      assets[path] = [types[path.split('.').pop()], (await readFile('dist'+path)).toString('base64')];
    }
  }
}
await add('');
const page = await readFile('worker/access.html', 'utf8');
const assigned = await readFile('worker/assigned.html', 'utf8');
const admin = await readFile('worker/admin.html', 'utf8');
const maintenance = await readFile('worker/maintenance.html', 'utf8');
const login = await readFile('worker/admin-login.html', 'utf8');
const legal = await readFile('worker/legal.html', 'utf8');
const legalContent = await readFile('worker/legal-content.mjs', 'utf8');
const telegram = await readFile('worker/telegram.mjs', 'utf8');
const telegramAdmin = await readFile('worker/telegram-admin.mjs', 'utf8');
const telegramStatus = await readFile('worker/telegram-status.mjs', 'utf8');
const githubMark = (await readFile('worker/assets/github-mark.png')).toString('base64');
const publicDns = await readFile('worker/public-dns.mjs', 'utf8');
const worker = await readFile('worker/access.mjs', 'utf8');
await mkdir('dist/server', {recursive:true});
await writeFile('dist/server/index.js', 'const assets = '+JSON.stringify(assets)+';\nconst LOCKED_PAGE = '+JSON.stringify(page)+';\nconst ASSIGNED_PAGE = '+JSON.stringify(assigned)+';\nconst ADMIN_PAGE = '+JSON.stringify(admin)+';\n'+'const ADMIN_LOGIN = '+JSON.stringify(login)+';\n'+'const MAINTENANCE_PAGE = '+JSON.stringify(maintenance)+';\n'+'const LEGAL_PAGE = '+JSON.stringify(legal)+';\n'+legalContent+'\nconst githubMark = '+JSON.stringify(githubMark)+';\n'+telegram+'\n'+telegramAdmin+'\n'+telegramStatus+'\n'+publicDns+'\n'+worker);
