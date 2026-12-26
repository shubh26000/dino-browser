(() => {
  if (window !== window.top || window.__dinoAudio) return;
  const bands = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  let config = { enabled: false, gain: 0, limiter: true, compare: false, bands: [] };
  let audio, graph, activeMedia, failedMedia, interval;
  let state = { mode: "off", input: 0, output: 0 };
  const rms = (analyser, samples) => {
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const sample of samples) sum += sample * sample;
    return Math.sqrt(sum / samples.length);
  };
  const ramp = (param, value) => param.setTargetAtTime(value, audio.currentTime, 0.025);
  const playing = e => e instanceof HTMLMediaElement && !e.paused && !e.ended;
  const allowed = e => {
    if (!e.isConnected || !playing(e) || e.muted || e.mediaKeys || e.srcObject || !e.currentSrc) return false;
    try {
      const source = new URL(e.currentSrc);
      return source.origin === location.origin && ["http:", "https:", "blob:"].includes(source.protocol);
    } catch (_) { return false; }
  };
  const stop = (mode, rememberFailure = false) => {
    if (graph) {
      const old = graph;
      graph = null;
      if (old.ownsMute && old.el.muted) old.el.muted = false;
      for (const node of old.nodes) node.disconnect();
      old.stream.getTracks().forEach(track => track.stop());
      if (rememberFailure) failedMedia = old.el;
    }
    state = { mode, input: 0, output: 0 };
  };
  const settings = () => {
    if (!graph) return;
    const g = graph;
    ramp(g.pre.gain, Math.pow(10, (config.gain || 0) / 20));
    for (let i = 0; i < bands.length; i++) ramp(g.filters[i].gain, config.bands[i] || 0);
    // Preserve the centre signal. At 100% width the matrix is the identity.
    const width = Math.max(0, Math.min(150, Number.isFinite(config.width) ? config.width : 100)) / 100;
    const bleed = config.crossfeed ? 0.15 : 0;
    ramp(g.same.gain, (1 + width) * .5 * (1 - bleed));
    ramp(g.other.gain, (1 - width) * .5 * (1 - bleed));
    ramp(g.feed.gain, bleed);
    ramp(g.comp.wet.gain, config.limiter ? 1 : 0);
    ramp(g.comp.dry.gain, config.limiter ? 0 : 1);
    ramp(g.eq.gain, config.compare ? 0 : 1);
    ramp(g.direct.gain, config.compare ? 1 : 0);
    ramp(g.volume.gain, g.ownsMute ? g.el.volume : 0);
  };
  const attach = el => {
    if (!config.enabled || graph || failedMedia === el) return;
    if (!allowed(el)) { state.mode = "direct"; return; }
    if (typeof el.captureStream !== "function" || typeof AudioContext !== "function") { state.mode = "unsupported"; return; }
    if (audio?.state !== "running") { state.mode = "gesture"; return; }
    let stream;
    try {
      stream = el.captureStream();
      stream.getVideoTracks().forEach(track => { stream.removeTrack(track); track.stop(); });
      if (!stream.getAudioTracks().some(track => track.readyState === "live")) {
        stream.getTracks().forEach(track => track.stop());
        state.mode = "direct";
        return;
      }
      const source = audio.createMediaStreamSource(stream);
      const meterIn = audio.createAnalyser(), meterOut = audio.createAnalyser();
      const pre = audio.createGain(), eq = audio.createGain(), direct = audio.createGain(), volume = audio.createGain();
      const limiter = audio.createDynamicsCompressor(), compWet = audio.createGain(), compDry = audio.createGain();
      const filters = bands.map(hz => {
        const filter = audio.createBiquadFilter();
        filter.type = "peaking"; filter.frequency.value = Math.min(hz, audio.sampleRate / 2 - 1); filter.Q.value = 1.1;
        return filter;
      });
      meterIn.fftSize = meterOut.fftSize = 256;
      limiter.threshold.value = -4; limiter.knee.value = 3; limiter.ratio.value = 18; limiter.attack.value = 0.005;
      volume.gain.value = 0;
      source.connect(meterIn); meterIn.connect(pre); meterIn.connect(direct);
      let tail = pre;
      for (const filter of filters) { tail.connect(filter); tail = filter; }
      // Upmix mono before splitting so speech stays centred in both ears.
      pre.channelCount = 2; pre.channelCountMode = "explicit";
      const same = audio.createGain(), other = audio.createGain(), feed = audio.createGain();
      const split = audio.createChannelSplitter(2), swap = audio.createChannelMerger(2);
      const low = audio.createBiquadFilter(), mix = audio.createGain();
      low.type = "lowpass"; low.frequency.value = 850; low.Q.value = -3;
      other.gain.value = feed.gain.value = 0;
      tail.connect(same); same.connect(mix); tail.connect(split);
      split.connect(swap, 0, 1); split.connect(swap, 1, 0);
      swap.connect(other); other.connect(mix);
      swap.connect(low); low.connect(feed); feed.connect(mix);
      mix.connect(limiter); mix.connect(compDry); limiter.connect(compWet);
      compWet.connect(eq); compDry.connect(eq); eq.connect(meterOut); direct.connect(meterOut);
      meterOut.connect(volume); volume.connect(audio.destination);
      graph = { el, stream, same, other, feed, src: el.currentSrc, pre, eq, direct, volume, filters, comp: { wet: compWet, dry: compDry },
        meterIn, meterOut, bufIn: new Float32Array(256), bufOut: new Float32Array(256),
        nodes: [same, other, feed, split, swap, low, mix, source, meterIn, meterOut, pre, eq, direct, volume, limiter, compWet, compDry, ...filters],
        ownsMute: false, signal: 0, started: performance.now() };
      state.mode = "checking"; settings();
    } catch (_) {
      stream?.getTracks().forEach(track => track.stop());
      stop("direct", true);
    }
  };
  const tick = () => {
    if (activeMedia && !activeMedia.isConnected) {
      stop("direct");
      activeMedia = failedMedia = undefined;
      return;
    }
    if (!graph) { if (activeMedia) attach(activeMedia); return; }
    const g = graph, now = performance.now();
    if (!config.enabled || audio.state !== "running" || !playing(g.el) || !g.el.isConnected ||
        g.el.currentSrc !== g.src || g.el.mediaKeys || g.el.srcObject ||
        (g.ownsMute && !g.el.muted) || (!g.ownsMute && g.el.muted)) {
      stop(config.enabled ? "direct" : "off"); return;
    }
    const input = rms(g.meterIn, g.bufIn), output = rms(g.meterOut, g.bufOut);
    if (input > 0.0004 && output > 0.00015) {
      g.signal = now;
      if (!g.ownsMute) {
        g.ownsMute = true;
        g.el.muted = true;
      }
    }
    if ((g.signal && now - g.signal > 1800) || (!g.signal && now - g.started > 2400)) {
      stop("direct", true); return;
    }
    if (g.ownsMute) ramp(g.volume.gain, g.el.volume);
    state = { mode: g.ownsMute ? (config.compare ? "compare" : "active") : "checking", input, output };
  };
  const resume = () => {
    if (!config.enabled) return;
    try {
      const context = audio ||= new AudioContext();
      context.resume().then(() => {
        if (context === audio && activeMedia) attach(activeMedia);
      }).catch(() => { if (context === audio) state.mode = "gesture"; });
    } catch (_) { state.mode = "unsupported"; }
  };
  document.addEventListener("playing", event => {
    if (!config.enabled || !(event.target instanceof HTMLMediaElement)) return;
    if (activeMedia !== event.target) { failedMedia = null; stop("direct"); }
    activeMedia = event.target;
    attach(activeMedia);
  }, true);
  document.addEventListener("loadstart", event => {
    if (event.target === activeMedia) {
      if (graph) stop("direct");
      failedMedia = null;
    }
  }, true);
  document.addEventListener("encrypted", event => {
    if (event.target === activeMedia) stop("direct", true);
  }, true);
  window.addEventListener("pointerup", resume, true);
  window.addEventListener("keydown", resume, true);
  const release = () => {
    clearInterval(interval);
    interval = undefined;
    stop("off");
    activeMedia = failedMedia = undefined;
    const context = audio;
    audio = undefined;
    if (context && context.state !== "closed") context.close().catch(() => {});
  };
  window.addEventListener("pagehide", release);
  window.addEventListener("pageshow", () => {
    if (config.enabled && !interval) {
      activeMedia = Array.from(document.querySelectorAll("audio,video")).find(playing);
      interval = setInterval(tick, 120);
    }
  });
  Object.defineProperty(window, "__dinoAudio", { value: Object.freeze({
    configure(next) {
      const wasEnabled = config.enabled;
      const returningToEq = config.compare && !next.compare;
      config = next;
      if (!next.enabled) { release(); return; }
      // A WebView capture can stop during comparison. Retry once when the
      // listener explicitly switches back, never in the meter loop.
      if (returningToEq && activeMedia && allowed(activeMedia)) failedMedia = null;
      if (!wasEnabled) {
        failedMedia = null;
        activeMedia = Array.from(document.querySelectorAll("audio,video")).find(playing);
      }
      if (!interval) interval = setInterval(tick, 120);
      if (!graph && activeMedia) attach(activeMedia);
      settings();
    },
    status() { return state; }
  }) });
})();
