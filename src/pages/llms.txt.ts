import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { SITE } from '../data/site';

export const prerender = true;

export const GET: APIRoute = async () => {
  const especialidades = (await getCollection('especialidades')).sort((a, b) => a.data.order - b.data.order);
  const labs = (await getCollection('lab', ({ data }) => !data.draft)).sort(
    (a, b) => b.data.publishDate.valueOf() - a.data.publishDate.valueOf()
  );

  const lines = [
    `# ${SITE.name}`,
    `> ${SITE.role} | ${SITE.credentials} (${SITE.location}). ${SITE.description}`,
    '',
    '## Áreas de Especialización Técnica',
    ...especialidades.map(
      (item) => `- [${item.data.title}](${SITE.url}/especialidades/${item.id}): ${item.data.aeoCapsule}`
    ),
    '',
    '## Laboratorio Técnico e Investigación MarTech (/lab)',
    ...labs.map((post) => `- [${post.data.code} - ${post.data.title}](${SITE.url}/lab/${post.id}): ${post.data.aeoCapsule}`),
    '',
    '## Entidad y Contacto Asincrónico',
    `- [Sobre mí y Stack](${SITE.url}/sobre-mi)`,
    `- [Conversación Técnica Asincrónica](${SITE.url}/contacto)`,
  ];

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
