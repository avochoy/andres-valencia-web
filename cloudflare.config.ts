import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'andres-valencia-web',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    domains: ['andres.valenciaoliveros.com'],
    workersDev: false,
    observability: {
      enabled: true,
    },
    env: {
      // Variables públicas no sensibles
      GA4_MEASUREMENT_ID: bindings.text('G-LTL72L3XSB'),
      TURNSTILE_SITE_KEY: bindings.text('0x4AAAAAAG2HAsQ5jdTdRF0S'),

      // Secretos requeridos (en local en .dev.vars; nunca en Git)
      GA4_API_SECRET: bindings.secret(),
      STAPE_SGTM_ENDPOINT: bindings.secret(),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      HUBSPOT_PRIVATE_APP_TOKEN: bindings.secret(),
      HUBSPOT_CLIENT_SECRET: bindings.secret(),
    },
  },
});
