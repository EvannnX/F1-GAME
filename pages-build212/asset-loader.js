// Shared download queue for models: every URL is fetched once, urgent files before background ones,
// and a track that is no longer selected stops using bandwidth.
(function () {
  'use strict';

  var MAX_PARALLEL = 3;
  var MAX_ATTEMPTS = 3;
  var RETRY_DELAY_MS = 600;
  var STALL_TIMEOUT_MS = 12000;
  var PROGRESS_INTERVAL_MS = 50;

  var entries = new Map();
  var queue = [];
  var active = 0;
  var activeUrgent = 0;
  var idleWaiters = [];
  // Speed of the line so far: bytes that arrived while something was downloading.
  var SLOW_BYTES_PER_S = 2.5e6;
  var MIN_SAMPLE_MS = 400;
  var received = 0;
  var busySince = 0;
  var busyMs = 0;

  function absolute(url) { return new URL(url, document.baseURI).href; }
  function wait(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function notify(entry) { entry.listeners.forEach(function (listener) { listener(entry.loaded, entry.total); }); }

  async function download(entry) {
    var controller = new AbortController();
    entry.controller = controller;
    var stallTimer = 0;
    function touch() {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(function () { controller.abort(); }, STALL_TIMEOUT_MS);
    }
    touch();
    try {
      var response = await fetch(entry.url, { signal: controller.signal });
      if (!response.ok) throw new Error('Asset request failed: ' + response.status + ' ' + entry.url);
      entry.total = Number(response.headers.get('content-length')) || entry.total;
      if (!response.body) return await response.arrayBuffer();
      var reader = response.body.getReader();
      var chunks = [];
      var loaded = 0;
      var lastNotice = 0;
      for (;;) {
        var step = await reader.read();
        if (step.done) break;
        touch();
        chunks.push(step.value);
        loaded += step.value.byteLength;
        received += step.value.byteLength;
        entry.loaded = loaded;
        if (performance.now() - lastNotice >= PROGRESS_INTERVAL_MS) {
          lastNotice = performance.now();
          notify(entry);
        }
      }
      notify(entry);
      return await new Blob(chunks).arrayBuffer();
    } finally {
      clearTimeout(stallTimer);
    }
  }

  async function run(entry) {
    for (var attempt = 1; ; attempt += 1) {
      try {
        return await download(entry);
      } catch (error) {
        if (entry.cancelled || attempt >= MAX_ATTEMPTS) throw error;
        console.warn('[F1S] asset retry ' + attempt + ':', entry.url, error);
        await wait(RETRY_DELAY_MS * attempt);
        if (entry.cancelled) throw error;
      }
    }
  }

  function pump() {
    // Optional files run alone, after everything else.
    while (activeUrgent === 0 && active < MAX_PARALLEL && queue.length) {
      var next = queue.findIndex(function (item) { return !item.optional; });
      if (next < 0 && active > 0) break;
      start(queue.splice(Math.max(next, 0), 1)[0], false);
    }
    if (active === 0 && queue.length === 0) idleWaiters.splice(0).forEach(function (resolve) { resolve(); });
  }

  function start(entry, urgent) {
    if (active === 0) busySince = performance.now();
    active += 1;
    if (urgent) activeUrgent += 1;
    entry.started = true;
    run(entry).then(entry.resolve, function (error) {
      if (entries.get(entry.url) === entry) entries.delete(entry.url);
      entry.reject(error);
    }).then(function () {
      active -= 1;
      if (active === 0) busyMs += performance.now() - busySince;
      if (urgent) activeUrgent -= 1;
      pump();
    });
  }

  function request(url, urgent, optional) {
    var key = absolute(url);
    var entry = entries.get(key);
    if (!entry) {
      entry = { url: key, loaded: 0, total: 0, listeners: new Set(), started: false, cancelled: false, optional: Boolean(optional) };
      entry.promise = new Promise(function (resolve, reject) { entry.resolve = resolve; entry.reject = reject; });
      entry.promise.catch(function () {});
      entries.set(key, entry);
      if (urgent) start(entry, true); else { queue.push(entry); pump(); }
    } else if (urgent && !entry.started) {
      queue = queue.filter(function (item) { return item !== entry; });
      start(entry, true);
    }
    return entry;
  }

  function cancel(url) {
    var key = absolute(url);
    var entry = entries.get(key);
    if (!entry || entry.listeners.size) return;
    entry.cancelled = true;
    entries.delete(key);
    queue = queue.filter(function (item) { return item !== entry; });
    if (entry.controller) entry.controller.abort();
    if (!entry.started) entry.reject(new Error('Asset request cancelled: ' + key));
  }

  var preloadedTrack = [];

  globalThis.__F1TI_ASSETS__ = {
    // Resolves to an ArrayBuffer the caller must treat as read-only.
    load: async function (url, onProgress) {
      var entry = request(url, true);
      if (onProgress) { entry.listeners.add(onProgress); onProgress(entry.loaded, entry.total); }
      try {
        return await entry.promise;
      } finally {
        if (onProgress) entry.listeners.delete(onProgress);
      }
    },
    // Waits until nothing the player is waiting for is downloading.
    loadInBackground: function (url) { return request(url, false).promise; },
    preload: function (urls) { urls.forEach(function (url) { request(url, false); }); },
    // The optional detail file follows once nothing more important is left to download.
    preloadTrack: function (url, detailUrl) {
      var wanted = [url, detailUrl].filter(Boolean);
      preloadedTrack.filter(function (old) { return wanted.indexOf(old) < 0; }).forEach(cancel);
      preloadedTrack = wanted;
      request(url, true);
      if (detailUrl) request(detailUrl, false, true);
    },
    // Whether big pictures would hold up what the race needs. Unknown counts as fast.
    isSlow: function () {
      var ms = busyMs + (active > 0 ? performance.now() - busySince : 0);
      return ms > MIN_SAMPLE_MS && received / ms * 1000 < SLOW_BYTES_PER_S;
    },
    // Resolves once none of these files is still waiting or downloading, whether or not they arrived.
    settled: function (urls) {
      return Promise.all(urls.map(function (url) {
        var entry = entries.get(absolute(url));
        return entry ? entry.promise.catch(function () {}) : null;
      })).then(function () {});
    },
    // Frees the downloaded bytes once they have been parsed.
    release: function (url) { entries.delete(absolute(url)); },
    whenIdle: function () {
      return new Promise(function (resolve) { idleWaiters.push(resolve); pump(); });
    }
  };
})();
