import { describe, it, expect, beforeEach, vi } from 'vitest';
import resume from '../../data/resume.json';
import { buildFileSystem, PATHS } from '../../data/filesystem.js';
import { createWindowManager } from '../WindowManager.js';
import { createMenus } from '../Menu.js';
import { openExplorer } from './Explorer.js';

const portfolio = {
  projects: [{
    slug: 'dior-lip-glow', folder: 'Dior Lip Glow', name: 'Dior Lip Glow Face Detection',
    category: 'company', tagline: 'Gesture-controlled mini-game.', description: 'A Dior-branded mini-game.',
    tech: ['Unity', 'C#'],
    media: [
      { file: 'img1.jpg', kind: 'image', src: 'portfolio/dior-lip-glow/img1.jpg', thumb: 'portfolio/dior-lip-glow/thumbs/img1.jpg', width: 1600, height: 1067 },
      { file: 'img2.jpg', kind: 'image', src: 'portfolio/dior-lip-glow/img2.jpg', thumb: 'portfolio/dior-lip-glow/thumbs/img2.jpg', width: 1600, height: 900 },
    ],
  }],
};
const PICTURES = `${PATHS.myDocuments}\\My Pictures`;
const PROJECT = `${PICTURES}\\Dior Lip Glow`;

describe('explorer', () => {
  let ctx, launched;
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"><div id="layer"></div></div>';
    launched = [];
    ctx = {
      wm: createWindowManager(document.querySelector('#layer')),
      fs: buildFileSystem(resume, portfolio),
      mediaBase: '/XPcomputer/',
      registry: { launch: (id, payload) => launched.push([id, payload]) },
      dialogs: { message: () => Promise.resolve('OK') },
      menus: createMenus(document.querySelector('#screen')),
      toDesktopPoint: (x, y) => ({ x, y }),
    };
  });
  const labels = (win) => [...win.el.querySelectorAll('.xp-item:not(.xp-item-header) .xp-item-label')].map((l) => l.textContent);
  const address = (win) => win.el.querySelector('.xp-ie-url input').value;

  it('lists My Computer, navigates into C:, and goes back up', () => {
    const win = openExplorer(ctx, PATHS.myComputer);
    expect(labels(win)).toEqual(['3½ Floppy (A:)', 'Local Disk (C:)', 'CD Drive (D:)', 'Shared Documents']);
    expect(win.el.querySelector('.xp-explorer-status').textContent).toBe('4 object(s)');
    win.el.querySelector('[data-name="Local Disk (C:)"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(address(win)).toBe('C:');
    expect(win.title).toBe('Local Disk (C:)');
    expect(labels(win)).toEqual(['Documents and Settings', 'Program Files', 'WINDOWS']);
    win.el.querySelector('[data-cmd="up"]').click();
    expect(address(win)).toBe('My Computer');
    win.el.querySelector('[data-cmd="back"]').click();
    expect(address(win)).toBe('C:');
    win.el.querySelector('[data-cmd="forward"]').click();
    expect(address(win)).toBe('My Computer');
  });

  const groupTitles = (win) => [...win.el.querySelectorAll('.xp-taskpane-title')].map((t) => t.textContent);
  const otherPlaces = (win) => {
    const group = [...win.el.querySelectorAll('.xp-taskpane-group')].find((g) => g.querySelector('.xp-taskpane-title').textContent === 'Other Places');
    return [...group.querySelectorAll('a')].map((a) => a.textContent);
  };
  const placeField = (win) => win.el.querySelector('.xp-explorer-place').textContent;

  it('Other Places never lists the open folder and never lists a place twice', () => {
    const pictures = openExplorer(ctx, PICTURES);
    expect(otherPlaces(pictures)).toEqual(['My Documents', 'My Computer']);
    const documents = openExplorer(ctx, PATHS.myDocuments);
    expect(otherPlaces(documents)).not.toContain('My Documents');
    expect(otherPlaces(documents)).toContain('My Computer');
    const project = openExplorer(ctx, PROJECT);
    expect(otherPlaces(project)).toEqual(['My Pictures', 'My Documents', 'My Computer']);
    for (const win of [pictures, documents, project]) expect(new Set(otherPlaces(win)).size).toBe(otherPlaces(win).length);
  });

  it('the status bar names the folder that is open, not always My Computer', () => {
    expect(placeField(openExplorer(ctx, PATHS.myComputer))).toBe('My Computer');
    expect(placeField(openExplorer(ctx, PICTURES))).toBe('My Pictures');
    expect(placeField(openExplorer(ctx, PROJECT))).toBe('Dior Lip Glow');
    expect(placeField(openExplorer(ctx, PATHS.recycleBin))).toBe('Recycle Bin');
  });

  it('puts a project\'s Details first so its description is on screen without scrolling', () => {
    const project = openExplorer(ctx, PROJECT);
    expect(groupTitles(project)).toEqual(['Details', 'File and Folder Tasks', 'Other Places']);
    project.el.querySelector('[data-name="img1.jpg"]').click();
    expect(groupTitles(project)).toEqual(['Details', 'Selected Item', 'File and Folder Tasks', 'Other Places']);
    expect(groupTitles(openExplorer(ctx, PATHS.myDocuments))).toEqual(['File and Folder Tasks', 'Other Places', 'Details']);
  });

  it('reports each folder navigated into, but not the initial open or back/forward', () => {
    const track = vi.fn();
    ctx.track = track;
    const win = openExplorer(ctx, PATHS.myComputer);
    expect(track).not.toHaveBeenCalled();
    win.el.querySelector('[data-name="Local Disk (C:)"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('app_open', { app_id: 'explorer', path: 'C:' });
    win.el.querySelector('[data-cmd="back"]').click();
    win.el.querySelector('[data-cmd="forward"]').click();
    expect(track).toHaveBeenCalledTimes(1);
  });

  it('opens files through the registry and drives through the error app', () => {
    const docs = openExplorer(ctx, PATHS.myDocuments);
    docs.el.querySelector('[data-name="resume.pdf"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(launched[0][0]).toBe('reader');
    const pc = openExplorer(ctx, PATHS.myComputer);
    pc.el.querySelector('[data-name="3½ Floppy (A:)"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(launched[1][0]).toBe('error');
    expect(launched[1][1]).toMatchObject({ title: '3½ Floppy (A:)', buttons: ['Retry', 'Cancel'] });
    pc.el.querySelector('[data-name="Shared Documents"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(address(pc)).toBe(PATHS.myDocuments);
  });

  it('switches to details view with a type column', () => {
    const win = openExplorer(ctx, 'C:\\WINDOWS\\system32');
    win.el.querySelector('[data-cmd="views"]').click();
    document.querySelector('.xp-menu .xp-menu-item:nth-child(3)').click();
    expect(win.el.querySelector('.xp-explorer-items').classList.contains('xp-view-details')).toBe(true);
    expect(win.el.querySelector('[data-name="sol.exe"] .xp-item-type').textContent).toBe('Application');
  });
});

describe('explorer thumbnails', () => {
  let ctx, launched;
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"><div id="layer"></div></div>';
    launched = [];
    ctx = {
      wm: createWindowManager(document.querySelector('#layer')),
      fs: buildFileSystem(resume, portfolio),
      mediaBase: '/XPcomputer/',
      registry: { launch: (id, p) => launched.push([id, p]) },
      dialogs: { message: () => Promise.resolve('OK') },
      menus: createMenus(document.querySelector('#screen')),
      toDesktopPoint: (x, y) => ({ x, y }),
    };
  });

  it('auto-picks thumbnails inside a folder of media and paints the images', () => {
    const win = openExplorer(ctx, PROJECT);
    expect(win.el.querySelector('.xp-explorer-items').classList.contains('xp-view-thumbnails')).toBe(true);
    const img = win.el.querySelector('[data-name="img1.jpg"] img.xp-item-thumb');
    expect(img.getAttribute('src')).toBe('/XPcomputer/portfolio/dior-lip-glow/thumbs/img1.jpg');
  });

  it('auto-picks icons for a folder of folders', () => {
    const win = openExplorer(ctx, PICTURES);
    expect(win.el.querySelector('.xp-explorer-items').classList.contains('xp-view-icons')).toBe(true);
  });

  it('an explicit view choice sticks across navigation', () => {
    const win = openExplorer(ctx, PICTURES);
    win.el.querySelector('[data-cmd="views"]').click();
    document.querySelector('.xp-menu .xp-menu-item:nth-child(3)').click();
    expect(win.el.querySelector('.xp-explorer-items').classList.contains('xp-view-details')).toBe(true);
    win.el.querySelector('[data-name="Dior Lip Glow"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(win.el.querySelector('.xp-explorer-items').classList.contains('xp-view-details')).toBe(true);
  });

  it('falls back to the file icon when a thumbnail fails to load', () => {
    const win = openExplorer(ctx, PROJECT);
    const img = win.el.querySelector('[data-name="img1.jpg"] img.xp-item-thumb');
    img.dispatchEvent(new Event('error'));
    expect(win.el.querySelector('[data-name="img1.jpg"] img.xp-item-thumb')).toBeNull();
    expect(win.el.querySelector('[data-name="img1.jpg"] .xp-ico')).not.toBeNull();
  });

  it('shows the project prose in the task pane details group', () => {
    const win = openExplorer(ctx, PROJECT);
    const details = win.el.querySelector('.xp-taskpane').textContent;
    expect(details).toContain('Dior Lip Glow Face Detection');
    expect(details).toContain('Gesture-controlled mini-game.');
    expect(details).toContain('A Dior-branded mini-game.');
    expect(details).toContain('Unity, C#');
  });

  it('names the job a project was built at, and nothing for a project without one', () => {
    const job = resume.experience.find((j) => j.company.startsWith('Sun Wah Supermarket'));
    expect(openExplorer(ctx, PROJECT).el.querySelector('.xp-taskpane').textContent).not.toContain('Built at work');
    ctx.fs = buildFileSystem(resume, { projects: [{ ...portfolio.projects[0], job: 'Sun Wah Supermarket' }] });
    const details = openExplorer(ctx, PROJECT).el.querySelector('.xp-taskpane').textContent;
    expect(details).toContain(`Built at work: ${job.title}, Sun Wah Supermarket (${job.period})`);
  });

  it('adds the selected file next to the project details, without replacing them', () => {
    const win = openExplorer(ctx, PROJECT);
    win.el.querySelector('[data-name="img2.jpg"]').click();
    const details = win.el.querySelector('.xp-taskpane').textContent;
    expect(details).toContain('Dior Lip Glow Face Detection');
    expect(details).toContain('Gesture-controlled mini-game.');
    expect(details).toContain('img2.jpg');
    expect(details).toContain('1600 x 900');
  });

  it('shows no selected-item group until a file is picked', () => {
    const win = openExplorer(ctx, PROJECT);
    expect([...win.el.querySelectorAll('.xp-taskpane-title')].map((t) => t.textContent)).not.toContain('Selected Item');
  });

  it('offers a slide show link that launches the viewer at the first item', () => {
    const win = openExplorer(ctx, PROJECT);
    const link = [...win.el.querySelectorAll('.xp-taskpane a')].find((a) => a.textContent === 'View as a slide show');
    link.click();
    expect(launched.at(-1)).toEqual(['viewer', { slug: 'dior-lip-glow', index: 0, slideshow: true }]);
  });

  it('offers no slide show link outside a project folder', () => {
    const win = openExplorer(ctx, PICTURES);
    const link = [...win.el.querySelectorAll('.xp-taskpane a')].find((a) => a.textContent === 'View as a slide show');
    expect(link).toBeUndefined();
  });
});

describe('explorer story in a project folder', () => {
  const withStory = { projects: [{ ...portfolio.projects[0], story: ['Why I built it.', 'How it went.'] }] };
  let ctx, launched;
  const storyLink = (win) => [...win.el.querySelectorAll('.xp-taskpane a')].find((a) => a.textContent === 'Read the story');
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"><div id="layer"></div></div>';
    launched = [];
    ctx = {
      wm: createWindowManager(document.querySelector('#layer')),
      fs: buildFileSystem(resume, withStory),
      mediaBase: '/XPcomputer/',
      registry: { launch: (id, p) => launched.push([id, p]) },
      dialogs: { message: () => Promise.resolve('OK') },
      menus: createMenus(document.querySelector('#screen')),
      toDesktopPoint: (x, y) => ({ x, y }),
    };
  });

  it('keeps the thumbnails view with the story file in the folder', () => {
    const win = openExplorer(ctx, PROJECT);
    expect(win.el.querySelector('.xp-explorer-items').classList.contains('xp-view-thumbnails')).toBe(true);
    expect(win.el.querySelector('[data-name="The story.txt"]')).not.toBeNull();
  });

  it('offers "Read the story" first, and it opens the story in Notepad', () => {
    const win = openExplorer(ctx, PROJECT);
    const tasks = [...win.el.querySelectorAll('.xp-taskpane a')].map((a) => a.textContent);
    expect(tasks.indexOf('Read the story')).toBeLessThan(tasks.indexOf('View as a slide show'));
    storyLink(win).click();
    const [app, payload] = launched.at(-1);
    expect(app).toBe('notepad');
    expect(payload.title).toBe('The story.txt');
    expect(payload.text).toBe('Dior Lip Glow Face Detection\n\nWhy I built it.\n\nHow it went.');
  });

  it('offers no story link in a project folder without a story', () => {
    ctx.fs = buildFileSystem(resume, portfolio);
    expect(storyLink(openExplorer(ctx, PROJECT))).toBeUndefined();
  });
});

describe('explorer internet shortcut in a project folder', () => {
  const linked = {
    projects: [{
      ...portfolio.projects[0], url: 'https://example.com/play/dior',
    }],
  };
  let ctx, launched;
  beforeEach(() => {
    document.body.innerHTML = '<div id="screen"><div id="layer"></div></div>';
    launched = [];
    ctx = {
      wm: createWindowManager(document.querySelector('#layer')),
      fs: buildFileSystem(resume, linked),
      mediaBase: '/XPcomputer/',
      registry: { launch: (id, p) => launched.push([id, p]) },
      dialogs: { message: () => Promise.resolve('OK') },
      menus: createMenus(document.querySelector('#screen')),
      toDesktopPoint: (x, y) => ({ x, y }),
    };
  });

  it('still auto-picks thumbnails for a project folder holding a shortcut', () => {
    const win = openExplorer(ctx, PROJECT);
    expect(win.el.querySelector('.xp-explorer-items').classList.contains('xp-view-thumbnails')).toBe(true);
    expect(win.el.querySelector('[data-name="img1.jpg"] img.xp-item-thumb')).not.toBeNull();
  });

  it('draws the shortcut as an icon rather than a broken thumbnail', () => {
    const win = openExplorer(ctx, PROJECT);
    const item = win.el.querySelector('[data-name="Play Dior Lip Glow.url"]');
    expect(item.querySelector('img.xp-item-thumb')).toBeNull();
    expect(item.querySelector('.xp-ico')).not.toBeNull();
  });

  it('opens the live game in a new tab when the shortcut is double-clicked', () => {
    const win = openExplorer(ctx, PROJECT);
    win.el.querySelector('[data-name="Play Dior Lip Glow.url"]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(launched.at(-1)[0]).toBe('external');
    expect(launched.at(-1)[1]).toMatchObject({ url: 'https://example.com/play/dior' });
  });

  it('describes the selected shortcut with its type and destination', () => {
    const win = openExplorer(ctx, PROJECT);
    win.el.querySelector('[data-name="Play Dior Lip Glow.url"]').click();
    const groups = [...win.el.querySelectorAll('.xp-taskpane-group')];
    const selected = groups.find((g) => g.querySelector('.xp-taskpane-title').textContent === 'Selected Item');
    expect(selected.textContent).toContain('Play Dior Lip Glow.url');
    expect(selected.textContent).toContain('Internet Shortcut');
    expect(selected.textContent).toContain('https://example.com/play/dior');
  });

  it('keeps the project details beside the selected shortcut', () => {
    const win = openExplorer(ctx, PROJECT);
    win.el.querySelector('[data-name="Play Dior Lip Glow.url"]').click();
    const pane = win.el.querySelector('.xp-taskpane').textContent;
    expect(pane).toContain('Dior Lip Glow Face Detection');
    expect(pane).toContain('Gesture-controlled mini-game.');
  });

  it('shows no selected-item group for a shortcut that goes to a folder', () => {
    const win = openExplorer(ctx, PATHS.myComputer);
    win.el.querySelector('[data-name="Shared Documents"]').click();
    expect([...win.el.querySelectorAll('.xp-taskpane-title')].map((t) => t.textContent)).not.toContain('Selected Item');
  });
});
