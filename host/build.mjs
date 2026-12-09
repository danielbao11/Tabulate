import { build } from 'esbuild';
import { cp, mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicDir = path.join(root, 'public');
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.txt':'text/plain; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml', '.webp':'image/webp', '.woff2':'font/woff2', '.ttf':'font/ttf'};
const assets = {};
for (const entry of await readdir(publicDir, {recursive:true, withFileTypes:true})) {
  if (!entry.isFile() || entry.name.startsWith('.')) continue;
  const filename = path.join(entry.parentPath, entry.name);
  const href = '/' + path.relative(publicDir, filename).split(path.sep).join('/');
  const type = types[path.extname(filename)];
  if (!type) throw new Error('Unknown type for public asset: ' + href);
  assets[href] = [type, (await readFile(filename)).toString('base64')];
}
await build({
  entryPoints:[path.join(root, 'host/worker.js')], outfile:path.join(root, 'dist/server/index.js'),
  bundle:true, format:'esm', platform:'browser', target:'es2022',
  plugins:[{name:'tabulate-public-assets', setup(builder) {
    builder.onResolve({filter:/^tabulate:public-assets$/}, args => ({path:args.path, namespace:'tabulate'}));
    builder.onLoad({filter:/.*/,namespace:'tabulate'}, () => ({contents:JSON.stringify(assets),loader:'json'}));
  }}]
});
await mkdir(path.join(root, 'dist/.openai'), {recursive:true});
await cp(path.join(root,'.openai/hosting.json'),path.join(root,'dist/.openai/hosting.json'));
