'use strict';

// electron-builder calls this with the Store build's AppxManifest.xml before packing it.
// Packaged apps only get the microphone if the manifest asks for it, and electron-builder 25 has no option for that.
const fs = require('node:fs');

module.exports = function appxManifestCreated(manifestPath) {
  const xml = fs.readFileSync(manifestPath, 'utf8');
  if (xml.includes('Name="microphone"')) return;
  fs.writeFileSync(manifestPath, xml.replace('</Capabilities>', '  <DeviceCapability Name="microphone"/>\n  </Capabilities>'));
};
