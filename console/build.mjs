import {build} from "esbuild";
import {mkdir, rm, copyFile} from "node:fs/promises";

await rm("dist/admin-ui", {recursive:true,force:true});
await mkdir("dist/admin-ui", {recursive:true});
await build({
  entryPoints: ["console/app.tsx"],
  outfile: "dist/admin-ui/app.js",
  bundle: true,
  minify: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  define: {"process.env.NODE_ENV": JSON.stringify("production")}
});
await copyFile("console/theme.css","dist/admin-ui/ui.css");
