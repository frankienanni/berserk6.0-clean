import { apiJson } from "./api";

const CACHE_PREFIX = "bm6-cache:";
const QUEUE_KEY = "bm6-write-queue";

function cacheKey(key) { return CACHE_PREFIX + key; }

function readCache(key, fallback = null) {
  try {
    const raw = localStorage.getItem(cacheKey(key));
    return raw == null ? fallback : JSON.parse(raw);
  } catch { return fallback; }
}

function writeCache(key, value) {
  try { localStorage.setItem(cacheKey(key), JSON.stringify(value)); } catch {}
}

function removeCache(key) {
  try { localStorage.removeItem(cacheKey(key)); } catch {}
}

function readQueue() {
  try { return JSON.parse(localStorage.getItem(QUEUE_KEY) || "[]"); } catch { return []; }
}

function writeQueue(queue) {
  try { localStorage.setItem(QUEUE_KEY, JSON.stringify(queue.slice(-250))); } catch {}
}

function queueSet(key, value) {
  const q = readQueue().filter((x) => x.key !== key);
  q.push({ op: "set", key, value, queuedAt: Date.now() });
  writeQueue(q);
}

async function call(op, params) {
  const data = await apiJson("/api/storage", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ op, ...params }),
  }, { timeoutMs: 20000 });
  return data.result;
}

export const storage = {
  getCached: readCache,

  async get(key, fallback = null) {
    try {
      const row = await call("get", { key });
      if (!row) return readCache(key, fallback);
      let value = row.value;
      try { value = JSON.parse(row.value); } catch {}
      writeCache(key, value);
      return value;
    } catch {
      return readCache(key, fallback);
    }
  },

  async set(key, value) {
    writeCache(key, value);
    const serialized = JSON.stringify(value);
    try {
      await call("set", { key, value: serialized });
      return { remote: true, queued: false };
    } catch (err) {
      queueSet(key, serialized);
      return { remote: false, queued: true, error: err };
    }
  },

  async delete(key) {
    removeCache(key);
    try { await call("delete", { key }); return true; } catch { return false; }
  },

  async list(prefix = "") {
    const result = await call("list", { prefix });
    return result?.keys || [];
  },

  async exportAll(prefix = "berserk:") {
    const keys = await this.list(prefix);
    const entries = await Promise.all(keys.map(async (key) => [key, await this.get(key, null)]));
    return Object.fromEntries(entries);
  },

  async importAll(data) {
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Backup must be a JSON object keyed by Berserk storage keys.");
    const entries = Object.entries(data).filter(([k]) => k.startsWith("berserk:"));
    if (!entries.length) throw new Error("No Berserk keys found in this backup.");
    for (const [key, value] of entries) await this.set(key, value);
    return entries.length;
  },

  async flushQueue() {
    const q = readQueue();
    if (!q.length) return 0;
    const remaining = [];
    let sent = 0;
    for (const item of q) {
      try {
        await call(item.op, { key: item.key, value: item.value });
        sent += 1;
      } catch { remaining.push(item); }
    }
    writeQueue(remaining);
    return sent;
  },


  legacyLocalCount() {
    let n = 0;
    try { for (let i = 0; i < localStorage.length; i += 1) if ((localStorage.key(i) || "").startsWith("bm5_")) n += 1; } catch {}
    return n;
  },

  async importLegacyLocalStorage() {
    const recovered = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const oldKey = localStorage.key(i) || "";
      if (!oldKey.startsWith("bm5_")) continue;
      const key = oldKey.slice(4);
      const raw = localStorage.getItem(oldKey);
      let value = raw;
      try { value = JSON.parse(raw); } catch {}
      recovered[key] = value;
    }
    return this.importAll(recovered);
  },

  queuedCount() { return readQueue().length; }
};
