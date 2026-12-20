/* global AudioContext Audio Blob MediaRecorder MediaSource MediaEncryptedEvent location fetch performance */
'use strict';

const tonePath = '/tone.wav';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const oneEvent = (target, name) => new Promise((resolve, reject) => {
  const timeout = setTimeout(() => {
    target.removeEventListener(name, complete);
    reject(new Error(`Timed out waiting for ${name}`));
  }, 2200);
  function complete(event) {
    clearTimeout(timeout);
    resolve(event);
  }
  target.addEventListener(name, complete, { once: true });
});

const startup = {
  mainWorldBeforeAuthor: window.audioLabMainMarker === true,
  isolatedMarkerVisible: window.audioLabIsolatedMarker === true,
  hasNode: typeof window.require === 'function' || typeof window.process !== 'undefined',
};
const firstDetached = new Audio();
startup.detachedSeenByMain = window.audioLabCreated === 1 && !firstDetached.isConnected;
if (new URL(location.href).searchParams.has('iframe')) {
  const iframe = document.createElement('iframe');
  iframe.src = new URLSearchParams(location.search).get('iframe');
  iframe.title = 'Audio frame fixture';
  document.body.append(iframe);
}

async function contextStates() {
  const ctx = new AudioContext();
  const initial = ctx.state;
  const attempted = await Promise.race([ctx.resume().then(() => ctx.state), wait(420).then(() => ctx.state)]);
  await ctx.close();
  return { initial, attempted, activeAtCall: navigator.userActivation.isActive };
}

async function makeSyntheticFile(ctx, withVideo) {
  const mime = withVideo ? 'video/webm;codecs=vp8,opus' : 'audio/webm;codecs=opus';
  if (!MediaRecorder.isTypeSupported(mime)) throw new Error('Synthetic WebM encoder unavailable');
  const oscillator = ctx.createOscillator();
  oscillator.frequency.value = 440;
  const quiet = ctx.createGain();
  quiet.gain.value = 0.025;
  const destination = ctx.createMediaStreamDestination();
  oscillator.connect(quiet).connect(destination);
  let draw;
  if (withVideo) {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 90;
    const painter = canvas.getContext('2d');
    const visual = canvas.captureStream(30);
    destination.stream.addTrack(visual.getVideoTracks()[0]);
    let lit = false;
    draw = setInterval(() => {
      lit = !lit;
      painter.fillStyle = lit ? '#8592bb' : '#202842';
      painter.fillRect(0, 0, 160, 90);
    }, 33);
  }
  const recorder = new MediaRecorder(destination.stream, { mimeType: mime });
  const chunks = [];
  recorder.addEventListener('dataavailable', (event) => { if (event.data.size) chunks.push(event.data); });
  const stopped = oneEvent(recorder, 'stop');
  oscillator.start();
  recorder.start();
  try {
    await wait(650);
    recorder.stop();
    await stopped;
    return { mime, blob: new Blob(chunks, { type: mime }) };
  } finally {
    oscillator.stop();
    clearInterval(draw);
    destination.stream.getTracks().forEach((track) => track.stop());
  }
}

function coarseRms(analyser) {
  const samples = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(samples);
  return Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
}

async function probe(options) {
  const ctx = new AudioContext({ latencyHint: options.latencyHint ?? 'interactive' });
  await ctx.resume();
  const element = options.video ? document.createElement('video') : new Audio();
  element.controls = true;
  element.loop = !options.mse;
  element.muted = Boolean(options.muted);
  element.volume = options.zero ? 0 : 1;
  if (options.cors) element.crossOrigin = 'anonymous';
  const result = { initialContext: ctx.state, enteredWithActivation: navigator.userActivation.isActive };
  let blobUrl;
  let oscillator;
  let source;
  let pip;
  let srcStream;
  try {
    if (options.ownGraph || options.stream) {
      oscillator = ctx.createOscillator();
      const volume = ctx.createGain();
      volume.gain.value = 0.02;
      if (options.stream) {
        const stream = ctx.createMediaStreamDestination();
        srcStream = stream.stream;
        oscillator.connect(volume).connect(stream);
        element.srcObject = srcStream;
      } else {
        oscillator.connect(volume).connect(ctx.destination);
      }
      oscillator.start();
    } else if (options.blob || options.mse || options.video) {
      if (options.blob) {
        blobUrl = URL.createObjectURL(await (await fetch(tonePath)).blob());
      } else {
        const media = await makeSyntheticFile(ctx, options.video);
        if (options.mse) {
          const sourceBuffer = new MediaSource();
          blobUrl = URL.createObjectURL(sourceBuffer);
          element.src = blobUrl;
          await oneEvent(sourceBuffer, 'sourceopen');
          const buf = sourceBuffer.addSourceBuffer(media.mime);
          const bytes = await media.blob.arrayBuffer();
          const appended = oneEvent(buf, 'updateend');
          buf.appendBuffer(bytes);
          await appended;
          sourceBuffer.endOfStream();
        } else {
          blobUrl = URL.createObjectURL(media.blob);
        }
      }
      if (!options.mse) element.src = blobUrl;
    } else {
      element.src = options.url || tonePath;
      if (options.fileHref) element.src = options.fileHref;
    }

    if (options.shadow) {
      const host = document.createElement('div');
      document.body.append(host);
      host.attachShadow({ mode: options.shadow }).append(element);
      result.discoverableByDocumentSelector = [...document.querySelectorAll('audio, video')].includes(element);
    } else if (options.attached) {
      if (options.late) await wait(120);
      document.body.append(element);
    }
    if (options.eme) {
      try {
        const access = await navigator.requestMediaKeySystemAccess('org.w3.clearkey', [{
          initDataTypes: ['cenc'], videoCapabilities: [{ contentType: 'video/mp4; codecs="avc1.42E01E"' }],
        }]);
        await element.setMediaKeys(await access.createMediaKeys());
        result.mediaKeysPresent = Boolean(element.mediaKeys);
      } catch (error) { result.mediaKeysError = error.name; }
      let sawEncryptedEvent = false;
      element.addEventListener('encrypted', () => { sawEncryptedEvent = true; }, { once: true });
      element.dispatchEvent(new MediaEncryptedEvent('encrypted', { initDataType: 'cenc' }));
      result.simulatedEncryptedSignal = sawEncryptedEvent;
    }

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    if (options.hook) {
      source = ctx.createMediaElementSource(element);
      const trim = ctx.createGain();
      trim.gain.value = 0.5;
      source.connect(trim);
      if (options.bench) {
        let tail = trim;
        for (const frequency of [31,62,125,250,500,1000,2000,4000,8000,16000]) {
          const node = ctx.createBiquadFilter();
          node.type = 'peaking';
          node.frequency.value = frequency;
          node.gain.value = -1;
          tail.connect(node);
          tail = node;
        }
        if (options.bench === 'hrtf') {
          const pan = ctx.createPanner();
          pan.panningModel = 'HRTF';
          tail.connect(pan);
          tail = pan;
        }
        if (options.bench !== 'eq') tail.connect(analyser).connect(ctx.destination);
        else tail.connect(ctx.destination);
      } else {
        trim.connect(analyser).connect(ctx.destination);
      }
    }
    if (!options.ownGraph) {
      await element.play();
      if (options.pip) {
        try {
          pip = await element.requestPictureInPicture();
          result.pip = !!pip;
        } catch (error) { result.pipError = error.name; }
      }
    }
    const startAt = element.currentTime;
    const samples = [];
    const rounds = options.bench ? 20 : 4;
    for (let i = 0; i < rounds; i += 1) {
      await wait(options.bench ? 50 : 45);
      if (options.hook && options.bench !== 'eq') samples.push(coarseRms(analyser));
    }
    result.firstRms = samples.length ? +Math.max(...samples).toFixed(6) : null;
    result.currentTimeAdvances = element.currentTime > startAt;
    if (options.duplicate) {
      try { ctx.createMediaElementSource(element); } catch (error) { result.secondSourceError = error.name; }
    }
    if (options.changeUrl) {
      element.src = options.changeUrl;
      await element.play();
      await wait(210);
      result.changedRms = +coarseRms(analyser).toFixed(6);
      result.changedTime = +(element.currentTime).toFixed(3);
    }
    result.contextState = ctx.state;
    result.sampleRate = ctx.sampleRate;
    result.baseLatencyMs = +(ctx.baseLatency * 1000).toFixed(3);
    result.outputLatencyMs = Number.isFinite(ctx.outputLatency) ? +(ctx.outputLatency * 1000).toFixed(3) : null;
    result.detached = !element.isConnected;
    return result;
  } catch (error) {
    return { ...result, error: error.name, message: error.message };
  } finally {
    if (pip && document.pictureInPictureElement) await document.exitPictureInPicture().catch(() => {});
    element.pause();
    element.remove();
    srcStream?.getTracks().forEach((track) => track.stop());
    oscillator?.stop();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    await ctx.close();
  }
}

async function capabilities() {
  const context = new AudioContext();
  const codecs = {};
  for (const [label, type] of [
    ['eac3', 'audio/mp4; codecs="ec-3"'], ['ac3', 'audio/mp4; codecs="ac-3"'],
    ['aac', 'audio/mp4; codecs="mp4a.40.2"'], ['opus', 'audio/webm; codecs="opus"'],
  ]) {
    async function decoding(spatialRendering) {
      try {
        const info = await navigator.mediaCapabilities.decodingInfo({
          type: 'media-source',
          audio: { contentType: type, channels: '6', bitrate: 384000, samplerate: 48000, spatialRendering },
        });
        return info.supported;
      } catch (error) { return error.name; }
    }
    // eslint-disable-next-line security/detect-object-injection -- Named measurement from the local benchmark.
    codecs[label] = {
      mse: MediaSource.isTypeSupported(type), decoding: await decoding(false), decodingSpatial: await decoding(true),
    };
  }
  const report = {
    destinationChannels: context.destination.channelCount, destinationMaxChannels: context.destination.maxChannelCount,
    sampleRate: context.sampleRate, codecs, deviceChangeEventSurface: 'ondevicechange' in navigator.mediaDevices,
    nativeHls: new Audio().canPlayType('application/vnd.apple.mpegurl'), systemSpatial: 'unknown',
  };
  await context.close();
  return report;
}

async function reversibleCapture(url = tonePath) {
  const context = new AudioContext();
  await context.resume();
  const element = new Audio(url);
  element.loop = true;
  const results = {};
  let stream;
  try {
    await element.play();
    stream = element.captureStream();
    if (!stream.getAudioTracks().length) {
      await Promise.race([oneEvent(stream, 'addtrack'), wait(400)]);
    }
    if (!stream.getAudioTracks().length) return { noTracks: true };
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    // This probe analyses the stream locally. It never routes a second copy to the output.
    await wait(150);
    results.unmuted = +coarseRms(analyser).toFixed(6);
    element.muted = true;
    await wait(160);
    results.muted = +coarseRms(analyser).toFixed(6);
    element.muted = false;
    await wait(160);
    results.unmutedAgain = +coarseRms(analyser).toFixed(6);
    results.mediaAdvanced = element.currentTime > 0.45;
    results.trackMuted = stream.getAudioTracks()[0]?.muted ?? null;
    return results;
  } catch (error) {
    return { error: error.name, message: error.message };
  } finally {
    element.muted = false;
    element.pause();
    stream?.getTracks().forEach((track) => track.stop());
    await context.close();
  }
}

async function manyMutedElements() {
  const fragment = document.createDocumentFragment();
  const elements = Array.from({ length: 32 }, () => {
    const element = new Audio(tonePath);
    element.preload = 'none';
    element.muted = true;
    element.loop = true;
    fragment.append(element);
    return element;
  });
  document.body.append(fragment);
  try {
    await Promise.allSettled(elements.map((element) => element.play()));
    await wait(140);
    return { created: elements.length, playing: elements.filter((element) => !element.paused).length,
      connected: elements.filter((element) => element.isConnected).length, hooked: 0 };
  } finally {
    elements.forEach((element) => { element.pause(); element.remove(); });
  }
}

async function reversibleSwitch(nextUrl) {
  const context = new AudioContext();
  await context.resume();
  const element = new Audio(tonePath);
  element.loop = true;
  let stream;
  let output;
  let restoredAt;
  let routeTransitionAt;
  try {
    await element.play();
    stream = element.captureStream();
    if (!stream.getAudioTracks().length) await oneEvent(stream, 'addtrack');
    const analyser = context.createAnalyser();
    output = context.createGain();
    output.gain.value = 0;
    context.createMediaStreamSource(stream).connect(analyser).connect(output).connect(context.destination);
    await wait(160);
    const before = coarseRms(analyser);
    if (before < 0.001) return { advanced: false, reason: 'no-analyser-signal' };
    const originalMuted = element.muted;
    const restore = (event) => {
      if (restoredAt !== undefined) return;
      output.gain.value = 0;
      element.muted = originalMuted;
      restoredAt = { event: event.type, delayMs: +(performance.now() - routeTransitionAt).toFixed(2) };
    };
    for (const type of ['emptied', 'loadstart', 'encrypted', 'error']) element.addEventListener(type, restore);
    stream.getAudioTracks()[0].addEventListener('mute', restore);
    element.muted = true;
    output.gain.value = 0.5;
    await wait(190);
    const during = coarseRms(analyser);
    routeTransitionAt = performance.now();
    element.src = nextUrl;
    await element.play();
    await wait(180);
    return {
      before: +before.toFixed(6), during: +during.toFixed(6), restoredAt,
      processedGainAfter: output.gain.value, directMutedAfter: element.muted,
      directPlaybackAdvanced: element.currentTime > 0.1,
    };
  } catch (error) {
    return { error: error.name, message: error.message };
  } finally {
    if (output) output.gain.value = 0;
    element.muted = false;
    element.pause();
    stream?.getTracks().forEach((track) => track.stop());
    await context.close();
  }
}

window.audioLabFixture = { startup, contextStates, probe, capabilities, reversibleCapture, manyMutedElements, reversibleSwitch };
