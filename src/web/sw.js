// src/web/sw.js
//
// Zero-dependency offline-first Service Worker for AURELIAN OS PWA (Phase 14, ADR-002, ADR-008).
// Network-first for /api/* (excluding /api/events SSE); cache-first for local shell assets.

const CACHE_NAME = 'aurelian-os-shell-v1';

const SHELL_ASSETS = [
    '/',
    '/index.html',
    '/app.js',
    '/manifest.webmanifest',
    '/css/tokens.css',
    '/css/typography.css',
    '/css/layout.css',
    '/css/components.css',
    '/fonts/fonts.css',
    '/fonts/im-fell-english-latin.woff2',
    '/fonts/jetbrains-mono-latin.woff2',
    '/fonts/jetbrains-mono-latin-ext.woff2',
    '/fonts/space-grotesk-latin.woff2',
    '/fonts/space-grotesk-latin-ext.woff2'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches
            .open(CACHE_NAME)
            .then(cache => cache.addAll(SHELL_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches
            .keys()
            .then(keys =>
                Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))
            )
            .then(() => self.clients.claim())
    );
});

async function networkFirstApi(request) {
    const cache = await caches.open(CACHE_NAME);
    try {
        const response = await fetch(request);
        if (response && response.ok) {
            await cache.put(request, response.clone());
        }
        return response;
    } catch {
        const cached = await cache.match(request);
        if (cached) return cached;
        return new Response(
            JSON.stringify({ offline: true, error: 'AURELIAN host unreachable offline.' }),
            {
                status: 503,
                headers: { 'Content-Type': 'application/json; charset=utf-8' }
            }
        );
    }
}

async function cacheFirstStatic(request) {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;

    try {
        const response = await fetch(request);
        if (response && response.ok) {
            await cache.put(request, response.clone());
        }
        return response;
    } catch {
        if (request.mode === 'navigate') {
            const shell = await cache.match('/');
            if (shell) return shell;
        }
        return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
    }
}

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname === '/api/events') return;

    if (url.pathname.startsWith('/api/')) {
        event.respondWith(networkFirstApi(request));
        return;
    }

    event.respondWith(cacheFirstStatic(request));
});
