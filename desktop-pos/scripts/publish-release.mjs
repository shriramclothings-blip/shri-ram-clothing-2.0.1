/**
 * Scalable One-Command Online Release Publisher for Shri Ram Clothings POS
 * Publishes built Setup EXE, Portable EXE, blockmap & latest.yml to GitHub Releases
 * and notifies the live website backend (/api/pos-releases/ci-publish) so every
 * online POS device receives Check -> Download -> Update App immediately.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');
const REPO_ROOT = path.join(ROOT, '..');
const RELEASE_DIR = path.join(ROOT, 'release');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const GITHUB_REPO = process.env.GITHUB_POS_REPO || 'shriramclothings-blip/shri-ram-clothing-2.0.1';
const BACKEND_URL = (process.env.BACKEND_URL || 'https://shri-ram-clothing-2-0-1.onrender.com').replace(/\/+$/, '');

const version = String(PKG.version).trim();
const tag = `pos-v${version}`;
const setupName = `ShriRamClothings-POS-Setup-${version}-x64.exe`;
const blockmapName = `${setupName}.blockmap`;
const portableName = `ShriRamClothings-POS-Portable-${version}-x64.exe`;
const ymlName = 'latest.yml';

const setupPath = path.join(RELEASE_DIR, setupName);
const blockmapPath = path.join(RELEASE_DIR, blockmapName);
const portablePath = path.join(RELEASE_DIR, portableName);
const ymlPath = path.join(RELEASE_DIR, ymlName);

if (!fs.existsSync(setupPath)) {
  console.error(`Missing built installer: ${setupPath}. Run "npm run dist:win" first.`);
  process.exit(1);
}
if (!fs.existsSync(ymlPath)) {
  console.error(`Missing latest.yml: ${ymlPath}. Ensure "publish" is configured in package.json.`);
  process.exit(1);
}

const setupBuf = fs.readFileSync(setupPath);
const sha512 = crypto.createHash('sha512').update(setupBuf).digest('base64');
const fileSize = setupBuf.length;
const commitSha = (() => {
  try {
    return execSync('git rev-parse HEAD', { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
})();

const relNumArg = process.argv.find((a) => /^SRC-REL-/i.test(a));
const notesArg = process.argv.find((a) => a.startsWith('--notes='))?.slice(8);
const relNumber = relNumArg ? relNumArg.toUpperCase() : `SRC-REL-${version.replace(/\./g, '').padStart(4, '0')}`;
const releaseNotes = notesArg || `Shri Ram Clothings POS v${version} (${relNumber}) — Online OTA Update & Windows Installers`;

const uploadFiles = [setupPath, ymlPath];
if (fs.existsSync(portablePath)) uploadFiles.push(portablePath);
if (fs.existsSync(blockmapPath)) uploadFiles.push(blockmapPath);

console.log(`Publishing ${GITHUB_REPO} release ${tag} (${relNumber})...`);
let exists = false;
try {
  execFileSync('gh', ['release', 'view', tag, '--repo', GITHUB_REPO], { stdio: 'ignore' });
  exists = true;
} catch {
  exists = false;
}

if (exists) {
  execFileSync(
    'gh',
    ['release', 'upload', tag, ...uploadFiles, '--repo', GITHUB_REPO, '--clobber'],
    { stdio: 'inherit' }
  );
  execFileSync(
    'gh',
    ['release', 'edit', tag, '--repo', GITHUB_REPO, '--title', `Shri Ram Clothings POS v${version} (${relNumber})`, '--notes', releaseNotes],
    { stdio: 'inherit' }
  );
} else {
  execFileSync(
    'gh',
    [
      'release',
      'create',
      tag,
      ...uploadFiles,
      '--repo',
      GITHUB_REPO,
      '--title',
      `Shri Ram Clothings POS v${version} (${relNumber})`,
      '--notes',
      releaseNotes,
    ],
    { stdio: 'inherit' }
  );
}

const baseDownload = `https://github.com/${GITHUB_REPO}/releases/download/${tag}`;
const payload = {
  version,
  release_number: relNumber,
  github_tag: tag,
  commit_sha: commitSha,
  installer_url: `${baseDownload}/${setupName}`,
  portable_url: fs.existsSync(portablePath) ? `${baseDownload}/${portableName}` : '',
  yml_url: `${baseDownload}/${ymlName}`,
  sha512_checksum: sha512,
  file_size_bytes: fileSize,
  release_notes: releaseNotes,
  rollout_stage: 'all',
};

(async () => {
  console.log(`Notifying backend ${BACKEND_URL}/api/pos-releases/ci-publish...`);
  const headers = { 'Content-Type': 'application/json' };
  if (process.env.POS_RELEASE_WEBHOOK_SECRET) {
    headers['X-POS-Release-Secret'] = process.env.POS_RELEASE_WEBHOOK_SECRET;
  }
  const res = await fetch(`${BACKEND_URL}/api/pos-releases/ci-publish`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`Backend notification returned HTTP ${res.status}: ${text}`);
    process.exit(1);
  }
  console.log('Published online release cleanly:', text);
})();
