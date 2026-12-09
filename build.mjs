import { build } from "esbuild";
await build({
  entryPoints: ["src/app.jsx"],
  outfile: "public/app.js",
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "es2020",
  minify: true,
  external: ["/editor.js", "/settlement.js"],
  define: { "process.env.NODE_ENV": '"production"' },
});
