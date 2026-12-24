// Asset budget check: fails the build if any location folder in public/assets is over budget,
// and warns about large uncompressed images that should be KTX2.
// Usage: node scripts/verify-assets.js   (ASSET_BUDGET_MB=80 by default)
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join, extname, relative } from 'node:path';

const ROOT = join(process.cwd(), 'public', 'assets');
const BUDGET_MB = Number(process.env.ASSET_BUDGET_MB || 120);
const MB = 1024 * 1024;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

if (!existsSync(ROOT)) { console.log('verify-assets: no public/assets folder, skipping.'); process.exit(0); }

let failed = false;
const locations = readdirSync(ROOT).filter((n) => statSync(join(ROOT, n)).isDirectory());
for (const loc of locations) {
  const files = walk(join(ROOT, loc));
  const total = files.reduce((s, f) => s + statSync(f).size, 0);
  const ok = total <= BUDGET_MB * MB;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${loc}: ${(total / MB).toFixed(1)} MB of ${BUDGET_MB} MB`);
  if (!ok) failed = true;
  for (const f of files) {
    const size = statSync(f).size;
    if (['.png', '.jpg', '.jpeg'].includes(extname(f).toLowerCase()) && size > 4 * MB) {
      console.warn(`  warn: ${relative(ROOT, f)} is ${(size / MB).toFixed(1)} MB - convert to KTX2`);
    }
    if (extname(f).toLowerCase() === '.ply') {
      console.warn(`  warn: ${relative(ROOT, f)} is a raw .ply splat - compress to .spz`);
    }
  }
}
if (!locations.length) console.log('verify-assets: no location folders yet.');
process.exit(failed ? 1 : 0);
