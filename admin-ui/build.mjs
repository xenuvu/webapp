import { build } from 'esbuild';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdir, unlink } from 'node:fs/promises';
await mkdir('dist/admin-ui',{recursive:true});
await build({entryPoints:['admin-ui/app.tsx'],bundle:true,minify:true,format:'iife',platform:'browser',target:'es2022',jsx:'automatic',outdir:'dist/admin-ui',alias:{'@':resolve('admin-ui')},define:{'process.env.NODE_ENV':'"production"'}});
execFileSync(process.platform==='win32'?'npx.cmd':'npx',['--no-install','tailwindcss','-i','admin-ui/theme.css','-o','dist/admin-ui/ui.css','--minify'],{stdio:'inherit'});
await unlink('dist/admin-ui/app.css');
