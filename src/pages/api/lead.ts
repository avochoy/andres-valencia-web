import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import {
  normalizeCountryISO2,
  normalizeEmail,
  normalizeName,
  normalizePhoneE164,
  sha256Hex,
} from '../../utils/first-party-data';

export const prerender = false;

function extractGaSessionData(
  cookieHeader: string,
  measurementId: string,
  fallbackClientId?: string,
  leadId?: string
): { clientId: string; sessionId?: number } {
  const cookies: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > -1) {
      cookies[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
  }

  // 1. Priorizar cookie HttpOnly FPID de Stape/sGTM para coincidir 1:1 con GA4 Web
  let clientId = '';
  if (cookies.FPID) {
    const decoded = decodeURIComponent(cookies.FPID);
    const m = decoded.match(/^FPID\d+\.\d+\.(?<cid>.+)$/);
    if (m?.groups?.cid) clientId = m.groups.cid;
  }

  // 2. Respaldo a cookie _ga o al valor enviado desde el cliente
  if (!clientId && cookies._ga) {
    const m = cookies._ga.match(/^GA\d+\.\d+\.(?<cid>.+)$/);
    if (m?.groups?.cid) clientId = m.groups.cid;
  }
  if (!clientId && fallbackClientId) {
    clientId = String(fallbackClientId).replace(/^GA\d+\.\d+\./, '');
  }
  if (!clientId) {
    clientId = `lead.${leadId || crypto.randomUUID()}`;
  }

  // 3. Extraer session_id real de _ga_<STREAM> sin inventar IDs sintéticos
  let sessionId: number | undefined;
  const suffix = measurementId.replace(/^G-/, '');
  const sCookie = cookies[`_ga_${suffix}`];
  if (sCookie) {
    const gs2 = sCookie.match(/(?:\.|^)s(?<sid>\d{9,12})(?:\$|\.)/);
    const gs1 = sCookie.match(/^GS1\.\d+\.(?<sid>\d{9,12})\./);
    const sid = gs2?.groups?.sid || gs1?.groups?.sid;
    if (sid) sessionId = Number(sid);
  }

  return { clientId, sessionId };
}

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const cfEnv = env as unknown as Record<string, string | undefined>;

    if (!body.privacyAccepted || !body.email || !body.firstName || !body.lastName || !body.topic || !body.message) {
      return Response.json({ ok: false, error: 'Faltan campos obligatorios o aceptación de privacidad.' }, { status: 400 });
    }

    // 1. Verificación Server-Side de Cloudflare Turnstile
    const tsForm = new URLSearchParams({
      secret: cfEnv.TURNSTILE_SECRET_KEY || '',
      response: body.turnstileToken || '',
    });
    const tsRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: tsForm,
    });
    const tsData = (await tsRes.json()) as { success: boolean };
    if (!tsData.success) {
      return Response.json({ ok: false, error: 'Validación anti-spam fallida. Intenta nuevamente.' }, { status: 403 });
    }

    // 2. Normalización estricta, Hashing SHA-256 y extracción de identidad GA4 (FPID)
    const fnNorm = normalizeName(String(body.firstName));
    const lnNorm = normalizeName(String(body.lastName));
    const emNorm = normalizeEmail(String(body.email));
    const countryIso = normalizeCountryISO2(String(body.country || 'CO'));
    const phoneE164 = normalizePhoneE164(String(body.phone || ''), String(body.dialCode || '+57'));
    const leadId = crypto.randomUUID();
    const adConsent = Boolean(body.adUserDataConsent);
    const measurementId = cfEnv.GA4_MEASUREMENT_ID || 'G-LTL72L3XSB';

    const { clientId, sessionId } = extractGaSessionData(
      request.headers.get('cookie') || '',
      measurementId,
      body.gaClientId ? String(body.gaClientId) : undefined,
      leadId
    );

    const hashedUserData = adConsent
      ? {
          sha256_email_address: await sha256Hex(emNorm),
          ...(phoneE164 ? { sha256_phone_number: await sha256Hex(phoneE164) } : {}),
          address: {
            sha256_first_name: await sha256Hex(fnNorm),
            sha256_last_name: await sha256Hex(lnNorm),
            country: countryIso,
          },
        }
      : undefined;

    // 3. Upsert en HubSpot Contacts API v3 guardando el clientId real de FPID
    const isSimulated = !cfEnv.HUBSPOT_PRIVATE_APP_TOKEN || cfEnv.HUBSPOT_PRIVATE_APP_TOKEN.includes('placeholder');

    if (!isSimulated) {
      const hsProperties: Record<string, string> = {
        email: emNorm,
        firstname: String(body.firstName).trim(),
        lastname: String(body.lastName).trim(),
        country: countryIso,
        hs_lead_status: 'NEW',
        message: `[${body.topic}] ${String(body.message).trim()}`,
        lead_id: leadId,
        ga_client_id: clientId,
        ad_user_data_consent: adConsent ? 'granted' : 'denied',
      };
      if (phoneE164) hsProperties.phone = phoneE164;
      if (body.gclid) hsProperties.gclid = String(body.gclid);
      if (body.fbp) hsProperties.fbp = String(body.fbp);

      const hsRes = await fetch('https://api.hubapi.com/crm/v3/objects/contacts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfEnv.HUBSPOT_PRIVATE_APP_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ properties: hsProperties }),
      });

      if (hsRes.status === 409) {
        await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${encodeURIComponent(emNorm)}?idProperty=email`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${cfEnv.HUBSPOT_PRIVATE_APP_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ properties: hsProperties }),
        });
      } else if (!hsRes.ok) {
        return Response.json({ ok: false, error: 'Error al registrar contacto en CRM.' }, { status: 502 });
      }
    }

    /*
    // 4. Envío Server-to-Server de generate_lead a GA4 Measurement Protocol
    if (cfEnv.GA4_API_SECRET) {
      const mpUrl = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(cfEnv.GA4_API_SECRET)}`;
      await fetch(mpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          ...(hashedUserData ? { user_data: hashedUserData } : {}),
          events: [
            {
              name: 'generate_lead',
              params: {
                engagement_time_msec: 100,
                ...(sessionId ? { session_id: sessionId } : {}),
                currency: 'USD',
                value: 50,
                lead_id: leadId,
                lead_status: 'NEW',
                lead_source: 'web_first_party_form',
                lead_topic: String(body.topic),
              },
            },
          ],
        }),
      });
    }
    */

    return Response.json({
      ok: true,
      simulated: isSimulated,
      leadId,
      hashedUserData,
    });
  } catch {
    return Response.json({ ok: false, error: 'Solicitud inválida.' }, { status: 400 });
  }
};
