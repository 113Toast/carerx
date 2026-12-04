// CareRx Service Worker (v55 - 支援 /vendor/ 離線套件與 /data/ 藥品庫快取)
const CACHE_NAME = 'carerx-cache-v55-20261204';

// 核心頁面與靜態資源（必須快取）
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png'
];

// 自架離線套件（若尚未上傳 /vendor/，個別失敗也不會阻擋 SW 安裝）
const OPTIONAL_VENDOR_ASSETS = [
  './vendor/xlsx.full.min.js',
  './vendor/jsQR.min.js',
  './vendor/zxing.min.js'
];

// 外部動態服務（絕不快取，一律直連網路）
const BYPASS_HOSTS = [
  'generativelanguage.googleapis.com',
  'script.google.com',
  'script.googleusercontent.com',
  'mcp.fda.gov.tw'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // 1. 快取核心檔案
    await Promise.allSettled(
      CORE_ASSETS.map((url) => cache.add(url).catch(() => {}))
    );
    // 2. 預快取 /vendor/ 離線套件（尚未上傳時靜默略過）
    await Promise.allSettled(
      OPTIONAL_VENDOR_ASSETS.map((url) => cache.add(url).catch(() => {}))
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k !== CACHE_NAME)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 忽略非 http(s) 與不應快取的外部 API
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (BYPASS_HOSTS.some((h) => url.hostname.includes(h))) return;

  // 1. HTML 頁面導覽：網路優先（確保 GitHub Pages 更新即時生效，斷網時退回快取）
  if (req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/')) {
    event.respondWith((async () => {
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, netRes.clone());
        }
        return netRes;
      } catch (_) {
        const cached = await caches.match(req) || await caches.match('./index.html');
        if (cached) return cached;
        throw new Error('Offline and no cached index.html');
      }
    })());
    return;
  }

  // 2. 同網域靜態資源（/vendor/、/data/*.json、圖示等）：快取優先，未命中再抓網路並寫入快取
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(req, netRes.clone());
        }
        return netRes;
      } catch (err) {
        throw err;
      }
    })());
  }
});
