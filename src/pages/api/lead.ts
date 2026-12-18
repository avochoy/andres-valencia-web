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

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();

    if (!body.privacyAccepted || !body.email || !body.firstName || !body.lastName || !body.topic || !body.message) {
      return Response.json({ ok: false, error: 'Faltan campos obligatorios o aceptación de privacidad.' }, { status: 400 });
    }

    // 1. Verificación Server-Side de Cloudflare Turnstile
    const tsForm = new URLSearchParams({
      secret: env.TURNSTILE_SECRET_KEY,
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

    // 2. Normalización estricta y Hashing SHA-256 en el Servidor
    const fnNorm = normalizeName(String(body.firstName));
    const lnNorm = normalizeName(String(body.lastName));
    const emNorm = normalizeEmail(String(body.email));
    const countryIso = normalizeCountryISO2(String(body.country || 'CO'));
    const phoneE164 = normalizePhoneE164(String(body.phone || ''), String(body.dialCode || '+57'));
    const leadId = crypto.randomUUID();
    const adConsent = Boolean(body.adUserDataConsent);

    const hashedUserData = adConsent
      ? {
          sha256_email_address: await sha256Hex(emNorm),
          ...(phoneE164 ? { sha256_phone_number: await sha256Hex(phoneE164) } : {}),
          address: {
            sha256_first_name: await sha256Hex(fnNorm),
            sha256_last_name: await sha256Hex(lnNorm),
            country: countryIso, // ISO-2 estrictamente SIN hash
          },
        }
      : undefined;

    // 3. Modo Simulación Automático en Local si aún tienes el placeholder en .dev.vars
    const isSimulated = !env.HUBSPOT_PRIVATE_APP_TOKEN || env.HUBSPOT_PRIVATE_APP_TOKEN.includes('placeholder');

    if (!isSimulated) {
      const hsProperties: Record<string, string> = {
        email: emNorm,
        firstname: String(body.firstName).trim(),
        lastname: String(body.lastName).trim(),
        country: countryIso,
        hs_lead_status: 'NEW',
        message: `[${body.topic}] ${String(body.message).trim()}`,
        lead_id: leadId,
        ad_user_data_consent: adConsent ? 'granted' : 'denied',
      };
      if (phoneE164) hsProperties.phone = phoneE164;
      if (body.gaClientId) hsProperties.ga_client_id = String(body.gaClientId);
      if (body.gclid) hsProperties.gclid = String(body.gclid);
      if (body.fbp) hsProperties.fbp = String(body.fbp);

      // Upsert limpio en HubSpot Contacts API v3 por email
      const hsRes = await fetch('https://api.hubapi.com/crm/v3/objects/contacts', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.HUBSPOT_PRIVATE_APP_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ properties: hsProperties }),
      });

      // Si el contacto ya existe (409 Conflict), actualizamos sus propiedades por email
      if (hsRes.status === 409) {
        await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${encodeURIComponent(emNorm)}?idProperty=email`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${env.HUBSPOT_PRIVATE_APP_TOKEN}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ properties: hsProperties }),
        });
      } else if (!hsRes.ok) {
        return Response.json({ ok: false, error: 'Error al registrar contacto en CRM.' }, { status: 502 });
      }
    }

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
