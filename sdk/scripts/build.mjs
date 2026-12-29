// Builds dist/esm (NodeNext ESM) and dist/cjs (CommonJS) with tsc. No bundler.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
const run = (args) => execFileSync(process.execPath, [tsc, ...args], { cwd: root, stdio: 'inherit' });
run(['-p', 'tsconfig.json']);
run(['-p', 'tsconfig.json', '--module', 'CommonJS', '--moduleResolution', 'Node10', '--outDir', 'dist/cjs', '--verbatimModuleSyntax', 'false']);
fs.writeFileSync(path.join(root, 'dist', 'cjs', 'package.json'), '{"type":"commonjs"}\n');
fs.writeFileSync(path.join(root, 'dist', 'esm', 'package.json'), '{"type":"module"}\n');
console.log('built dist/esm and dist/cjs');
