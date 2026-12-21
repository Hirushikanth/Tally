import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

const vercelConfig = JSON.parse(read('../../vercel.json')) as {
  headers?: {
    source: string;
    headers: { key: string; value: string }[];
  }[];
};
const nginxTemplate = read('../../nginx/default.conf.template');
const indexHtml = read('../../index.html');
const themeScript = read('../../public/theme-init.js');

function parseCsp(policy: string): Record<string, string[]> {
  return Object.fromEntries(
    policy
      .split(';')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [directive = '', ...values] = part.split(/\s+/);
        return [directive, values];
      }),
  );
}

function vercelCsp(): string {
  const entries = (vercelConfig.headers ?? []).flatMap((header) =>
    header.headers.filter(
      (entry) => entry.key.toLowerCase() === 'content-security-policy',
    ),
  );
  expect(entries).toHaveLength(1);
  return entries[0]!.value;
}

function nginxCspValues(): string[] {
  return [
    ...nginxTemplate.matchAll(
      /add_header\s+Content-Security-Policy\s+"([^"]+)"\s+always;/g,
    ),
  ].map((match) => match[1] ?? '');
}

function nginxLocationBlocks(): { selector: string; body: string }[] {
  return [
    ...nginxTemplate.matchAll(
      /^\s{4}location\s+([^{\n]+)\{([\s\S]*?)\n\s{4}\}/gm,
    ),
  ].map((match) => ({
    selector: (match[1] ?? '').trim(),
    body: match[2] ?? '',
  }));
}

function vercelCacheControlEntries(): { source: string; value: string }[] {
  return (vercelConfig.headers ?? []).flatMap((header) =>
    header.headers
      .filter((entry) => entry.key.toLowerCase() === 'cache-control')
      .map((entry) => ({ source: header.source, value: entry.value })),
  );
}

function nginxCacheControl(body: string): string | undefined {
  return body.match(/add_header\s+Cache-Control\s+"([^"]+)";/)?.[1];
}

const EXPECTED_DIRECTIVES: Record<string, string[]> = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'style-src-attr': ["'unsafe-inline'"],
  'img-src': ["'self'", 'data:'],
  'font-src': ["'self'"],
  'connect-src': [
    "'self'",
    'https://*.ingest.sentry.io',
    'https://*.ingest.us.sentry.io',
    'https://*.ingest.de.sentry.io',
    'https://*.ingest.eu.sentry.io',
  ],
  'object-src': ["'none'"],
  'frame-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
  'frame-ancestors': ["'none'"],
};

describe('Content-Security-Policy deployment configs', () => {
  it('keeps Vercel and nginx CSP policies identical and strict', () => {
    const vercel = vercelCsp();
    const nginxValues = nginxCspValues();

    expect(nginxValues).toHaveLength(3);
    expect(new Set(nginxValues)).toEqual(new Set([vercel]));

    const parsed = parseCsp(vercel);
    expect(parsed).toEqual(EXPECTED_DIRECTIVES);
    const scriptSrc = parsed['script-src'] ?? [];
    const styleSrc = parsed['style-src'] ?? [];
    const styleSrcAttr = parsed['style-src-attr'] ?? [];
    const connectSrc = parsed['connect-src'] ?? [];
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(styleSrc).not.toContain("'unsafe-inline'");
    expect(styleSrcAttr).toEqual(["'unsafe-inline'"]);
    expect(connectSrc).toContain("'self'");
    expect(
      connectSrc.some((source) => source.includes('sentry.io')),
    ).toBe(true);
  });

  it('emits CSP with preserved cache headers on every SPA nginx location', () => {
    const csp = vercelCsp();
    const blocks = nginxLocationBlocks();

    const assets = blocks.find((block) => block.selector === '^~ /assets/');
    const staticFiles = blocks.find((block) =>
      block.selector.startsWith('~*'),
    );
    const spaFallback = blocks.find((block) => block.selector === '/');

    expect(assets).toBeDefined();
    expect(staticFiles).toBeDefined();
    expect(spaFallback).toBeDefined();

    expect(assets?.body).toContain(
      'add_header Cache-Control "public, max-age=31536000, immutable";',
    );
    expect(staticFiles?.body).toContain(
      'add_header Cache-Control "public, max-age=86400";',
    );
    expect(spaFallback?.body).toContain(
      'add_header Cache-Control "no-cache";',
    );

    for (const block of [assets!, staticFiles!, spaFallback!]) {
      expect(block.body).toContain(
        `add_header Content-Security-Policy "${csp}" always;`,
      );
    }
  });

  it('emits companion security headers on Vercel and every SPA nginx location', () => {
    const vercelHeaders = (vercelConfig.headers ?? []).find(
      (header) => header.source === '/(.*)',
    )?.headers;
    expect(vercelHeaders).toBeDefined();

    const companionHeaders: [string, string][] = [
      ['X-Content-Type-Options', 'nosniff'],
      ['Referrer-Policy', 'no-referrer'],
    ];

    for (const [key, value] of companionHeaders) {
      expect(
        vercelHeaders?.some(
          (entry) =>
            entry.key.toLowerCase() === key.toLowerCase() &&
            entry.value === value,
        ),
      ).toBe(true);
    }

    const blocks = nginxLocationBlocks().filter((block) =>
      block.body.includes('add_header Cache-Control'),
    );
    expect(blocks).toHaveLength(3);
    for (const block of blocks) {
      for (const [key, value] of companionHeaders) {
        expect(block.body).toContain(`add_header ${key} "${value}" always;`);
      }
    }
  });

  it('uses an external same-origin theme script instead of an inline script', () => {
    const scriptTags = [...indexHtml.matchAll(/<script\b[^>]*>/g)].map(
      (match) => match[0],
    );

    expect(scriptTags.length).toBeGreaterThan(0);
    expect(
      scriptTags.some((tag) => !/\bsrc=/.test(tag)),
    ).toBe(false);
    expect(indexHtml).toContain('<script src="/theme-init.js"></script>');
    expect(themeScript).toContain("localStorage.getItem('tally-theme')");
    expect(themeScript).toContain('dataset.theme');
    expect(themeScript).toContain('style.colorScheme');
    expect(indexHtml.indexOf('/theme-init.js')).toBeLessThan(
      indexHtml.indexOf('/src/main.tsx'),
    );
  });

  it('matches nginx static cache policy for hashed assets, favicon, and HTML/SPA/theme-init', () => {
    const blocks = nginxLocationBlocks();
    const assets = blocks.find((block) => block.selector === '^~ /assets/');
    const staticFiles = blocks.find((block) => block.selector.startsWith('~*'));
    const spaFallback = blocks.find((block) => block.selector === '/');

    expect(assets).toBeDefined();
    expect(staticFiles).toBeDefined();
    expect(spaFallback).toBeDefined();

    const nginxPolicy = {
      assets: nginxCacheControl(assets!.body),
      staticFiles: nginxCacheControl(staticFiles!.body),
      // theme-init.js has no image/font extension, so it falls through
      // nginx's static-file location to the SPA fallback location.
      spaFallback: nginxCacheControl(spaFallback!.body),
    };
    expect(nginxPolicy).toEqual({
      assets: 'public, max-age=31536000, immutable',
      staticFiles: 'public, max-age=86400',
      spaFallback: 'no-cache',
    });

    const entries = vercelCacheControlEntries();
    const bySource = new Map(entries.map((entry) => [entry.source, entry.value]));

    expect(bySource.get('/assets/(.*)')).toBe(nginxPolicy.assets);
    expect(bySource.get('/favicon.svg')).toBe(nginxPolicy.staticFiles);
    expect(bySource.get('/theme-init.js')).toBe(nginxPolicy.spaFallback);
    expect(bySource.get('/index.html')).toBe(nginxPolicy.spaFallback);

    const htmlFallbackSource = entries
      .map((entry) => entry.source)
      .find((source) => source.startsWith('/((?'));
    expect(htmlFallbackSource).toBeDefined();
    expect(bySource.get(htmlFallbackSource!)).toBe(nginxPolicy.spaFallback);
    expect(htmlFallbackSource).toContain('assets/');
    expect(htmlFallbackSource).toContain('api/');
    expect(htmlFallbackSource).toContain('favicon\\.svg');
    expect(htmlFallbackSource).toContain('theme-init\\.js');
    expect(htmlFallbackSource).toContain('index\\.html');
  });

  it('keeps one-year immutable caching confined to hashed /assets on Vercel', () => {
    const entries = vercelCacheControlEntries();
    expect(entries).toHaveLength(5);
    expect(
      entries.filter((entry) =>
        /immutable|max-age=31536000/.test(entry.value),
      ),
    ).toEqual([
      {
        source: '/assets/(.*)',
        value: 'public, max-age=31536000, immutable',
      },
    ]);
  });

  it('preserves the existing Vercel security header entry untouched alongside route-specific cache headers', () => {
    const securityEntry = (vercelConfig.headers ?? []).find(
      (header) => header.source === '/(.*)',
    );
    expect(securityEntry?.headers.map((entry) => entry.key)).toEqual([
      'Content-Security-Policy',
      'X-Content-Type-Options',
      'Referrer-Policy',
    ]);
    for (const entry of vercelCacheControlEntries()) {
      expect(entry.source).not.toBe('/(.*)');
    }
  });
});
