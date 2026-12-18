# GEMINI.md — Reglas de Arquitectura y Gobernanza (Andrés Valencia Oliveros)

## 1. Contexto e Identidad del Proyecto
Sitio de autoridad técnica y laboratorio MarTech de **Andrés Valencia Oliveros** (`Arquitecto de Soluciones MarTech & Medición Digital | M.Sc. en Ingeniería de Sistemas`), desplegado en `https://andres.valenciaoliveros.com` sobre Cloudflare Workers.

## 2. Candados Estrictos de Edición (Separación Contenido vs. Diseño)
- **CUANDO EL USUARIO PIDA CAMBIOS DE CONTENIDO O NUEVOS ARTÍCULOS:** Edita ÚNICAMENTE archivos dentro de `src/content/especialidades/`, `src/content/lab/` o `src/data/site.ts`.
- **ZONA BLOQUEADA:** Tienes ESTRICTAMENTE PROHIBIDO modificar `src/styles/global.css`, `src/layouts/`, `src/components/` o la retícula CSS a menos que el usuario ordene explícitamente un cambio visual o de componente UI.
- **DISCRECIÓN PROFESIONAL:** Prohibido agregar widgets de calendario público (Calendly), botones flotantes de WhatsApp, tablas de precios bajos, contadores de urgencia o lenguaje agresivo de agencia. Tono editorial, sobrio, académico-ejecutivo y asincrónico.
- **CERO IMÁGENES DE RELLENO:** Prohibido insertar fotografías de stock, avatares humanos o gradientes decorativos. Todo apoyo visual debe ser tipográfico o mediante diagramas vectoriales `<svg>` monocromos con acento `#1D4ED8`.

## 3. Sistema Visual Inmutable ("Swiss Technical Editorial" — Light Mode)
- Canvas: `#FAFAFA` | Superficie secundaria/código: `#F2F3F5` | Tarjeta interactiva: `#FFFFFF`
- Tinta primaria: `#111315` | Texto secundario: `#525866` | Retícula visible: `1px solid #E2E5E9`
- Acento único: `#1D4ED8` | Estado técnico válido: `#047857` | Border-radius máximo: `4px`
- Tipografías: `Plus Jakarta Sans` (Display/Headings), `Inter` (Body), `JetBrains Mono` (Índices `[01]`, tags, código, SHA-256).

## 4. Estándares Técnicos Obligatorios (Astro 6/7 + Cloudflare Workers + Modern Web Guidance)
- Consulta siempre `.agents/skills/modern-web-guidance` antes de crear UI interactiva: usa `<dialog>` nativo para menús móviles, `<details>`/`<summary>` para acordeones e inspectores, `:user-invalid` sincronizado con `aria-invalid`, `text-wrap: balance` en titulares y respeta `@media (prefers-reduced-motion: reduce)`.
- Todas las páginas editoriales DEBEN mantener `export const prerender = true;` para servirse como activos estáticos desde el edge. Solo `src/pages/api/**` se ejecuta bajo demanda en el Worker.
- En endpoints del servidor (`src/pages/api/**`), importa secretos y bindings con `import { env } from 'cloudflare:workers';` (nunca uses el obsoleto `Astro.locals.runtime.env` ni expongas secretos con `PUBLIC_`).
- Desambiguación SEO/GEO: Usa siempre el nombre completo **Andrés Valencia Oliveros** en metadatos, firmas y nodo `Person` de `Schema.org`. Cada artículo del `/lab/` debe iniciar con una cápsula AEO directa de 45–60 palabras.

Usa exclusivamente la CLI cf y cloudflare.config.ts (nunca wrangler.jsonc)