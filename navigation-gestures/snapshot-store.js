'use strict';

class SnapshotStore {
  constructor(options = {}) {
    this.maxTotalBytes = Number.isFinite(options.maxTotalBytes) ? options.maxTotalBytes : 50 * 1024 * 1024;
    this.maxEntries = Number.isInteger(options.maxEntries) ? options.maxEntries : 180;
    this.jpegQuality = Number.isInteger(options.jpegQuality) ? options.jpegQuality : 80;
    this.entries = new Map(); // key: `${tabId}:${entryUid}` -> { tabId, entryUid, dataUrl, width, height, bytes, ts }
    this.totalBytes = 0;
  }

  static makeKey(tabId, entryUid) {
    return `${tabId}:${entryUid}`;
  }

  get(tabId, entryUid) {
    if (!tabId || !entryUid) return null;
    const key = SnapshotStore.makeKey(tabId, entryUid);
    const hit = this.entries.get(key);
    if (!hit) return null;
    // Refresh LRU order
    this.entries.delete(key);
    this.entries.set(key, hit);
    return hit;
  }

  setFromNativeImage(tabId, entryUid, nativeImage) {
    if (!tabId || !entryUid || !nativeImage || typeof nativeImage.isEmpty !== 'function' || nativeImage.isEmpty()) {
      return null;
    }
    const size = nativeImage.getSize();
    if (!size || size.width < 1 || size.height < 1) return null;
    const targetWidth = Math.max(1, Math.min(960, Math.round(size.width * 0.5)));
    const resized = targetWidth < size.width
      ? nativeImage.resize({ width: targetWidth, quality: 'good' })
      : nativeImage;
    const finalSize = resized.getSize();
    const buf = resized.toJPEG(this.jpegQuality);
    if (!buf || buf.length === 0) return null;
    const dataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
    return this.setRaw(tabId, entryUid, {
      dataUrl,
      width: finalSize.width,
      height: finalSize.height,
      bytes: dataUrl.length,
    });
  }

  setRaw(tabId, entryUid, payload) {
    if (!tabId || !entryUid || !payload || typeof payload.dataUrl !== 'string') return null;
    const key = SnapshotStore.makeKey(tabId, entryUid);
    const prev = this.entries.get(key);
    if (prev) {
      this.totalBytes -= prev.bytes;
      this.entries.delete(key);
    }
    const bytes = Number.isFinite(payload.bytes) ? payload.bytes : payload.dataUrl.length;
    if (bytes > this.maxTotalBytes) return null;

    const record = {
      tabId,
      entryUid,
      dataUrl: payload.dataUrl,
      width: payload.width || 0,
      height: payload.height || 0,
      bytes,
      ts: Date.now(),
    };
    this.entries.set(key, record);
    this.totalBytes += bytes;
    this.evictIfNeeded();
    return record;
  }

  evictIfNeeded() {
    while ((this.totalBytes > this.maxTotalBytes || this.entries.size > this.maxEntries) && this.entries.size > 0) {
      const oldestKey = this.entries.keys().next().value;
      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest) this.totalBytes = Math.max(0, this.totalBytes - oldest.bytes);
    }
  }

  deleteEntry(tabId, entryUid) {
    const key = SnapshotStore.makeKey(tabId, entryUid);
    const hit = this.entries.get(key);
    if (!hit) return false;
    this.entries.delete(key);
    this.totalBytes = Math.max(0, this.totalBytes - hit.bytes);
    return true;
  }

  clearTab(tabId) {
    for (const [key, item] of this.entries.entries()) {
      if (item.tabId === tabId) {
        this.entries.delete(key);
        this.totalBytes = Math.max(0, this.totalBytes - item.bytes);
      }
    }
  }

  pruneTabEntries(tabId, validUidsSet) {
    for (const [key, item] of this.entries.entries()) {
      if (item.tabId === tabId && !validUidsSet.has(item.entryUid)) {
        this.entries.delete(key);
        this.totalBytes = Math.max(0, this.totalBytes - item.bytes);
      }
    }
  }

  clearAll() {
    this.clearRevision = (this.clearRevision ?? 0) + 1;
    this.entries.clear();
    this.totalBytes = 0;
  }

  stats() {
    return { count: this.entries.size, totalBytes: this.totalBytes, maxTotalBytes: this.maxTotalBytes };
  }
}

module.exports = { SnapshotStore };
