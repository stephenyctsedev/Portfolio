import { describe, it, expect, beforeEach } from 'vitest';
import { createWindowManager } from '../WindowManager.js';
import { applyWallpaper, openDisplayProperties, WALLPAPERS } from './DisplayProperties.js';

describe('Display Properties', () => {
  let ctx, mem, desktopEl;
  beforeEach(() => {
    document.body.innerHTML = '<div id="desk"></div><div id="layer"></div>';
    desktopEl = document.querySelector('#desk');
    mem = new Map();
    ctx = { wm: createWindowManager(document.querySelector('#layer')), desktopEl, wallpaperUrl: '/wp.svg', storage: { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) } };
  });
  it('applies each wallpaper as a CSS background', () => {
    applyWallpaper(desktopEl, 'hills', '/wp.svg');
    expect(desktopEl.style.background).toContain('/wp.svg');
    applyWallpaper(desktopEl, 'neon', '/wp.svg');
    expect(desktopEl.style.background).toContain('gradient');
    applyWallpaper(desktopEl, 'bogus', '/wp.svg');
    expect(desktopEl.style.background).toContain('/wp.svg');
    expect(Object.keys(WALLPAPERS)).toEqual(['hills', 'neon', 'none']);
  });
  it('previews a selection and saves it on OK', () => {
    const win = openDisplayProperties(ctx);
    const select = win.el.querySelector('select');
    select.value = 'neon';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(win.el.querySelector('.xp-display-preview').style.background).toContain('gradient');
    win.el.querySelector('[data-result="OK"]').click();
    expect(mem.get('xpcomputer.wallpaper')).toBe('neon');
    expect(desktopEl.style.background).toContain('gradient');
    expect(ctx.wm.windows).toHaveLength(0);
  });
  it('uses xp.css button tabs, which cannot navigate the browser', () => {
    const win = openDisplayProperties(ctx);
    const tabs = [...win.el.querySelectorAll('[role="tablist"] > [role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual(['Themes', 'Desktop', 'Settings']);
    expect(tabs.every((t) => t.tagName === 'BUTTON' && t.type === 'button')).toBe(true);
    expect(win.el.querySelector('[role="tab"][aria-selected="true"]').textContent).toBe('Desktop');
  });
  it('focuses the existing dialog instead of opening a second one', () => {
    const first = openDisplayProperties(ctx);
    const second = openDisplayProperties(ctx);
    expect(second).toBe(first);
    expect(ctx.wm.windows).toHaveLength(1);
  });
});
