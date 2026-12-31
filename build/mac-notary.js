'use strict';
const { execFileSync } = require('node:child_process');

// The profile names credentials already stored in the build Mac's Keychain.
function signingOptions(env) {
  const team = env.DINO_MAC_TEAM_ID;
  const profile = env.DINO_MAC_NOTARY_PROFILE;
  if (!team && !profile) return null;
  if (!/^[A-Z0-9]{10}$/.test(team || '')) throw new Error('Invalid Apple Developer Team ID');
  if (!profile?.trim()) throw new Error('Set DINO_MAC_NOTARY_PROFILE for Developer ID distribution.');
  return { team, profile };
}

function notarize(kind, app, file, env = process.env, run = execFileSync) {
  const options = signingOptions(env);
  if (!options || !['app', 'dmg'].includes(kind)) throw new Error('Expected a configured Developer ID build');
  const { team, profile } = options;
  // Require the same certificate on the disk image and the contained app.
  const requirement = 'anchor apple generic and certificate leaf[subject.OU] = "' + team +
    '" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists';
  const verify = target => run('codesign', ['--verify', '--strict', '-R', requirement, target], { stdio: 'inherit' });
  verify(app);
  const target = kind === 'app' ? app : file;
  if (kind === 'app') {
    run('ditto', ['-c', '-k', '--keepParent', app, file]);
  } else {
    const identity = env.DINO_MAC_DMG_IDENTITY;
    if (!identity?.startsWith('Developer ID Application: ') || !identity.endsWith('(' + team + ')')) {
      throw new Error('Missing matching Developer ID Application identity');
    }
    run('codesign', ['--sign', identity, '--timestamp', file], { stdio: 'inherit' });
    verify(file);
  }
  const result = JSON.parse(run('xcrun', ['notarytool', 'submit', file, '--keychain-profile', profile,
    '--wait', '--output-format', 'json'], { encoding: 'utf8' }));
  if (result.status !== 'Accepted') {
    throw new Error('Apple did not accept the ' + kind + ' submission. Review notarytool log for ' + result.id);
  }
  for (const action of ['staple', 'validate']) {
    run('xcrun', ['stapler', action, target], { stdio: 'inherit' });
  }
  verify(target);
  const assessment = kind === 'app' ? ['--type', 'execute'] : ['--type', 'open', '--context', 'context:primary-signature'];
  run('spctl', ['--assess', '--verbose=2', ...assessment, target], { stdio: 'inherit' });
}

if (require.main === module) notarize(...process.argv.slice(2, 5));
module.exports = { signingOptions, notarize };
