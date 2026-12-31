'use strict';

// Mac builds without an Apple certificate: electron-builder edits the app after Electron signed it and
// doesn't sign it again, so Apple Silicon calls the download "damaged". An ad-hoc signature turns that into
// the usual "unidentified developer" prompt, which people can get past with right-click, Open.
// With a certificate (CSC_LINK set) electron-builder signs the app properly instead.
const { execFileSync } = require('node:child_process');
const path = require('node:path');

module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin' || process.env.CSC_LINK) return;
  const app = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
};
