'use strict';

/* global performance, MutationObserver, PerformanceObserver, MediaSource */

// Runs inside every browser (Dino, Brave, Chrome) via addInitScript / Page.addScriptToEvaluateOnNewDocument.
function installYouTubeBenchProbe() {
  if (window.__dinoBenchInstalled) return;
  window.__dinoBenchInstalled = true;

  const state = {
    startedAtWall: Date.now(),
    navStartOrigin: performance.timeOrigin,
    longTasks: [],
    lcpMs: null,
    playerPresentMs: null,
    loadedMetadataMs: null,
    canPlayMs: null,
    firstPlayingMs: null,
    firstFrameMs: null,
    adsDetected: false,
    adsSeenMs: 0,
    adIntervals: [],
    adActiveSinceMs: null,
    stallCount: 0,
    stallDurationMs: 0,
    stallSinceMs: null,
    codecs: [],
    adSignals: [],
  };
  window.__dinoBenchState = state;

  try {
    if (typeof PerformanceObserver === 'function') {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          state.longTasks.push({ start: entry.startTime, dur: entry.duration });
        }
      }).observe({ type: 'longtask', buffered: true });

      new PerformanceObserver((list) => {
        const entries = list.getEntries();
        if (entries.length) {
          state.lcpMs = entries[entries.length - 1].startTime;
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    }
  } catch {
    // Some frames reject PerformanceObserver types.
  }

  try {
    if (typeof MediaSource === 'function' && MediaSource.prototype.addSourceBuffer) {
      const origAdd = MediaSource.prototype.addSourceBuffer;
      MediaSource.prototype.addSourceBuffer = function benchAddSourceBuffer(mime) {
        if (typeof mime === 'string' && !state.codecs.includes(mime)) {
          state.codecs.push(mime);
        }
        return origAdd.call(this, mime);
      };
    }
  } catch {
    // Ignore locked MediaSource.
  }

  function isAdCurrentlyVisible() {
    const player = document.querySelector('.html5-video-player');
    const byPlayer = Boolean(player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting')));
    const byBadge = Boolean(document.querySelector('.ytp-ad-player-overlay, .ytp-ad-badge, .ytp-ad-text, .ytp-ad-skip-button, .ytp-ad-skip-button-modern'));
    return byPlayer || byBadge;
  }

  function updateAdTracking() {
    const now = performance.now();
    const active = isAdCurrentlyVisible();
    if (active) {
      state.adsDetected = true;
      if (state.adActiveSinceMs === null) {
        state.adActiveSinceMs = now;
        const player = document.querySelector('.html5-video-player');
        state.adSignals.push({
          atMs: Math.round(now),
          classes: player ? player.className : '',
        });
      }
    } else if (state.adActiveSinceMs !== null) {
      const elapsed = Math.max(0, now - state.adActiveSinceMs);
      state.adsSeenMs += elapsed;
      state.adIntervals.push([Math.round(state.adActiveSinceMs), Math.round(now)]);
      state.adActiveSinceMs = null;
    }
  }

  const boundVideos = new WeakSet();
  function attachVideo(video) {
    if (!video || boundVideos.has(video)) return;
    boundVideos.add(video);
    if (state.playerPresentMs === null) {
      state.playerPresentMs = performance.now();
    }

    const markMetadata = () => {
      if (state.loadedMetadataMs === null && video.readyState >= 1 && !isAdCurrentlyVisible()) {
        state.loadedMetadataMs = performance.now();
      }
    };
    const markCanPlay = () => {
      if (state.canPlayMs === null && video.readyState >= 3 && !isAdCurrentlyVisible()) {
        state.canPlayMs = performance.now();
      }
    };
    let rvfcArmed = false;
    const armRvfc = () => {
      if (rvfcArmed || state.firstFrameMs !== null || typeof video.requestVideoFrameCallback !== 'function') return;
      rvfcArmed = true;
      video.requestVideoFrameCallback(() => {
        rvfcArmed = false;
        updateAdTracking();
        if (!isAdCurrentlyVisible() && video.videoWidth > 0 && video.readyState >= 2) {
          if (state.firstFrameMs === null) state.firstFrameMs = performance.now();
        } else {
          armRvfc();
        }
      });
    };

    const onPlaying = () => {
      updateAdTracking();
      if (state.stallSinceMs !== null) {
        state.stallDurationMs += Math.max(0, performance.now() - state.stallSinceMs);
        state.stallSinceMs = null;
      }
      if (state.firstPlayingMs === null && !isAdCurrentlyVisible()) {
        state.firstPlayingMs = performance.now();
      }
      armRvfc();
    };
    const onWaiting = () => {
      if (state.firstPlayingMs !== null && !isAdCurrentlyVisible()) {
        state.stallCount += 1;
        if (state.stallSinceMs === null) {
          state.stallSinceMs = performance.now();
        }
      }
    };

    video.addEventListener('loadedmetadata', markMetadata);
    video.addEventListener('canplay', markCanPlay);
    video.addEventListener('playing', onPlaying);
    video.addEventListener('waiting', onWaiting);
    markMetadata();
    markCanPlay();
    armRvfc();
    if (!video.paused) onPlaying();
  }

  function scan() {
    updateAdTracking();
    const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
    if (video) attachVideo(video);
  }

  const boot = () => {
    scan();
    const root = document.documentElement || document.body;
    if (root && typeof MutationObserver === 'function') {
      const obs = new MutationObserver(scan);
      obs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    setInterval(updateAdTracking, 200);
  };

  if (document.readyState === 'loading') {
    window.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }

  window.__dinoBenchRead = () => {
    updateAdTracking();
    const now = performance.now();
    let activeAdTail = 0;
    if (state.adActiveSinceMs !== null) {
      activeAdTail = Math.max(0, now - state.adActiveSinceMs);
    }
    let activeStallTail = 0;
    if (state.stallSinceMs !== null) {
      activeStallTail = Math.max(0, now - state.stallSinceMs);
    }
    const nav = performance.getEntriesByType('navigation')[0];
    const video = document.querySelector('video.html5-main-video') || document.querySelector('video');
    const q = video && typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null;
    const longTaskTotalMs = state.longTasks.reduce((sum, item) => sum + item.dur, 0);
    const longTaskMaxMs = state.longTasks.reduce((m, item) => Math.max(m, item.dur), 0);
    return {
      url: window.location.href,
      title: document.title,
      ttfbMs: nav ? Number(nav.responseStart.toFixed(1)) : null,
      domContentLoadedMs: nav ? Number(nav.domContentLoadedEventEnd.toFixed(1)) : null,
      loadEventMs: nav && nav.loadEventEnd > 0 ? Number(nav.loadEventEnd.toFixed(1)) : null,
      playerPresentMs: state.playerPresentMs !== null ? Number(state.playerPresentMs.toFixed(1)) : null,
      loadedMetadataMs: state.loadedMetadataMs !== null ? Number(state.loadedMetadataMs.toFixed(1)) : null,
      canPlayMs: state.canPlayMs !== null ? Number(state.canPlayMs.toFixed(1)) : null,
      firstPlayingMs: state.firstPlayingMs !== null ? Number(state.firstPlayingMs.toFixed(1)) : null,
      firstFrameMs: state.firstFrameMs !== null ? Number(state.firstFrameMs.toFixed(1)) : null,
      lcpMs: state.lcpMs !== null ? Number(state.lcpMs.toFixed(1)) : null,
      stallCount: state.stallCount,
      stallDurationMs: Number((state.stallDurationMs + activeStallTail).toFixed(1)),
      droppedFrames: q ? q.droppedVideoFrames : null,
      totalFrames: q ? q.totalVideoFrames : null,
      videoWidth: video ? video.videoWidth : 0,
      videoHeight: video ? video.videoHeight : 0,
      readyState: video ? video.readyState : 0,
      currentTime: video ? Number(video.currentTime.toFixed(2)) : 0,
      paused: video ? video.paused : true,
      codecs: [...state.codecs],
      longTaskCount: state.longTasks.length,
      longTaskTotalMs: Number(longTaskTotalMs.toFixed(1)),
      longTaskMaxMs: Number(longTaskMaxMs.toFixed(1)),
      adsDetected: state.adsDetected,
      adsSeenSeconds: Number(((state.adsSeenMs + activeAdTail) / 1000).toFixed(2)),
      adSignals: state.adSignals,
      ua: navigator.userAgent,
      uaBrands: navigator.userAgentData?.brands || null,
    };
  };
}

module.exports = {
  installYouTubeBenchProbe,
};
