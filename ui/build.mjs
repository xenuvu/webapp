import {execFileSync} from "node:child_process";
import {mkdtemp, readFile, rm, writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {build} from "esbuild";

await build({
  entryPoints: ["ui/auth.tsx"],
  outfile: "dist/glaze-auth.js",
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  define: {"process.env.NODE_ENV": JSON.stringify("production")}
});

const scratch = await mkdtemp(join(tmpdir(), "klangatlas-glaze-"));
try {
  const stylesheet = join(scratch, "glaze.css");
  execFileSync(process.execPath, [
    "node_modules/@tailwindcss/cli/dist/index.mjs", "-i", "ui/glaze.css", "-o", stylesheet, "--minify"
  ], {stdio: "inherit"});

  // Glaze and the Atlas already use these names for different values.
  const sharedNames = /--(accent|muted|secondary|glass-edge|glass-inner|glass-rim|glass-shade)(?![\w-])/g;
  const css = await readFile(stylesheet, "utf8");
  await writeFile("dist/glaze-ui.css", css.replace(sharedNames, "--glaze-$1"));
} finally {
  await rm(scratch, {recursive: true, force: true});
}
