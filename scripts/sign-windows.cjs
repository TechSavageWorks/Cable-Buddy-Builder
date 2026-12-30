'use strict';
// electron-builder calls this for every Windows executable it makes: the app inside the portable package and the
// portable EXE itself. In the release workflow (CBB_SIGN=1) each one is signed with Azure Artifact Signing and its
// signature must then be Valid (and from SIGNER, when set), or the build stops. Anywhere else (local and CI builds)
// it leaves files unsigned.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { reuseHelper } = require('./reuse-signed.cjs');

// Windows PowerShell 5.1 started from PowerShell 7 inherits PowerShell 7's PSModulePath, tries to load PowerShell 7's
// Microsoft.PowerShell.Security and fails, so Get-AuthenticodeSignature is missing. Without PSModulePath it uses its own.
function checkEnv(env, file) {
  const clean = { ...env, CBB_SIGNED_FILE: file };
  for (const key of Object.keys(clean)) if (/^psmodulepath$/i.test(key)) delete clean[key];
  return clean;
}

// Returns "<Status>|<signer subject>", for example "Valid|CN=James Paull, ...".
function readSignature(file) {
  return execFileSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
    '$s = Get-AuthenticodeSignature -LiteralPath $env:CBB_SIGNED_FILE; "$($s.Status)|$($s.SignerCertificate.Subject)"'],
  { env: checkEnv(process.env, file), encoding: 'utf8' }).trim();
}

async function sign(config) {
  const file = config.path;
  if (process.env.CBB_SIGN !== '1') {
    console.log('  unsigned build (CBB_SIGN is not 1): ' + path.basename(file));
    return;
  }
  for (const name of ['SIGN_ENDPOINT', 'SIGN_ACCOUNT', 'SIGN_PROFILE']) if (!process.env[name]) throw new Error(name + ' is not set');
  // electron-builder's own elevate.exe is the same file in every release: keep the signature it already has.
  const reused = process.env.RESIGN !== '1' && reuseHelper(file);
  if (reused) console.log('  reusing the signed ' + path.basename(file) + ' from the latest release');
  else execFileSync('sign', ['code', 'trusted-signing', file,
    '--trusted-signing-endpoint', process.env.SIGN_ENDPOINT,
    '--trusted-signing-account', process.env.SIGN_ACCOUNT,
    '--trusted-signing-certificate-profile', process.env.SIGN_PROFILE,
    '--description', 'Cable Buddy Builder', '--description-url', 'https://github.com/TechSavageWorks/Cable-Buddy-Builder'], { stdio: 'inherit' });
  const status = readSignature(file);
  console.log('  signature of ' + path.basename(file) + ': ' + status);
  const expected = 'Valid|' + (process.env.SIGNER || '');
  if (process.env.SIGNER ? status !== expected : !status.startsWith('Valid|')) throw new Error('The signature of ' + file + ' is not valid: ' + status);
  fs.mkdirSync('dist', { recursive: true });
  fs.appendFileSync(path.join('dist', 'signed-files.txt'), path.basename(file) + '\n');
}

module.exports = sign;
module.exports.checkEnv = checkEnv;
module.exports.readSignature = readSignature;
