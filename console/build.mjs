import {build} from "esbuild";
import {mkdir, rm, readFile, writeFile} from "node:fs/promises";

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
const stylesheets = [
  import.meta.resolve("@astryxdesign/core/astryx.css"),
  import.meta.resolve("@astryxdesign/theme-neutral/theme.css"),
  new URL("./theme.css", import.meta.url)
];
const styles = await Promise.all(stylesheets.map(path => readFile(new URL(path), "utf8")));
await writeFile("dist/admin-ui/ui.css", styles.join("\n"));
