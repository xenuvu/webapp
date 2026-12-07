import {execFileSync} from "node:child_process";
import {mkdir} from "node:fs/promises";
import {build} from "esbuild";

await mkdir("dist/ui", {recursive: true});
await build({
  entryPoints: ["worker/ui/auth.tsx", "worker/ui/embla.ts"],
  outdir: "dist/ui",
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  alias: {cn: "./worker/ui/cn.ts"},
  define: {"process.env.NODE_ENV": JSON.stringify("production")}
});
execFileSync(process.execPath, [
  "node_modules/@tailwindcss/cli/dist/index.mjs",
  "-i", "worker/ui/utilities.css",
  "-o", "dist/ui/utilities.css",
  "--minify"
], {stdio: "inherit"});
