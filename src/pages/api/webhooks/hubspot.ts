import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import {
  normalizeCountryISO2,
  normalizeEmail,
  normalizeName,
  sha256Hex,
} from '../../../utils/first-party-data';

export const prerender = false;

// Mapeo exacto HubSpot hs_lead_status -> Eventos oficiales recomendados GA4 Lead Gen
const STATUS_TO_GA4_EVENT: Record<string, { event: string; defaultValue: number }> = {
  IN_PROGRESS: { event: 'working_lead', defaultValue: 150 },
  OPEN: { event: 'working_lead', defaultValue: 150 },
  OPEN_DEAL: { event: 'qualify_lead', defaultValue: 500 },
  QUALIFIED: { event: 'qualify_lead', defaultValue: 500 },
  UNQUALIFIED: { event: 'disqualify_lead', defaultValue: 0 },
  CONNECTED: { event: 'close_convert_lead', defaultValue: 2000 },
  CLOSED_WON: { event: 'close_convert_lead', defaultValue: 2000 },
  CLOSED_LOST: { event: 'close_unconvert_lead', defaultValue: 0 },
};

async function verifyHubSpotSignatureV3(request: Request, rawBody: string, secret: string): Promise<boolean> {
  const signature = request.headers.get('x-hubspot-signature-v3');
  const timestamp = request.headers.get('x-hubspot-request-timestamp');
  if (!signature || !timestamp) return false;

  // Rechazar ataques de repetición mayores a 5 minutos (300,000 ms)
  if (Math.abs(Date.now() - Number(timestamp)) > 300_000) return false;

  const sourceString = `${request.method}${request.url}${rawBody}${timestamp}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signed = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(sourceString));
  const computedBase64 = btoa(String.fromCharCode(...new Uint8Array(signed)));

  return computedBase64 === signature;
}

export const GET: APIRoute = async () => {
  return Response.json(
    { ok: true, endpoint: 'hubspot-s2s-webhook', expectedMethod: 'POST' },
    { status: 405, headers: { Allow: 'POST' } }
  );
};

export const POST: APIRoute = async ({ request }) => {
  const rawBody = await request.text();

  const isValid = await verifyHubSpotSignatureV3(request, rawBody, env.HUBSPOT_CLIENT_SECRET);
  if (!isValid) {
    return new Response('Invalid signature', { status: 401 });
  }

  const events = JSON.parse(rawBody) as Array<{
    objectId: number;
    subscriptionType: string;
    propertyName?: string;
    propertyValue?: string;
  }>;

  for (const item of events) {
    if (item.propertyName !== 'hs_lead_status' || !item.propertyValue) continue;
    const mapped = STATUS_TO_GA4_EVENT[item.propertyValue];
    if (!mapped) continue;

    // Consultar en HubSpot los identificadores originales guardados en el envío web
    const propsQuery = [
      'email', 'firstname', 'lastname', 'phone', 'country',
      'ga_client_id', 'lead_id', 'gclid', 'fbp',
      'ad_user_data_consent', 'disqualified_lead_reason', 'unconvert_lead_reason',
    ].join(',');

    const contactRes = await fetch(
      `https://api.hubapi.com/crm/v3/objects/contacts/${item.objectId}?properties=${propsQuery}`,
      { headers: { Authorization: `Bearer ${env.HUBSPOT_PRIVATE_APP_TOKEN}` } }
    );
    if (!contactRes.ok) continue;

    const contact = (await contactRes.json()) as { properties: Record<string, string | null> };
    const p = contact.properties;
    const consentGranted = p.ad_user_data_consent === 'granted';

    const s2sPayload: Record<string, unknown> = {
      event_name: mapped.event,
      event_id: `${p.lead_id || item.objectId}_${mapped.event}`,
      client_id: p.ga_client_id || `crm.${item.objectId}`,
      lead_id: p.lead_id || String(item.objectId),
      lead_status: item.propertyValue,
      currency: 'USD',
      value: mapped.defaultValue,
      ...(mapped.event === 'disqualify_lead'
        ? { disqualified_lead_reason: p.disqualified_lead_reason || 'criterio_comercial' }
        : {}),
      ...(mapped.event === 'close_unconvert_lead'
        ? { unconvert_lead_reason: p.unconvert_lead_reason || 'sin_cierre' }
        : {}),
      ...(p.gclid ? { gclid: p.gclid } : {}),
      ...(p.fbp ? { fbp: p.fbp } : {}),
    };

    if (consentGranted && p.email) {
      s2sPayload.user_data = {
        sha256_email_address: await sha256Hex(normalizeEmail(p.email)),
        ...(p.phone ? { sha256_phone_number: await sha256Hex(p.phone) } : {}),
        address: {
          ...(p.firstname ? { sha256_first_name: await sha256Hex(normalizeName(p.firstname)) } : {}),
          ...(p.lastname ? { sha256_last_name: await sha256Hex(normalizeName(p.lastname)) } : {}),
          country: normalizeCountryISO2(p.country || 'CO'),
        },
      };
    }

    // Enviar hit Server-to-Server
    const cfEnv = env as unknown as Record<string, string | undefined>;
    const measurementId = cfEnv.GA4_MEASUREMENT_ID || 'G-LTL72L3XSB';

    if (cfEnv.GA4_API_SECRET) {
      const mpUrl = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(cfEnv.GA4_API_SECRET)}`;
      await fetch(mpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: p.ga_client_id || `crm.${item.objectId}`,
          ...(s2sPayload.user_data ? { user_data: s2sPayload.user_data } : {}),
          events: [
            {
              name: mapped.event,
              params: {
                engagement_time_msec: 100,
                currency: 'USD',
                value: mapped.defaultValue,
                lead_id: p.lead_id || String(item.objectId),
                lead_status: item.propertyValue,
                ...(mapped.event === 'disqualify_lead'
                  ? { disqualified_lead_reason: p.disqualified_lead_reason || 'criterio_comercial' }
                  : {}),
                ...(mapped.event === 'close_unconvert_lead'
                  ? { unconvert_lead_reason: p.unconvert_lead_reason || 'sin_cierre' }
                  : {}),
              },
            },
          ],
        }),
      });
    }

  }

  return Response.json({ received: true });
};
