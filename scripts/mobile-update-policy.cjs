const policy = require('./mobile-update-policy.json');
const { compareVersions, parseVersion } = require('./whats-new-versions.mjs');

function requiredUpdateMarker(channel, releaseVersion, settings = policy) {
  if (!Object.hasOwn(settings, channel)) throw new Error('Unknown update channel');
  const minimum = settings[channel];
  if (minimum === null) return '';
  if (!parseVersion(minimum) || compareVersions(minimum, releaseVersion) > 0 ||
      compareVersions(minimum, releaseVersion) === null) {
    throw new Error('Minimum supported version must be a valid version at or below the release');
  }
  return '<!-- christianapp-minimum-supported: ' + minimum.replace(/^v/i, '') + ' -->';
}

module.exports = { requiredUpdateMarker };
