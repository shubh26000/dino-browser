'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const adblocker = require('@ghostery/adblocker');
const { BUILTIN_RULES, matchesDomain } = require('../shields');
const { getHostname, getSiteKey } = require('./policy-store');

const RESOURCE_TYPE_MAP = {
  mainFrame: 'main_frame',
  subFrame: 'sub_frame',
  stylesheet: 'stylesheet',
  script: 'script',
  image: 'image',
  font: 'font',
  object: 'object',
  xhr: 'xmlhttprequest',
  ping: 'ping',
  cspReport: 'csp_report',
  media: 'media',
  webSocket: 'websocket',
  other: 'other',
};

const STARTER_RULES_PATH = path.join(__dirname, 'lists', 'starter-rules.txt');
const TRACKER_DOMAINS = new Set(BUILTIN_RULES.filter((r) => r.category === 'trackers').map((r) => r.domain));
const AD_DOMAINS = new Set(BUILTIN_RULES.filter((r) => r.category === 'ads').map((r) => r.domain));

function isThirdParty(requestUrl, topLevelUrl) {
  const reqSite = getSiteKey(requestUrl);
  const topSite = getSiteKey(topLevelUrl);
  if (!reqSite || !topSite) return true;
  return reqSite !== topSite;
}

function classifyBlockedDomain(hostname, customBlockedHosts = []) {
  if (customBlockedHosts.some((domain) => matchesDomain(hostname, domain))) {
    return 'custom';
  }
  if (AD_DOMAINS.has(hostname) || [...AD_DOMAINS].some((d) => matchesDomain(hostname, d))) {
    return 'ads';
  }
  if (TRACKER_DOMAINS.has(hostname) || [...TRACKER_DOMAINS].some((d) => matchesDomain(hostname, d))) {
    return 'trackers';
  }
  return 'trackers';
}

class PrivacyFilterEngine {
  constructor({ cacheDir = null } = {}) {
    this.cacheDir = cacheDir;
    this.starterRulesText = fs.readFileSync(STARTER_RULES_PATH, 'utf8');
    this.customHostsSignature = '';
    this.engine = null;
    this.genericCosmeticCss = '';
    this.customHosts = [];
    this.compiledRuleHash = '';
    this.lastMetrics = { parseMs: 0, fromCache: false, serializedBytes: 0 };
  }

  extractGenericCosmeticCss(rulesText) {
    const selectors = [];
    for (const rawLine of rulesText.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line.startsWith('##')) continue;
      const selector = line.slice(2).trim();
      if (!selector || /[{}<>\\]/.test(selector)) continue;
      selectors.push(selector);
      if (selectors.length >= 250) break;
    }
    return selectors.length ? `${selectors.join(', ')} { display: none !important; }` : '';
  }

  buildCombinedRules(customBlockedHosts = []) {
    const cleanCustom = Array.isArray(customBlockedHosts)
      ? customBlockedHosts.filter((h) => typeof h === 'string' && h.trim())
      : [];
    const customLines = cleanCustom.map((host) => `||${host.trim()}^`);
    return `${this.starterRulesText.trim()}\n${customLines.join('\n')}\n`;
  }

  initSync(customBlockedHosts = []) {
    this.customHosts = Array.isArray(customBlockedHosts) ? [...customBlockedHosts] : [];
    const rulesText = this.buildCombinedRules(this.customHosts);
    this.genericCosmeticCss = this.extractGenericCosmeticCss(rulesText);
    const hash = crypto.createHash('sha256').update(rulesText).digest('hex').slice(0, 24);
    this.compiledRuleHash = hash;

    const start = performance.now();
    if (this.cacheDir) {
      const binPath = path.join(this.cacheDir, `privacy-filter-cache-${hash}.bin`);
      try {
        if (fs.existsSync(binPath)) {
          const bytes = fs.readFileSync(binPath);
          this.engine = adblocker.FiltersEngine.deserialize(bytes);
          this.lastMetrics = {
            parseMs: Number((performance.now() - start).toFixed(2)),
            fromCache: true,
            serializedBytes: bytes.byteLength,
          };
          return this.lastMetrics;
        }
      } catch {
        // Recompile cleanly if cached engine binary is corrupt or incompatible.
      }
    }

    this.engine = adblocker.FiltersEngine.parse(rulesText, {
      loadNetworkFilters: true,
      loadCosmeticFilters: true,
      enableCompression: true,
    });
    const serialized = this.engine.serialize();
    this.lastMetrics = {
      parseMs: Number((performance.now() - start).toFixed(2)),
      fromCache: false,
      serializedBytes: serialized.byteLength,
    };

    if (this.cacheDir) {
      void this.persistCacheAsync(hash, serialized);
    }
    return this.lastMetrics;
  }

  async persistCacheAsync(hash, serialized) {
    try {
      await fsPromises.mkdir(this.cacheDir, { recursive: true });
      const target = path.join(this.cacheDir, `privacy-filter-cache-${hash}.bin`);
      const temp = `${target}.tmp`;
      await fsPromises.writeFile(temp, serialized);
      await fsPromises.rename(temp, target);
    } catch {
      // Cache persistence failure is non-fatal.
    }
  }

  updateCustomHosts(customBlockedHosts = []) {
    const sig = JSON.stringify(customBlockedHosts || []);
    if (sig === this.customHostsSignature && this.engine) return;
    this.customHostsSignature = sig;
    this.initSync(customBlockedHosts);
  }

  matchNetworkRequest({ url, topLevelUrl, resourceType, policy }) {
    if (!this.engine) this.initSync(this.customHosts);
    if (!policy || !policy.shieldsActive || resourceType === 'mainFrame') {
      return { blocked: false };
    }

    const hostname = getHostname(url);
    if (!hostname) return { blocked: false };

    const mappedType = RESOURCE_TYPE_MAP[resourceType] || 'other';
    const domain = getSiteKey(url);
    const sourceDomain = getSiteKey(topLevelUrl || url);
    const request = adblocker.Request.fromRawDetails({
      url,
      sourceUrl: topLevelUrl || url,
      domain,
      sourceDomain,
      type: mappedType,
    });
    const result = this.engine.match(request);
    if (!result || !result.match) {
      return { blocked: false };
    }
    if (result.exception) {
      return { blocked: false };
    }

    const category = classifyBlockedDomain(hostname, this.customHosts);
    if (category === 'ads' && policy.adsBlocking === false) return { blocked: false };
    if (category === 'trackers' && policy.trackersBlocking === false) return { blocked: false };

    return {
      blocked: true,
      category,
      domain: getSiteKey(hostname) || hostname,
      filter: result.filter ? result.filter.toString() : hostname,
      thirdParty: isThirdParty(url, topLevelUrl),
    };
  }

  getCosmetics({ url, classes = [], ids = [], policy }) {
    if (!this.engine) this.initSync(this.customHosts);
    if (!policy || !policy.shieldsActive || !policy.cosmeticFiltering) {
      return { styles: '', baseStyles: '' };
    }
    const hostname = getHostname(url);
    const domain = getSiteKey(url);
    if (!hostname) return { styles: '', baseStyles: '' };
    const isInitialBootstrap = (!Array.isArray(classes) || classes.length === 0) && (!Array.isArray(ids) || ids.length === 0);
    const { styles } = this.engine.getCosmeticsFilters({
      url,
      hostname,
      domain: domain || hostname,
      classes: Array.isArray(classes) ? classes.slice(0, 500) : [],
      ids: Array.isArray(ids) ? ids.slice(0, 200) : [],
      getBaseRules: isInitialBootstrap,
      getInjectionRules: false,
      getExtendedRules: false,
    });
    const parts = [];
    if (isInitialBootstrap && this.genericCosmeticCss) parts.push(this.genericCosmeticCss);
    if (styles) parts.push(styles);
    return {
      styles: parts.join('\n'),
    };
  }
}

module.exports = {
  PrivacyFilterEngine,
  classifyBlockedDomain,
  isThirdParty,
};
