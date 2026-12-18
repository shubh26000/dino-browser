(() => {
    'use strict';
    if (window !== window.top || !/(^|\.)youtube\.com$/.test(location.hostname)) return;
    if (window.__dinoYouTubeAdFilter) return;

    const placements = ['adPlacements', 'playerAds', 'adSlots'];
    function prunePlayerResponse(response) {
        if (!response || typeof response !== 'object') return response;
        for (const player of [response, response.playerResponse]) {
            if (!player || typeof player !== 'object') continue;
            for (const field of placements) Reflect.deleteProperty(player, field);
        }
        return response;
    }

    let active = true;
    const originalJson = Response.prototype.json;
    function readPlayerJson(...args) {
        const response = originalJson.apply(this, args);
        if (!active || !this.url) return response;
        const url = new URL(this.url);
        if (url.pathname !== '/youtubei/v1/player') return response;
        if (url.origin !== location.origin && url.hostname !== 'youtubei.googleapis.com') return response;
        return response.then(value => active ? prunePlayerResponse(value) : value);
    }
    Response.prototype.json = readPlayerJson;

    const initialKey = 'ytInitialPlayerResponse';
    const initialDescriptor = Object.getOwnPropertyDescriptor(window, initialKey);
    let initialValue = prunePlayerResponse(window[initialKey]);
    const readInitial = () => initialValue;
    if (!initialDescriptor || (initialDescriptor.configurable && initialDescriptor.writable)) {
        Object.defineProperty(window, initialKey, {
            configurable: true,
            enumerable: initialDescriptor?.enumerable ?? true,
            get: readInitial,
            set(value) { initialValue = prunePlayerResponse(value); }
        });
    }

    const style = document.createElement('style');
    style.textContent = [
        'ytd-ad-slot-renderer', 'ytd-display-ad-renderer', 'ytd-in-feed-ad-layout-renderer',
        'ytm-ad-slot-renderer', 'ytm-promoted-video-renderer', 'ytm-promoted-sparkles-web-renderer'
    ].join(',') + '{display:none!important}';

    const clicked = new WeakSet();
    let player;
    let timer;
    function checkPlayer() {
        clearTimeout(timer);
        if (!active || !player?.classList.contains('ad-showing')) return;
        const buttons = player.querySelectorAll('button.ytp-ad-skip-button-modern, button.ytp-ad-skip-button, .ytp-ad-skip-button-container button');
        for (const skip of buttons) {
            if (!skip.disabled && skip.getClientRects().length && !clicked.has(skip)) {
                clicked.add(skip);
                skip.click();
                break;
            }
        }
        timer = setTimeout(checkPlayer, 300);
    }

    const observer = new MutationObserver(checkPlayer);
    function bindPlayer() {
        if (!style.isConnected && document.head) document.head.append(style);
        const next = document.querySelector('.html5-video-player');
        if (next !== player) {
            observer.disconnect();
            player = next;
            if (player) observer.observe(player, { attributes: true, attributeFilter: ['class'] });
        }
        checkPlayer();
    }
    document.addEventListener('DOMContentLoaded', bindPlayer, { once: true });
    document.addEventListener('yt-navigate-finish', bindPlayer);
    document.addEventListener('loadedmetadata', bindPlayer, true);
    bindPlayer();

    window.__dinoYouTubeAdFilter = () => {
        active = false;
        clearTimeout(timer);
        observer.disconnect();
        document.removeEventListener('DOMContentLoaded', bindPlayer);
        document.removeEventListener('yt-navigate-finish', bindPlayer);
        document.removeEventListener('loadedmetadata', bindPlayer, true);
        style.remove();
        if (Response.prototype.json === readPlayerJson) Response.prototype.json = originalJson;
        if (Object.getOwnPropertyDescriptor(window, initialKey)?.get === readInitial) {
            if (initialDescriptor) {
                Object.defineProperty(window, initialKey, { ...initialDescriptor, value: initialValue });
            } else if (initialValue === undefined) {
                delete window[initialKey];
            } else {
                Object.defineProperty(window, initialKey, { configurable: true, writable: true, enumerable: true, value: initialValue });
            }
        }
        delete window.__dinoYouTubeAdFilter;
    };
})();
