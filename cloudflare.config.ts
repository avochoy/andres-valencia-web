import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'andres-valencia-web',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    domains: ['andres.valenciaoliveros.com'], // Mantiene el dominio fijo en cada git push
    workersDev: false,
    observability: {
      enabled: true,
    },
    env: {
      // Variables públicas no sensibles de infraestructura
      STAPE_SGTM_ENDPOINT: bindings.text('https://sgtm.andres.valenciaoliveros.com'),
      TURNSTILE_SITE_KEY: bindings.text('0x4AAAAAAG2HAsQ5jdTdRF0S'), // Clave oficial de prueba local

      // Secretos requeridos (en local se leen de .dev.vars; nunca van en Git)
      TURNSTILE_SECRET_KEY: bindings.secret(),
      HUBSPOT_PRIVATE_APP_TOKEN: bindings.secret(),
      HUBSPOT_CLIENT_SECRET: bindings.secret(),
    }
  },
});
