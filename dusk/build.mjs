import {build} from "esbuild";
import {copyFile, readFile, writeFile} from "node:fs/promises";

await build({
  entryPoints: {"dusk-atlas": "dusk/atlas.tsx", "dusk-gate": "dusk/gate.tsx"},
  outdir: "dist",
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  define: {"process.env.NODE_ENV": JSON.stringify("production")}
});

await Promise.all([
  ...["system", "atlas", "gate", "documents"].map(name => copyFile(`dusk/${name}.css`, `dist/dusk-${name}.css`)),
  ...["display", "text"].map(family => copyFile(
    `node_modules/@fontsource-variable/wix-madefor-${family}/files/wix-madefor-${family}-latin-wght-normal.woff2`,
    `dist/wix-${family}.woff2`
  ))
]);

const styles = await Promise.all([
  "@astryxdesign/core/astryx.css",
  "@astryxdesign/theme-neutral/theme.css"
].map(path => readFile(new URL(import.meta.resolve(path)), "utf8")));
await writeFile("dist/dusk-controls.css", styles.join("\n"));
