const fs = require('node:fs/promises');
const path = require('node:path');

const MANIFEST_MAX_BYTES = 1024 * 1024;
const PERMISSION_LIMIT = 100;

async function inspectUnpackedExtension(directory) {
  if (typeof directory !== 'string' || !path.isAbsolute(directory) || directory.length > 4096) {
    throw new TypeError('Choose an unpacked extension folder on this computer.');
  }
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- User-selected extension directory and its manifest.
  const resolvedDirectory = await fs.realpath(directory);
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- User-selected extension directory and its manifest.
  const directoryStat = await fs.stat(resolvedDirectory);
  if (!directoryStat.isDirectory()) throw new TypeError('The selected extension path is not a folder.');
  const manifestPath = path.join(resolvedDirectory, 'manifest.json');
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- User-selected extension directory and its manifest.
  const manifestStat = await fs.stat(manifestPath);
  if (!manifestStat.isFile() || manifestStat.size > MANIFEST_MAX_BYTES) {
    throw new TypeError('The extension manifest must be a file smaller than 1 MB.');
  }
  let manifest;
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- User-selected extension directory and its manifest.
    const rawManifest = (await fs.readFile(manifestPath, 'utf8')).replace(/^\uFEFF/, '');
    manifest = JSON.parse(rawManifest);
  } catch (error) {
    throw new TypeError('The selected extension has an invalid manifest.json.', { cause: error });
  }
  if (
    !manifest
    || typeof manifest !== 'object'
    || Array.isArray(manifest)
    || ![2, 3].includes(manifest.manifest_version)
    || typeof manifest.name !== 'string'
    || !manifest.name.trim()
    || manifest.name.length > 120
    || typeof manifest.version !== 'string'
    || manifest.version.length > 80
  ) {
    throw new TypeError('The extension manifest needs a name, version, and Manifest V2 or V3.');
  }
  const basePermissions = manifest.permissions ?? [];
  const optionalPermissions = manifest.optional_permissions ?? [];
  const baseHostPermissions = manifest.host_permissions ?? [];
  const optionalHostPermissions = manifest.optional_host_permissions ?? [];
  const contentScripts = manifest.content_scripts ?? [];
  if (
    !Array.isArray(basePermissions)
    || !Array.isArray(optionalPermissions)
    || !Array.isArray(baseHostPermissions)
    || !Array.isArray(optionalHostPermissions)
    || !Array.isArray(contentScripts)
    || contentScripts.some((entry) => !entry || typeof entry !== 'object' || Array.isArray(entry) || (entry.matches !== undefined && !Array.isArray(entry.matches)))
  ) {
    throw new TypeError('The extension manifest has an invalid permissions list.');
  }
  const contentScriptMatches = contentScripts.flatMap((entry) => entry.matches ?? []);
  const permissions = [...new Set([...basePermissions, ...optionalPermissions])];
  const hostPermissions = [...new Set([...baseHostPermissions, ...optionalHostPermissions, ...contentScriptMatches])];
  if (
    permissions.length > PERMISSION_LIMIT
    || hostPermissions.length > PERMISSION_LIMIT
    || [...permissions, ...hostPermissions].some((permission) => typeof permission !== 'string' || permission.length > 300)
  ) {
    throw new TypeError('The extension manifest has an invalid permissions list.');
  }
  return {
    path: resolvedDirectory,
    name: manifest.name.trim(),
    version: manifest.version,
    manifestVersion: manifest.manifest_version,
    permissions,
    hostPermissions,
  };
}

module.exports = { inspectUnpackedExtension };
