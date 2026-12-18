import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const httpUrl = z
  .string()
  .trim()
  .refine(
    (value) => {
      try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: '必须填写以 http:// 或 https:// 开头的有效网址' },
  );

const sitePathOrUrl = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => value.startsWith('/') || /^https?:\/\//.test(value),
    { message: '图标必须是站内路径（以 / 开头）或 http(s) 网址' },
  );

const about = defineCollection({
  loader: glob({ pattern: 'about.md', base: './src/content' }),
  schema: z.object({
    title: z.string().trim().min(1).default('基本介绍'),
    // YAML parses unquoted YYYY-MM-DD dates as Date objects, so normalise both forms.
    updatedAt: z
      .coerce
      .date()
      .transform((date) => date.toISOString().slice(0, 10))
      .optional(),
  }),
});

const bookmarks = defineCollection({
  loader: glob({ pattern: 'bookmarks/*.md', base: './src/content' }),
  schema: z.object({
    name: z.string().trim().min(1, '收藏名称不能为空'),
    url: httpUrl,
    description: z.string().trim().min(1, '收藏简介不能为空'),
    category: z.string().trim().min(1).optional(),
    tags: z.array(z.string().trim().min(1)).default([]),
    icon: sitePathOrUrl.optional(),
    order: z.number().int().optional(),
    pinned: z.boolean().default(false),
  }),
});

export const collections = { about, bookmarks };
