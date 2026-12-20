/* global OfflineAudioContext */
'use strict';

const { FREQUENCIES, PRESET_NAMES, normalizeSettings, headroomDb, createGraph } = globalThis.DinoAudioDsp;
const sampleRate = 48000;
const sampleCount = 36000;

function amplitudeAt(samples, frequency) {
  const start = Math.floor(samples.length / 2);
  let sine = 0;
  let cosine = 0;
  for (let i = start; i < samples.length; i += 1) {
    const phase = 2 * Math.PI * frequency * i / sampleRate;
    sine += samples.at(i) * Math.sin(phase);
    cosine += samples.at(i) * Math.cos(phase);
  }
  return 2 * Math.hypot(sine, cosine) / (samples.length - start);
}

async function render(options, frequency, level, change = false) {
  const context = new OfflineAudioContext(1, sampleCount, sampleRate);
  const settings = normalizeSettings(options);
  const graph = createGraph(context, settings);
  const src = context.createBufferSource();
  const signal = context.createBuffer(1, sampleCount, sampleRate);
  const original = signal.getChannelData(0);
  // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
  for (let i = 0; i < sampleCount; i += 1) original[i] = level * Math.sin(2 * Math.PI * frequency * i / sampleRate);
  src.buffer = signal;
  src.connect(graph.input);
  graph.output.connect(context.destination);
  const db = (g) => 20 * Math.log10(g);
  const frequencies = new Float32Array([frequency]);
  const magnitude = new Float32Array(1);
  const phase = new Float32Array(1);
  let expectedDb = settings.enabled ? headroomDb(settings) + db(settings.volume) : 0;
  if (settings.enabled) {
    for (const band of graph.filters) {
      band.getFrequencyResponse(frequencies, magnitude, phase);
      expectedDb += db(magnitude[0]);
    }
  }
  if (change) {
    void context.suspend(0.3).then(() => {
      graph.configure({ ...options, volume: 1.6, preset: 'treble' });
      return context.resume();
    });
  }
  src.start();
  const rendered = (await context.startRendering()).getChannelData(0);
  let peak = 0;
  let bypassError = 0;
  let largestStep = 0;
  for (let i = 0; i < rendered.length; i += 1) {
    peak = Math.max(peak, Math.abs(rendered.at(i)));
    bypassError = Math.max(bypassError, Math.abs(rendered.at(i) - original.at(i)));
    if (i > 0) largestStep = Math.max(largestStep, Math.abs(rendered.at(i) - rendered[i - 1]));
  }
  return {
    peak,
    bypassError,
    largestStep,
    gainErrorDb: Math.abs(db(amplitudeAt(rendered, frequency) / amplitudeAt(original, frequency)) - expectedDb),
  };
}

async function stereo(spatial) {
  const context = new OfflineAudioContext(2, 24000, sampleRate);
  const graph = createGraph(context, { enabled: true });
  graph.spatialize(spatial);
  const signal = context.createBuffer(2, 24000, sampleRate);
  const left = signal.getChannelData(0);
  // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
  for (let i = 0; i < left.length; i += 1) left[i] = 0.05 * Math.sin(2 * Math.PI * 440 * i / sampleRate);
  const source = context.createBufferSource();
  source.buffer = signal;
  source.connect(graph.input);
  graph.output.connect(context.destination);
  source.start();
  const output = await context.startRendering();
  return [0, 1].map((channel) => amplitudeAt(output.getChannelData(channel), 440));
}

async function surround(channels) {
  const context = new OfflineAudioContext(channels, 24000, sampleRate);
  const graph = createGraph(context, { enabled: true });
  graph.spatialize({ spatial: 'off', sourceChannels: channels, outputChannels: channels });
  const signal = context.createBuffer(channels, 24000, sampleRate);
  const frequencies = Array.from({ length: channels }, (_, index) => 200 * (index + 1));
  for (const [channel, frequency] of frequencies.entries()) {
    const samples = signal.getChannelData(channel);
    // eslint-disable-next-line security/detect-object-injection -- Numeric array index, not a property name.
    for (let i = 0; i < samples.length; i += 1) samples[i] = 0.025 * Math.sin(2 * Math.PI * frequency * i / sampleRate);
  }
  const source = context.createBufferSource();
  source.buffer = signal;
  source.connect(graph.input);
  graph.output.connect(context.destination);
  source.start();
  const output = await context.startRendering();
  let minSignal = Infinity;
  let maxLeakage = 0;
  for (const [channel, frequency] of frequencies.entries()) {
    const samples = output.getChannelData(channel);
    minSignal = Math.min(minSignal, amplitudeAt(samples, frequency));
    for (const other of frequencies) {
      if (other !== frequency) maxLeakage = Math.max(maxLeakage, amplitudeAt(samples, other));
    }
  }
  return { channels, minSignal, maxLeakage };
}

async function impulseSample(enabled) {
  const context = new OfflineAudioContext(1, 4096, sampleRate);
  const graph = createGraph(context, { enabled });
  const buffer = context.createBuffer(1, 4096, sampleRate);
  // Start after the graph has processed several silent render quanta.
  buffer.getChannelData(0)[1024] = 0.25;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(graph.input);
  graph.output.connect(context.destination);
  source.start();
  const samples = (await context.startRendering()).getChannelData(0);
  const arrival = samples.findIndex((value) => Math.abs(value) > 0.04);
  if (arrival < 0) throw new Error(`No impulse detected in the ${enabled ? 'processed' : 'dry'} output`);
  return arrival;
}

globalThis.measureOfflineDsp = async function measureOfflineDsp() {
  const profiles = PRESET_NAMES.map((preset) => ({ preset, enabled: true }));
  for (let seed = 1; seed <= 4; seed += 1) {
    let state = seed;
    profiles.push({ enabled: true, bands: FREQUENCIES.map(() => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return { gain: (state / 2 ** 32) * 18 - 9 };
    }) });
  }
  let maxGainErrorDb = 0;
  let worstFrequency = null;
  for (const profile of profiles) {
    for (const frequency of FREQUENCIES) {
      const checked = await render(profile, frequency, 0.01);
      if (checked.gainErrorDb > maxGainErrorDb) {
        maxGainErrorDb = checked.gainErrorDb;
        worstFrequency = frequency;
      }
    }
  }
  const hot = await render({ enabled: true, volume: 2, autoPreamp: false, preset: 'bass' }, 62, 0.99);
  const bypass = await render({ enabled: false, volume: 2, preset: 'bass' }, 1000, 0.99);
  const changed = await render({ enabled: true, preset: 'flat' }, 120, 0.2, true);
  const monoWidth = await stereo({ spatial: 'wide', width: 0 });
  const centeredCrossfeed = await stereo({ spatial: 'off', crossfeed: true });
  const stereoPass = await stereo({ spatial: 'off' });
  const surroundPass = [await surround(6), await surround(8)];
  const digitalDelayMs = ((await impulseSample(true)) - (await impulseSample(false))) / sampleRate * 1000;
  return {
    profiles: profiles.length, measurements: profiles.length * FREQUENCIES.length,
    maxGainErrorDb, worstFrequency, hotPeak: hot.peak,
    bypassMaxSampleError: bypass.bypassError, smoothedChangeMaxSampleStep: changed.largestStep,
    stereoWidthBalanced: Math.abs(monoWidth[0] - monoWidth[1]) < 0.001 && monoWidth[0] > 0.02,
    crossfeedRightChannel: centeredCrossfeed[1],
    stereoOffRightChannel: stereoPass[1],
    surroundPass,
    digitalDelayMs,
  };
};
