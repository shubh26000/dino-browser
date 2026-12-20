'use strict';

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted.at(base) + rest * (sorted[base + 1] - sorted.at(base));
  }
  return sorted.at(base);
}

function summarizeNumbers(values) {
  const clean = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!clean.length) {
    return { count: 0, median: null, q1: null, q3: null, iqr: null, p90: null, min: null, max: null };
  }
  const q1 = quantile(clean, 0.25);
  const median = quantile(clean, 0.5);
  const q3 = quantile(clean, 0.75);
  const p90 = quantile(clean, 0.9);
  return {
    count: clean.length,
    median: Number(median.toFixed(1)),
    q1: Number(q1.toFixed(1)),
    q3: Number(q3.toFixed(1)),
    iqr: Number((q3 - q1).toFixed(1)),
    p90: Number(p90.toFixed(1)),
    min: Number(clean[0].toFixed(1)),
    max: Number(clean[clean.length - 1].toFixed(1)),
  };
}

function formatStat(stat, unit = 'ms') {
  if (!stat || stat.count === 0 || stat.median === null) return '—';
  return `${stat.median}${unit} (IQR ${stat.iqr})`;
}

module.exports = {
  summarizeNumbers,
  formatStat,
};
