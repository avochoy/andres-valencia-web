import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';

export const prerender = false;

export const ALL: APIRoute = async ({ request, params }) => {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const referer = request.headers.get('referer') || '';
  const origin = request.headers.get('origin') || '';
  const secFetchSite = request.headers.get('sec-fetch-site') || '';
  const allowedOrigin = 'https://andres.valenciaoliveros.com';

  const isSameOrigin =
    secFetchSite === 'same-origin' ||
    referer.startsWith(allowedOrigin) ||
    origin.startsWith(allowedOrigin);

  // Permitir localhost en pruebas locales y exigir mismo origen en producción
  const isLocalDev = referer.startsWith('http://localhost:') || origin.startsWith('http://localhost:');
  if (!isSameOrigin && !isLocalDev) {
    return new Response('Forbidden', { status: 403 });
  }

  const stapeOrigin = env.STAPE_SGTM_ENDPOINT;
  if (!stapeOrigin) {
    return new Response('Missing STAPE_SGTM_ENDPOINT', { status: 500 });
  }

  const url = new URL(request.url);
  const subpath = params.path || '';
  const targetUrl = `${stapeOrigin.replace(/\/$/, '')}/${subpath}${url.search}`;

  const headers = new Headers(request.headers);
  headers.set('Host', new URL(stapeOrigin).host);
  headers.set('X-Forwarded-For', request.headers.get('cf-connecting-ip') || '');

  return fetch(targetUrl, {
    method: request.method,
    headers,
    body: request.method === 'POST' ? await request.arrayBuffer() : undefined,
  });
};
