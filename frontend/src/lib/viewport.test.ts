import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const read = (relativePath: string) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

describe('edge-to-edge mobile viewport', () => {
  it('enables viewport-fit=cover and keeps safe-area insets on layout chrome', () => {
    const indexHtml = read('../../index.html');
    const appShellCss = read('../components/layout/AppShell.css');
    const sidebarCss = read('../components/layout/Sidebar.css');

    expect(indexHtml).toContain('width=device-width, initial-scale=1.0, viewport-fit=cover');
    expect(appShellCss).toContain('env(safe-area-inset-top');
    expect(appShellCss).toContain('env(safe-area-inset-left');
    expect(appShellCss).toContain('env(safe-area-inset-right');
    expect(appShellCss).toContain('env(safe-area-inset-bottom');
    expect(sidebarCss).toContain('env(safe-area-inset-left');
    expect(sidebarCss).toContain('env(safe-area-inset-right');
  });
});
