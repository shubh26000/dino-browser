'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsPromises = require('node:fs/promises');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const adblocker = require('@ghostery/adblocker');
const { BUILTIN_RULES, matchesDomain } = require('../shields');
const { getHostname, getSiteKey } = require('./policy-store');
const { ListsManager } = require('./lists-manager');
const { isYouTubeHostOrUrl } = require('./youtube-shields');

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
const YOUTUBE_RULES_PATH = path.join(__dirname, 'lists', 'youtube-rules.txt');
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

const SOCIAL_PROVIDER_CHECKS = {
  google: (hostname, url) => hostname === 'accounts.google.com' && /\/gsi(\/|$)/i.test(url),
  facebook: (hostname, url) => (
    hostname === 'connect.facebook.net'
    || ((hostname === 'www.facebook.com' || hostname === 'facebook.com')
      && (/\/plugins\//i.test(url) || /\/dialog\/oauth/i.test(url)))
  ),
  twitter: (hostname) => hostname === 'platform.twitter.com',
  linkedin: (hostname, url) => (
    hostname === 'platform.linkedin.com'
    || (hostname === 'snap.licdn.com' && /\/li\.lms-analytics\//i.test(url))
    || ((hostname === 'www.linkedin.com' || hostname === 'linkedin.com') && /\/embed/i.test(url))
  ),
};

function getSocialProvider(url) {
  const hostname = getHostname(url);
  if (!hostname) return null;
  for (const [provider, checker] of Object.entries(SOCIAL_PROVIDER_CHECKS)) {
    if (checker(hostname, url)) return provider;
  }
  return null;
}

function isSocialProviderAllowed(provider, policy) {
  if (!provider || !policy) return false;
  if (provider === 'google') return Boolean(policy.allowGoogleLogin);
  if (provider === 'facebook') return Boolean(policy.allowFacebookEmbeds);
  if (provider === 'twitter') return Boolean(policy.allowTwitterEmbeds);
  if (provider === 'linkedin') return Boolean(policy.allowLinkedinEmbeds);
  return false;
}

function splitSocialSections(socialText) {
  const sections = { google: [], facebook: [], twitter: [], linkedin: [] };
  let active = null;
  for (const rawLine of String(socialText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('!')) {
      const lower = line.toLowerCase();
      if (lower.includes('facebook')) active = 'facebook';
      else if (lower.includes('google')) active = 'google';
      else if (lower.includes('twitter')) active = 'twitter';
      else if (lower.includes('linkedin')) active = 'linkedin';
      continue;
    }
    // eslint-disable-next-line security/detect-object-injection -- Bundled provider or section identifier.
    if (active) sections[active].push(line);
  }
  return {
    google: sections.google.join('\n'),
    facebook: sections.facebook.join('\n'),
    twitter: sections.twitter.join('\n'),
    linkedin: sections.linkedin.join('\n'),
  };
}

class PrivacyFilterEngine {
  constructor({ cacheDir = null, listsManager = null } = {}) {
    this.cacheDir = cacheDir;
    this.listsManager = listsManager || new ListsManager();
    this.starterRulesText = fs.readFileSync(STARTER_RULES_PATH, 'utf8');
    this.customHostsSignature = '';
    this.engine = null;
    this.cookieEngine = null;
    this.cookieGenericCss = '';
    this.youtubeEngine = null;
    this.youtubeGenericCss = '';
    this.socialEngines = {};
    this.socialGenericCss = {};
    this.genericCosmeticCss = '';
    this.customHosts = [];
    this.lastSettings = {};
    this.compiledRuleHash = '';
    this.lastMetrics = { parseMs: 0, fromCache: false, serializedBytes: 0 };
  }

  extractGenericCosmeticCss(rulesText) {
    const selectors = [];
    for (const rawLine of String(rulesText || '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line.startsWith('##')) continue;
      const selector = line.slice(2).trim();
      if (!selector || /[{}<>\\]|@import|url\(/i.test(selector)) continue;
      selectors.push(selector);
      if (selectors.length >= 250) break;
    }
    return selectors.length ? `${selectors.join(', ')} { display: none !important; }` : '';
  }

  buildCombinedRules(customBlockedHosts = [], settings = {}) {
    const sections = this.listsManager.getActiveFilterSections(settings);
    const cleanCustomHosts = Array.isArray(customBlockedHosts)
      ? customBlockedHosts.filter((h) => typeof h === 'string' && h.trim())
      : [];
    const customHostLines = cleanCustomHosts.map((host) => `||${host.trim()}^`);
    const customFilterRules = Array.isArray(settings.customFilterRules)
      ? settings.customFilterRules.filter((line) => typeof line === 'string' && line.trim())
      : [];
    const optionalTexts = (sections.optional || []).map((entry) => entry.text.trim()).filter(Boolean);
    return [
      (sections.starter || this.starterRulesText).trim(),
      customHostLines.join('\n'),
      customFilterRules.join('\n'),
      ...optionalTexts,
    ].filter(Boolean).join('\n') + '\n';
  }

  initAuxiliaryEngines() {
    if (this.cookieEngine && this.youtubeEngine && Object.keys(this.socialEngines).length > 0) return;
    const sections = this.listsManager.getActiveFilterSections({});
    const cookieText = sections.cookies || '';
    this.cookieGenericCss = this.extractGenericCosmeticCss(cookieText);
    this.cookieEngine = adblocker.FiltersEngine.parse(cookieText, {
      loadNetworkFilters: true,
      loadCosmeticFilters: true,
      enableCompression: true,
    });

    let youtubeText = '';
    try {
      youtubeText = fs.readFileSync(YOUTUBE_RULES_PATH, 'utf8');
    } catch {
      youtubeText = '';
    }
    this.youtubeGenericCss = this.extractGenericCosmeticCss(youtubeText);
    this.youtubeEngine = adblocker.FiltersEngine.parse(youtubeText, {
      loadNetworkFilters: true,
      loadCosmeticFilters: true,
      enableCompression: true,
    });

    const socialByProvider = splitSocialSections(sections.social || '');
    this.socialEngines = {};
    this.socialGenericCss = {};
    for (const [provider, text] of Object.entries(socialByProvider)) {
      // eslint-disable-next-line security/detect-object-injection -- Bundled provider or section identifier.
      this.socialGenericCss[provider] = this.extractGenericCosmeticCss(text);
      // eslint-disable-next-line security/detect-object-injection -- Bundled provider or section identifier.
      this.socialEngines[provider] = adblocker.FiltersEngine.parse(text, {
        loadNetworkFilters: true,
        loadCosmeticFilters: true,
        enableCompression: true,
      });
    }
  }

  initSync(customBlockedHosts = [], settings = null) {
    this._baseCosmeticCache?.clear();
    this.customHosts = Array.isArray(customBlockedHosts) ? [...customBlockedHosts] : [];
    const effectiveSettings = settings && typeof settings === 'object' ? settings : this.lastSettings;
    this.lastSettings = { ...effectiveSettings, customBlockedHosts: [...this.customHosts] };
    this.initAuxiliaryEngines();

    const rulesText = this.buildCombinedRules(this.customHosts, this.lastSettings);
    this.genericCosmeticCss = this.extractGenericCosmeticCss(rulesText);
    const hash = crypto.createHash('sha256').update(rulesText).digest('hex').slice(0, 24);
    this.compiledRuleHash = hash;

    const start = performance.now();
    if (this.cacheDir) {
      const binPath = path.join(this.cacheDir, `privacy-filter-cache-${hash}.bin`);
      try {
        // eslint-disable-next-line security/detect-non-literal-fs-filename -- Compiled list cache in the application profile.
        if (fs.existsSync(binPath)) {
          // eslint-disable-next-line security/detect-non-literal-fs-filename -- Compiled list cache in the application profile.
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
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Compiled list cache in the application profile.
      await fsPromises.mkdir(this.cacheDir, { recursive: true });
      const target = path.join(this.cacheDir, `privacy-filter-cache-${hash}.bin`);
      const temp = `${target}.tmp`;
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Compiled list cache in the application profile.
      await fsPromises.writeFile(temp, serialized);
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- Compiled list cache in the application profile.
      await fsPromises.rename(temp, target);
    } catch {
      // Cache persistence failure is non-fatal.
    }
  }

  updateCustomHosts(customBlockedHosts = []) {
    this.updateFromSettings({ ...this.lastSettings, customBlockedHosts });
  }

  updateFromSettings(settings = {}, { force = false } = {}) {
    const customBlockedHosts = Array.isArray(settings.customBlockedHosts) ? settings.customBlockedHosts : [];
    const sig = JSON.stringify({
      customBlockedHosts,
      customFilterRules: settings.customFilterRules || [],
      enabledOptionalLists: settings.enabledOptionalLists || [],
      customFilterLists: settings.customFilterLists || [],
    });
    if (!force && sig === this.customHostsSignature && this.engine) return;
    this.customHostsSignature = sig;
    this.initSync(customBlockedHosts, settings);
  }

  matchNetworkRequest({ url, topLevelUrl, resourceType, policy }) {
    if (!this.engine) this.initSync(this.customHosts, this.lastSettings);
    if (!policy || !policy.shieldsActive || resourceType === 'mainFrame') {
      return { blocked: false };
    }

    const hostname = getHostname(url);
    if (!hostname) return { blocked: false };

    const explicitSocialProvider = getSocialProvider(url);
    if (explicitSocialProvider && isSocialProviderAllowed(explicitSocialProvider, policy)) {
      return { blocked: false };
    }

    const mappedType = Object.getOwnPropertyDescriptor(RESOURCE_TYPE_MAP, resourceType)?.value || 'other';
    const domain = getSiteKey(hostname);
    const sourceDomain = topLevelUrl ? getSiteKey(topLevelUrl) : domain;
    let matchUrl = url;
    const schemeIdx = url.indexOf('://');
    if (schemeIdx !== -1) {
      const slashIdx = url.indexOf('/', schemeIdx + 3);
      const authEnd = slashIdx === -1 ? url.length : slashIdx;
      const colonIdx = url.indexOf(':', schemeIdx + 3);
      if (colonIdx !== -1 && colonIdx < authEnd) {
        try {
          const parsedMatchUrl = new URL(url);
          if (parsedMatchUrl.port) {
            parsedMatchUrl.port = '';
            matchUrl = parsedMatchUrl.href;
          }
        } catch {
          matchUrl = url;
        }
      }
    }
    const request = adblocker.Request.fromRawDetails({
      url: matchUrl,
      sourceUrl: topLevelUrl || url,
      domain,
      sourceDomain,
      type: mappedType,
    });
    let result = this.engine.match(request);
    let matchedSocialProvider = null;
    let matchedYouTube = false;

    if ((!result || !result.match) && policy.youtubeAdBlocking && this.youtubeEngine && isYouTubeHostOrUrl(topLevelUrl || url)) {
      const ytMatch = this.youtubeEngine.match(request);
      if (ytMatch && ytMatch.match && !ytMatch.exception) {
        result = ytMatch;
        matchedYouTube = true;
      }
    }

    if (!result || !result.match) {
      for (const [provider, socialEngine] of Object.entries(this.socialEngines)) {
        if (isSocialProviderAllowed(provider, policy)) continue;
        const socialMatch = socialEngine.match(request);
        if (socialMatch && socialMatch.match && !socialMatch.exception) {
          result = socialMatch;
          matchedSocialProvider = provider;
          break;
        }
      }
    }

    if (!result || !result.match || result.exception) {
      return { blocked: false };
    }

    const category = matchedYouTube
      ? 'ads'
      : (matchedSocialProvider ? 'trackers' : classifyBlockedDomain(hostname, this.customHosts));
    if (category === 'ads' && policy.adsBlocking === false && !matchedYouTube) return { blocked: false };
    if (category === 'trackers' && policy.trackersBlocking === false && !matchedSocialProvider) return { blocked: false };

    return {
      blocked: true,
      category,
      socialProvider: matchedSocialProvider,
      domain: domain || hostname,
      filter: result.filter ? result.filter.toString() : hostname,
      thirdParty: isThirdParty(url, topLevelUrl),
    };
  }

  getCosmetics({ url, classes = [], ids = [], policy }) {
    if (!this.engine) this.initSync(this.customHosts, this.lastSettings);
    if (!policy || !policy.shieldsActive || !policy.cosmeticFiltering) {
      return { styles: '', baseStyles: '' };
    }
    const hostname = getHostname(url);
    const domain = getSiteKey(url);
    if (!hostname) return { styles: '', baseStyles: '' };
    const isInitialBootstrap = (!Array.isArray(classes) || classes.length === 0) && (!Array.isArray(ids) || ids.length === 0);
    if (isInitialBootstrap) {
      this._baseCosmeticCache ||= new Map();
      const cacheKey = `${hostname}|${policy.youtubeAdBlocking ? 1 : 0}|${policy.blockCookieBanners ? 1 : 0}|${policy.allowGoogleLogin ? 1 : 0}|${policy.allowFacebookEmbeds ? 1 : 0}|${policy.allowTwitterEmbeds ? 1 : 0}|${policy.allowLinkedinEmbeds ? 1 : 0}`;
      const cached = this._baseCosmeticCache.get(cacheKey);
      if (cached !== undefined) return cached;
    }
    const cosmeticQuery = {
      url,
      hostname,
      domain: domain || hostname,
      classes: Array.isArray(classes) ? classes.slice(0, 500) : [],
      ids: Array.isArray(ids) ? ids.slice(0, 200) : [],
      getBaseRules: isInitialBootstrap,
      getInjectionRules: false,
      getExtendedRules: false,
    };
    const parts = [];
    if (isInitialBootstrap && this.genericCosmeticCss) parts.push(this.genericCosmeticCss);
    const { styles } = this.engine.getCosmeticsFilters(cosmeticQuery);
    if (styles) parts.push(styles);

    for (const [provider, socialEngine] of Object.entries(this.socialEngines)) {
      if (isSocialProviderAllowed(provider, policy)) continue;
      // eslint-disable-next-line security/detect-object-injection -- Bundled provider or section identifier.
      if (isInitialBootstrap && this.socialGenericCss[provider]) {
        // eslint-disable-next-line security/detect-object-injection -- Bundled provider or section identifier.
        parts.push(this.socialGenericCss[provider]);
      }
      const socialResult = socialEngine.getCosmeticsFilters(cosmeticQuery);
      if (socialResult.styles) parts.push(socialResult.styles);
    }

    if (policy.blockCookieBanners && this.cookieEngine) {
      if (isInitialBootstrap && this.cookieGenericCss) {
        parts.push(this.cookieGenericCss);
      }
      const cookieResult = this.cookieEngine.getCosmeticsFilters(cosmeticQuery);
      if (cookieResult.styles) parts.push(cookieResult.styles);
    }

    if (policy.youtubeAdBlocking && this.youtubeEngine && isYouTubeHostOrUrl(url)) {
      if (isInitialBootstrap && this.youtubeGenericCss) {
        parts.push(this.youtubeGenericCss);
      }
      const ytResult = this.youtubeEngine.getCosmeticsFilters(cosmeticQuery);
      if (ytResult.styles) parts.push(ytResult.styles);
    }

    const resultObj = {
      styles: parts.filter(Boolean).join('\n'),
    };
    if (isInitialBootstrap) {
      if (this._baseCosmeticCache.size >= 256) this._baseCosmeticCache.clear();
      const cacheKey = `${hostname}|${policy.youtubeAdBlocking ? 1 : 0}|${policy.blockCookieBanners ? 1 : 0}|${policy.allowGoogleLogin ? 1 : 0}|${policy.allowFacebookEmbeds ? 1 : 0}|${policy.allowTwitterEmbeds ? 1 : 0}|${policy.allowLinkedinEmbeds ? 1 : 0}`;
      this._baseCosmeticCache.set(cacheKey, resultObj);
    }
    return resultObj;
  }
}

module.exports = {
  PrivacyFilterEngine,
  classifyBlockedDomain,
  getSocialProvider,
  isSocialProviderAllowed,
  isThirdParty,
  splitSocialSections,
};
