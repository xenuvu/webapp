import {build} from "esbuild";

await build({
  entryPoints: {"atlas-auth": "ui/auth.tsx", "route-ui": "ui/route.tsx"},
  outdir: "dist",
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  jsx: "automatic",
  define: {"process.env.NODE_ENV": JSON.stringify("production")}
});
