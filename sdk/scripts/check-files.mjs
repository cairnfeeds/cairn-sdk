// Stops a pack when a file that package.json points at is missing (main, module, types, every exports path).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const paths = (v) => (typeof v === 'string' ? [v] : Object.values(v ?? {}).flatMap(paths));
const missing = [...new Set(paths([pkg.main, pkg.module, pkg.types, pkg.exports]))].filter((f) => !fs.existsSync(path.join(root, f)));
if (missing.length) { console.error(`check-files: ${pkg.name} points at files that are not there: ${missing.join(', ')}`); process.exit(1); }
console.log(`check-files: every file ${pkg.name} points at is there`);
