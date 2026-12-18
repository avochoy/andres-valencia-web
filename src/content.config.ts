import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const especialidades = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/especialidades' }),
  schema: z.object({
    index: z.string(), // Ej: "01"
    title: z.string(),
    summary: z.string(),
    aeoCapsule: z.string().min(120).max(420),
    tags: z.array(z.string()),
    order: z.number(),
    faqs: z
      .array(
        z.object({
          question: z.string(),
          answer: z.string(),
        })
      )
      .default([]),
  }),
});

const lab = defineCollection({
  loader: glob({ pattern: '**/*.{md,mdx}', base: './src/content/lab' }),
  schema: z.object({
    code: z.string(), // Ej: "LAB-01"
    category: z.string(),
    title: z.string(),
    description: z.string(),
    aeoCapsule: z.string().min(120).max(420),
    publishDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    readingTime: z.string(),
    tags: z.array(z.string()),
    draft: z.boolean().default(false),
  }),
});

export const collections = { especialidades, lab };
