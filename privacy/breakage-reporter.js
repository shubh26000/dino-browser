'use strict';

const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { getHostname } = require('./policy-store');

const MAX_BREAKAGE_REPORTS = 200;

class BreakageReporter {
  constructor({ userDataDir = null } = {}) {
    this.filePath = userDataDir ? path.join(userDataDir, 'breakage-reports.json') : null;
    this.reports = this.loadSync();
    this.writeQueue = Promise.resolve();
  }

  loadSync() {
    if (!this.filePath) return [];
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        return Array.isArray(parsed) ? parsed.slice(0, MAX_BREAKAGE_REPORTS) : [];
      }
    } catch {
      // Ignore corrupt local breakage report log.
    }
    return [];
  }

  async save() {
    if (!this.filePath) return;
    const snapshot = JSON.stringify(this.reports, null, 2);
    const write = async () => {
      await fsPromises.mkdir(path.dirname(this.filePath), { recursive: true });
      const tmp = `${this.filePath}.${randomUUID()}.tmp`;
      try {
        await fsPromises.writeFile(tmp, snapshot, 'utf8');
        await fsPromises.rename(tmp, this.filePath);
      } finally {
        await fsPromises.rm(tmp, { force: true });
      }
    };
    this.writeQueue = this.writeQueue.then(write, write);
    return this.writeQueue;
  }

  list() {
    return this.reports.map((entry) => ({ ...entry }));
  }

  async addReport({ urlOrHost, category = 'layout', note = '', policy = {} } = {}) {
    const host = getHostname(urlOrHost || '');
    if (!host) {
      throw new TypeError('A valid website hostname is required.');
    }
    const cleanCategory = ['layout', 'login', 'video', 'scripts', 'other'].includes(category) ? category : 'other';
    const cleanNote = typeof note === 'string' ? note.trim().slice(0, 300) : '';
    const entry = {
      id: randomUUID(),
      createdAt: Date.now(),
      host,
      category: cleanCategory,
      note: cleanNote,
      mode: policy.mode || 'standard',
      fingerprintProtection: policy.fingerprintProtection || 'standard',
      cookiePolicy: policy.cookiePolicy || 'block_third_party',
      blockScripts: Boolean(policy.blockScripts),
      youtubeAdBlocking: Boolean(policy.youtubeAdBlocking),
    };
    this.reports.unshift(entry);
    if (this.reports.length > MAX_BREAKAGE_REPORTS) {
      this.reports.length = MAX_BREAKAGE_REPORTS;
    }
    await this.save();
    return { entry, total: this.reports.length };
  }

  async clear() {
    this.reports = [];
    await this.save();
    return 0;
  }
}

module.exports = {
  BreakageReporter,
  MAX_BREAKAGE_REPORTS,
};
