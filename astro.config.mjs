import { defineConfig } from 'astro/config';

export default defineConfig({
  // Set SITE_URL in the build environment (e.g. https://example.com) for canonical URLs.
  site: process.env.SITE_URL || undefined,
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
});
