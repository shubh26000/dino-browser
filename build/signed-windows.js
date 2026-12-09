'use strict';

const { build } = require('../package.json');

const publisher = process.env.DINO_SIGNING_PUBLISHER?.trim();
if (!publisher) throw new Error('Set DINO_SIGNING_PUBLISHER to the certificate subject.');

const win = { ...build.win, forceCodeSigning: true, verifyUpdateCodeSignature: true };
switch (process.env.DINO_SIGNING_PROVIDER || 'certificate') {
  case 'azure':
    win.azureSignOptions = {
      publisherName: publisher,
      endpoint: process.env.DINO_SIGNING_ENDPOINT,
      codeSigningAccountName: process.env.DINO_SIGNING_ACCOUNT,
      certificateProfileName: process.env.DINO_SIGNING_PROFILE,
    };
    if (Object.values(win.azureSignOptions).some((value) => !value)) {
      throw new Error('Configure the Azure signing endpoint, account, and certificate profile.');
    }
    break;
  case 'certificate':
    if (!process.env.WIN_CSC_LINK) throw new Error('Configure WIN_CSC_LINK for Windows release signing.');
    win.signtoolOptions = { publisherName: publisher, signingHashAlgorithms: ['sha256'] };
    break;
  default:
    throw new Error('DINO_SIGNING_PROVIDER must be certificate or azure.');
}

module.exports = { ...build, win };
