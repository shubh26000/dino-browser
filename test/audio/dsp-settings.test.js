'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { FREQUENCIES, PRESET_NAMES, normalizeSettings, headroomDb } = require('../../audio/dsp');

test('settings are off by default and reject malformed preset and values', () => {
  const settings = normalizeSettings({
    enabled: 'true', preset: '__proto__', volume: Infinity, bands: [{ gain: '12' }, { gain: NaN }],
  });
  assert.equal(settings.enabled, false);
  assert.equal(settings.preset, 'flat');
  assert.equal(settings.volume, 1);
  assert.ok(settings.bands.every(({ gain }) => gain === 0));
  assert.deepEqual(settings.bands.map(({ frequency }) => frequency), FREQUENCIES);
});

test('processor clamps boost, band count, gain, frequency, Q and filter types', () => {
  const raw = { enabled: true, advanced: true, volume: 8, bands: Array.from({ length: 20 }, () => ({
    gain: 100, frequency: 28000, q: -1, type: 'notch',
  })) };
  const settings = normalizeSettings(raw);
  assert.equal(settings.volume, 2);
  assert.equal(settings.bands.length, 10);
  assert.deepEqual(settings.bands[0], { gain: 24, frequency: 20000, q: 0.1, type: 'lowshelf' });
  assert.equal(normalizeSettings({ bands: [{ gain: -100 }] }).bands[0].gain, -12);
  assert.equal(headroomDb(settings), -24);
  assert.equal(headroomDb({ ...settings, autoPreamp: false }), 0);
});

test('all named presets produce ten bounded bands and cannot share mutable settings', () => {
  for (const preset of PRESET_NAMES) {
    const first = normalizeSettings({ preset });
    const second = normalizeSettings({ preset });
    assert.equal(first.bands.length, 10);
    assert.ok(first.bands.every(({ gain }) => Math.abs(gain) <= 12));
    first.bands[0].gain = 18;
    assert.notEqual(second.bands[0].gain, 18);
  }
});
