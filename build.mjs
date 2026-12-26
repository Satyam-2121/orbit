import { build } from 'esbuild';
import { mkdirSync, copyFileSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { zipSync } from 'fflate';
mkdirSync('dist', { recursive: true });
await build({
  external: ['/*.woff2'],
  entryPoints: ['src/main.tsx'],
  minify: true,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  outfile: 'dist/app.js',
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
});
for (const file of ['index.html', 'logo.svg']) copyFileSync('src/' + file, 'dist/' + file);
copyFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  'dist/inter.woff2',
);
copyFileSync(
  'node_modules/@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff2',
  'dist/serif.woff2',
);
for (const [pkg, name] of [
  ['@fontsource-variable/inter', 'Inter'],
  ['@fontsource/instrument-serif', 'InstrumentSerif'],
]) {
  copyFileSync('node_modules/' + pkg + '/LICENSE', 'dist/' + name + '-license.txt');
}
const files = {};
const sources = [
  'build.mjs',
  'package-lock.json',
  'package.json',
  'tsconfig.json',
  'README.md',
  '.gitignore',
  'go.mod',
  'main.go',
  'main_test.go',
  ...readdirSync('src').map((f) => 'src/' + f),
  ...readdirSync('dist')
    .filter((f) => !f.endsWith('.zip'))
    .map((f) => 'dist/' + f),
];
for (const path of sources) if (existsSync(path)) files['orbit/' + path] = readFileSync(path);
writeFileSync('dist/orbit-source.zip', zipSync(files, { level: 6 }));
