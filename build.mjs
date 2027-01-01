import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');

const requiredInputs = [
  'src/app.ts',
  'src/index.html',
  'src/styles/app.css',
  'src/styles/print.css',
];
for (const rel of requiredInputs) {
  const abs = path.join(__dirname, rel);
  if (!fs.existsSync(abs)) {
    throw new Error(`构建失败：缺少必需源文件 ${rel}`);
  }
}

fs.mkdirSync(distDir, { recursive: true });

const result = await esbuild.build({
  entryPoints: [path.join(__dirname, 'src/app.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'TimelineApp',
  platform: 'browser',
  target: ['chrome114', 'edge114'],
  outfile: path.join(distDir, 'app.js'),
  charset: 'utf8',
  sourcemap: false,
  minify: false,
  metafile: true,
});

const htmlSrc = path.join(__dirname, 'src/index.html');
if (fs.existsSync(htmlSrc)) {
  fs.copyFileSync(htmlSrc, path.join(distDir, 'index.html'));
}

for (const cssName of ['app.css', 'print.css']) {
  const cssSrc = path.join(__dirname, 'src/styles', cssName);
  if (fs.existsSync(cssSrc)) {
    fs.copyFileSync(cssSrc, path.join(distDir, cssName));
  }
}

const manifestSrc = path.join(__dirname, 'src/manifest.webmanifest');
if (fs.existsSync(manifestSrc)) {
  fs.copyFileSync(manifestSrc, path.join(distDir, 'manifest.webmanifest'));
}

const iconsSrcDir = path.join(__dirname, 'src/icons');
if (fs.existsSync(iconsSrcDir)) {
  const iconsDistDir = path.join(distDir, 'icons');
  fs.mkdirSync(iconsDistDir, { recursive: true });
  for (const name of fs.readdirSync(iconsSrcDir)) {
    const srcFile = path.join(iconsSrcDir, name);
    if (fs.statSync(srcFile).isFile()) {
      fs.copyFileSync(srcFile, path.join(iconsDistDir, name));
    }
  }
  const favSrc = path.join(iconsSrcDir, 'favicon.ico');
  if (fs.existsSync(favSrc)) {
    fs.copyFileSync(favSrc, path.join(distDir, 'favicon.ico'));
  }
}

const outBytes = fs.statSync(path.join(distDir, 'app.js')).size;
console.log(`Built dist/app.js (${(outBytes / 1024).toFixed(1)} KB)`);
