#!/usr/bin/env node
'use strict';

// Package the Chrome extension into a distributable zip file.
// No external dependencies — uses Node.js built-in modules only.

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const EXT_DIR = path.join(ROOT, 'chrome-extension');
const DIST_DIR = path.join(ROOT, 'dist');
const OUT_FILE = path.join(DIST_DIR, 'replysupport-extension.zip');

// Files and directories to exclude from the zip
const EXCLUDE = new Set([
  'node_modules',
  'tests',
  'test',
  '.gitignore',
  'package.json',
  'package-lock.json',
  'types.ts',
]);

const isExcluded = (name) => {
  if (EXCLUDE.has(name)) return true;
  if (name.startsWith('.')) return true;
  if (name.startsWith('test-') && name.endsWith('.html')) return true;
  return false;
};

// Collect files to include
const collectFiles = (dir, prefix = '') => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (isExcluded(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...collectFiles(full, rel));
    } else {
      files.push(rel);
    }
  }
  return files;
};

// Ensure dist directory exists
fs.mkdirSync(DIST_DIR, { recursive: true });

// Remove old zip if present
if (fs.existsSync(OUT_FILE)) {
  fs.unlinkSync(OUT_FILE);
}

const files = collectFiles(EXT_DIR);

// Use PowerShell Compress-Archive on Windows, zip on Unix
const isWin = process.platform === 'win32';

if (isWin) {
  // Create a temporary directory with only the files we want
  const tmpDir = path.join(DIST_DIR, '_tmp_ext');
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true });
  fs.mkdirSync(tmpDir, { recursive: true });

  for (const file of files) {
    const src = path.join(EXT_DIR, file);
    const dst = path.join(tmpDir, file);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }

  execSync(
    `powershell -NoProfile -Command "Compress-Archive -Path '${tmpDir}\\*' -DestinationPath '${OUT_FILE}' -Force"`,
    { stdio: 'inherit' }
  );

  fs.rmSync(tmpDir, { recursive: true });
} else {
  // Unix: use zip command
  const fileList = files.join('\n');
  const listFile = path.join(DIST_DIR, '_filelist.txt');
  fs.writeFileSync(listFile, fileList);
  execSync(`cd "${EXT_DIR}" && zip -@ "${OUT_FILE}" < "${listFile}"`, {
    stdio: 'inherit',
    shell: '/bin/sh',
  });
  fs.unlinkSync(listFile);
}

const stat = fs.statSync(OUT_FILE);
const sizeKB = (stat.size / 1024).toFixed(1);
console.log(`\nPackaged extension:`);
console.log(`  Output: ${OUT_FILE}`);
console.log(`  Size:   ${sizeKB} KB`);
console.log(`  Files:  ${files.length}`);
