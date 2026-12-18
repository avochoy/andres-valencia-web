import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { normalizeCountryISO2 } from '../../utils/first-party-data';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  const cfCountry =
    (request as Request & { cf?: { country?: string } }).cf?.country ||
    request.headers.get('cf-ipcountry') ||
    'CO';

  return Response.json(
    {
      country: normalizeCountryISO2(cfCountry),
      turnstileSiteKey: env.TURNSTILE_SITE_KEY || '1x00000000000000000000AA',
    },
    {
      headers: { 'Cache-Control': 'no-store' },
    }
  );
};
