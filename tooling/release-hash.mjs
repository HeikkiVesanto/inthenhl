import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
async function files(dir) {
  return (await Promise.all((await readdir(dir, { withFileTypes: true })).map(async d => d.isDirectory() ? files(`${dir}/${d.name}`) : [`${dir}/${d.name}`]))).flat();
}
const paths = [...await files('dist'), ...await files('edge'), 'wrangler.jsonc', 'wrangler.aliases.jsonc'].filter(p => !p.endsWith('.test.mjs')).sort();
const hash = createHash('sha256');
for (const path of paths) hash.update(path).update('\0').update(await readFile(path)).update('\0');
console.log(hash.digest('hex'));
