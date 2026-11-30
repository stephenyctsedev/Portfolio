import { describe, it, expect } from 'vitest';
import resume from '../../data/resume.json';
import { renderHomepage } from './Homepage.js';

const opts = { pdfHref: '/XPcomputer/resume/resume-main.pdf', repoUrl: 'https://github.com/stephenyctsedev/XPcomputer', visitors: 42 };

describe('renderHomepage', () => {
  const html = renderHomepage(resume, opts);

  it('renders every resume section', () => {
    expect(html).toContain(resume.displayName);
    expect(html).toContain(resume.title);
    expect(html).toContain(resume.summary.slice(0, 40));
    // Compare rendered text, not raw markup: bullets may contain characters (apostrophes) that are correctly HTML-escaped.
    const text = new DOMParser().parseFromString(html, 'text/html').body.textContent;
    for (const job of resume.experience) { expect(text).toContain(job.title); expect(text).toContain(job.bullets[0]); }
    for (const skill of resume.expertise) expect(html).toContain(skill);
    for (const e of resume.education) expect(html).toContain(e.degree);
    for (const l of resume.languages) expect(html).toContain(`${l.name}: ${l.level}`);
    expect(html).toContain(`mailto:${resume.contact.email}`);
    expect(html).toContain(resume.contact.linkedin);
    expect(html).toContain(`Last updated: ${resume.updated}`);
  });
  it('links the PDF through the reader app and the repo externally', () => {
    expect(html).toMatch(/<a[^>]+href="\/XPcomputer\/resume\/resume-main.pdf"[^>]+data-app="reader"/);
    expect(html).toContain(opts.repoUrl);
  });
  it('shows a six digit visitor counter', () => {
    const digits = [...html.matchAll(/<span class="digit">(\d)<\/span>/g)].map((m) => m[1]).join('');
    expect(digits).toBe('000042');
  });
  it('never shows the phone number or the legal full name', () => {
    expect(html).not.toMatch(/\(\d{3}\) \d{3}-\d{4}/);
    expect(html).not.toContain(resume.fullName);
  });
  it('escapes HTML in content', () => {
    expect(renderHomepage({ ...resume, displayName: '<b>x</b>' }, opts)).toContain('&lt;b&gt;x&lt;/b&gt;');
  });
  describe("a job's repo link", () => {
    const job = { period: '2025 – Present', title: 'Personal Project: X', company: 'Self-Directed, Winnipeg, Canada', link: { href: 'https://github.com/o/x', label: 'github.com/o/x' }, bullets: ['did a thing'] };
    const page = (j) => renderHomepage({ ...resume, experience: [j] }, opts);

    it('shows the link after the company as a new-tab link', () => {
      const out = page(job);
      expect(out).toContain('<i>Self-Directed, Winnipeg, Canada</i>');
      expect(out).toContain('<a href="https://github.com/o/x" target="_blank" rel="noopener">github.com/o/x</a>');
    });
    it('escapes the link href and label', () => {
      const out = page({ ...job, link: { href: 'https://a.b/?q="x"', label: '<b>' } });
      expect(out).toContain('&quot;');
      expect(out).toContain('&lt;b&gt;');
      expect(out).not.toContain('<a href="https://a.b/?q="x"');
    });
    it('renders jobs without a link exactly as before', () => {
      expect(page({ ...job, link: undefined })).toContain('<i>Self-Directed, Winnipeg, Canada</i><ul>');
    });
  });
  describe('a project built at a job', () => {
    const job = { period: '2023 – Present', title: 'Store Associate', company: 'Acme Market, Winnipeg, Canada', bullets: ['stocked shelves'] };
    const project = { folder: 'Stock App', name: 'Stock App', job: 'Acme Market', linkVerb: 'Try', url: 'https://example.com/demo/', sourceUrl: 'https://github.com/o/stock' };
    const page = (portfolio) => renderHomepage({ ...resume, experience: [job, { ...job, company: 'Other Co, Winnipeg' }] }, { ...opts, portfolio });

    it('lists the project under that job, with its folder, demo and source', () => {
      const out = page({ projects: [project] });
      expect(out).toContain('data-path="C:\\Documents and Settings\\Stephen\\My Documents\\My Pictures\\Stock App"');
      expect(out).toContain('<a href="https://example.com/demo/" target="_blank" rel="noopener">Try the demo</a>');
      expect(out).toContain('<a href="https://github.com/o/stock" target="_blank" rel="noopener">Source on GitHub</a>');
      expect(out.match(/class="job-project"/g)).toHaveLength(1);
    });
    it('shows no project line without a portfolio or a matching job', () => {
      expect(page(undefined)).not.toContain('job-project');
      expect(page({ projects: [{ ...project, job: 'Nobody' }] })).not.toContain('job-project');
    });
    it('links the warehouse & group-buy apps under the current job in the real data', async () => {
      const { default: portfolio } = await import('../../data/portfolio.json');
      const out = renderHomepage(resume, { ...opts, portfolio });
      const row = out.split('<tr>').find((r) => r.includes('Sun Wah Supermarket'));
      expect(row).toContain('Warehouse Stock &amp; Group-Buy Pickup Apps');
      expect(row).toContain('https://github.com/stephenyctsedev/internal-app-demo');
      expect(row).toContain('<details class="job-story"><summary>The story behind it</summary>');
    });
    it('folds the project\'s story open under its line, one escaped paragraph each', () => {
      const out = page({ projects: [{ ...project, story: ['Why I <built> it.', 'How it went.'] }] });
      expect(out).toContain('</p><details class="job-story"><summary>The story behind it</summary><p>Why I &lt;built&gt; it.</p><p>How it went.</p></details>');
    });
    it('shows no story block for a project without a story', () => {
      expect(page({ projects: [project] })).not.toContain('job-story');
      expect(page({ projects: [{ ...project, story: [] }] })).not.toContain('job-story');
    });
  });
  it('links Projects and Portfolio into My Pictures rather than off-site', () => {
    const html = renderHomepage(resume, { pdfHref: '/x.pdf', repoUrl: 'https://example.com' });
    expect(html).toContain('data-app="explorer"');
    expect(html).toContain('data-path="C:\\Documents and Settings\\Stephen\\My Documents\\My Pictures"');
    expect(html).toContain('>Projects<');
    expect(html).not.toContain(resume.contact.portfolio);
  });
  it('gives the scroller its own class so the counter digits are not swept up by it', () => {
    expect(html).toMatch(/<div class="marquee"><span class="marquee-text">/);
  });

  it('the marquee animation rule cannot match a visitor-counter digit', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/xp/apps/homepage.css', 'utf8');
    const animated = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)]
      .filter(([, , body]) => /animation\s*:\s*marquee/.test(body))
      .map(([, selector]) => selector.trim());
    expect(animated.length).toBeGreaterThan(0);

    const host = document.createElement('div');
    host.innerHTML = '<div class="marquee"><span class="marquee-text">hi <span class="digit">7</span></span></div>';
    const digit = host.querySelector('.digit');
    const scroller = host.querySelector('.marquee-text');
    for (const selector of animated) {
      expect(digit.matches(selector)).toBe(false);
      expect(scroller.matches(selector)).toBe(true);
    }
  });

  it('stops the marquee scrolling when the visitor prefers reduced motion', async () => {
    const { readFileSync } = await import('node:fs');
    const css = readFileSync('src/xp/apps/homepage.css', 'utf8');
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)[^}]*\.marquee-text[^}]*animation: none/s);
  });

  // The page is a fixed 760px table; on a phone (and a narrowed IE window) it has to reflow instead.
  describe('narrow layout', () => {
    const narrow = async () => {
      const { readFileSync } = await import('node:fs');
      const css = readFileSync('src/xp/apps/homepage.css', 'utf8');
      const start = css.indexOf('@media (max-width: 699.98px)');
      expect(start).toBeGreaterThan(-1);
      return css.slice(start);
    };

    it('lets the page table shrink to the viewport instead of staying 760px wide', async () => {
      expect(await narrow()).toMatch(/\.page\s*\{[^}]*width:\s*100%/);
    });
    it('uses a fixed table layout so the nowrap marquee cannot widen the page past the screen', async () => {
      expect(await narrow()).toMatch(/\.page\s*\{[^}]*table-layout:\s*fixed/);
    });
    it('stacks the experience and skills tables into one column', async () => {
      const css = await narrow();
      expect(css).toMatch(/\.jobs td[^{]*\{[^}]*display:\s*block/);
      expect(css).toMatch(/\.skills td[^{]*\{[^}]*display:\s*block/);
    });
    it('does not touch the default (800px IE window) layout', async () => {
      const { readFileSync } = await import('node:fs');
      const css = readFileSync('src/xp/apps/homepage.css', 'utf8');
      const outside = css.slice(0, css.indexOf('@media (max-width: 699.98px)'));
      expect(outside).not.toMatch(/\.jobs td[^{]*\{[^}]*display:\s*block/);
    });
  });
});
