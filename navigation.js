const SEARCH_ENGINES = {
  google: {
    home: 'https://www.google.com',
    search: 'https://www.google.com/search?q=',
  },
  bing: {
    home: 'https://www.bing.com',
    search: 'https://www.bing.com/search?q=',
  },
  duckduckgo: {
    home: 'https://duckduckgo.com',
    search: 'https://duckduckgo.com/?q=',
  },
};

function getSearchEngine(searchEngine = 'google') {
  return Object.hasOwn(SEARCH_ENGINES, searchEngine) ? Object.getOwnPropertyDescriptor(SEARCH_ENGINES, searchEngine)?.value : SEARCH_ENGINES.google;
}

function searchUrl(input, searchEngine) {
  return getSearchEngine(searchEngine).search + encodeURIComponent(input.trim().toWellFormed());
}

function normalizeAddress(input, searchEngine = 'google') {
  const engine = getSearchEngine(searchEngine);
  const value = input.trim().toWellFormed();
  const shortcut = /^@(youtube|github)\s+(.+)$/i.exec(value);
  if (shortcut) {
    const target = shortcut[1].toLowerCase() === 'youtube'
      ? 'https://www.youtube.com/results?search_query=' : 'https://github.com/search?q=';
    return target + encodeURIComponent(shortcut[2]);
  }
  if (!value) {
    return engine.home;
  }

  // Avoid WHATWG shorthand IPv4 coercion for ordinary numeric searches.
  const explicit = value.startsWith('//') || /^https?:\/\//i.test(value);
  const authority = value.replace(/^https?:\/\/|^\/\//i, '').split(/[/?#\\]/, 1)[0];
  const parts = authority.replace(/\.$/, '').split('.');
  const numericQuery = parts.length < 4 && parts.every(part => /^\d+$/.test(part));
  if ((!explicit && numericQuery) || /\s/.test(authority)) {
    return searchUrl(value, searchEngine);
  }

  try {
    const hasScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(value);
    const candidate = new URL(hasScheme ? value : `https://${value}`);
    const looksLikeHost = hasScheme
      || candidate.hostname.includes('.')
      || candidate.hostname === 'localhost'
      || candidate.hostname.startsWith('[');
    if (
      looksLikeHost
      && (candidate.protocol === 'http:' || candidate.protocol === 'https:')
    ) {
      return candidate.href;
    }
  } catch {
    // Treat invalid addresses as search terms.
  }

  return `${engine.search}${encodeURIComponent(value)}`;
}

function getHomeUrl(searchEngine = 'google') {
  return getSearchEngine(searchEngine).home;
}

function isAllowedNavigation(address) {
  try {
    const protocol = new URL(address).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

// Linux desktop launchers can supply multiple %U links. Keep switches out
// of tabs, and keep one-shot links out of the next app.relaunch invocation.
function splitLaunchArguments(argv) {
  const urls = [];
  const args = [];
  for (const arg of argv.slice(1)) {
    if (typeof arg !== 'string') continue;
    if (isAllowedNavigation(arg)) urls.push(arg);
    else args.push(arg);
  }
  return { urls, args };
}

function isAllowedViewSource(address) {
  if (typeof address !== 'string' || !address.startsWith('view-source:')) {
    return false;
  }
  return isAllowedNavigation(address.slice('view-source:'.length));
}

function isTrustedUiUrl(address, trustedUrl) {
  return address === trustedUrl;
}

function isCanceledNavigation(error) {
  return error?.code === 'ERR_ABORTED' || error?.errno === -3;
}

function describeNavigationError(errorCode, errorDescription, url) {
  const knownErrors = {
    [-106]: ['You’re offline', 'Check your internet connection, then try again.'],
    [-105]: ['We couldn’t find that site', 'Check the web address, or try again in a moment.'],
    [-102]: ['The connection was refused', 'The site refused the connection. You can reload to try again.'],
    [-101]: ['The connection was interrupted', 'The connection ended unexpectedly. You can reload to try again.'],
    [-118]: ['The site took too long to respond', 'The server did not respond in time. You can reload to try again.'],
    [-7]: ['The site took too long to respond', 'The server did not respond in time. You can reload to try again.'],
  };
  const isCertificateError = (errorCode <= -200 && errorCode >= -299)
    || /CERT|SSL/i.test(errorDescription || '');
  const [title, description] = isCertificateError
    ? ['The connection isn’t private', 'The site’s security certificate could not be verified. The browser blocked this connection.']
    : Object.getOwnPropertyDescriptor(knownErrors, errorCode)?.value || ['This page can’t be reached', 'Something interrupted the connection. Check the address and try again.'];
  return {
    title,
    description,
    code: errorDescription || `ERR_NETWORK_${Math.abs(errorCode)}`,
    url,
  };
}

module.exports = {
  splitLaunchArguments,
  describeNavigationError,
  getHomeUrl,
  isAllowedNavigation,
  isAllowedViewSource,
  isCanceledNavigation,
  isTrustedUiUrl,
  normalizeAddress,
  searchUrl,
};
