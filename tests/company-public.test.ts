import { NextRequest } from 'next/server';
import { describe, expect, it, vi } from 'vitest';
import { GET as about } from '@/app/about/route';
import { GET as privacy } from '@/app/privacy/route';
import { GET as terms } from '@/app/terms/route';
import { proxy } from '@/proxy';
import { publicEnv } from '@/lib/schemas/public-env';

// No live credentials or session lookups are needed to read the OAuth pages.
vi.mock('@/lib/schemas/public-env', () => ({ publicEnv: vi.fn(() => {
  throw new Error('No cloud settings');
}) }));

describe('public pages for Google Drive consent', () => {
  it.each([
    ['/about', about, 'Staff sign in'],
    ['/privacy', privacy, 'drive.file'],
    ['/terms', terms, 'Terms of service'],
  ] as const)('serves %s without login and links the other pages', async (path, get, content) => {
    vi.mocked(publicEnv).mockClear();
    const result = await proxy(new NextRequest(`https://example.test${path}?from=google`));
    expect(result.headers.get('x-middleware-next')).toBe('1');
    expect(publicEnv).not.toHaveBeenCalled();
    const response = get();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    const html = await response.text();
    expect(html).toContain(content);
    for (const slug of ['about', 'privacy', 'terms']) expect(html).toContain(`href="/${slug}"`);
    if (path === '/about') expect(html).toContain('href="/login"');
  });

  it.each(['/company', '/about/private', '/privacy-export', '/terms-old'])('keeps %s behind the session check', async path => {
    vi.mocked(publicEnv).mockClear();
    const result = await proxy(new NextRequest(`https://example.test${path}`));
    expect(publicEnv).toHaveBeenCalledOnce();
    expect(result.headers.get('x-middleware-next')).toBeNull();
  });
});
