// Writes a ready-made page for every note, so search engines and link previews (LinkedIn, WhatsApp, X)
// see the note itself, not an empty page that only fills in with JavaScript:
//   notes/<course>/<slug>/index.html  the note's text, its own title, description, link preview and canonical address
//   og/<course>/<slug>.jpg            its link preview image (drawn only when the note's title or course changes)
//   sitemap.xml, robots.txt, 404.html
// Visitors with JavaScript get the full site on the same address: assets/app.js reads the note from the path.
// Run from the repository root after tools/manifest.py:  NOTES_DIR=<clones> node tools/pages.mjs
// OG_IMAGES=0 skips the preview images (no browser needed).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const { marked } = require('marked');
const ROOT = process.cwd();
const SITE = 'https://ammaryasser28.github.io';
const NOTES = process.env.NOTES_DIR;
if (!NOTES) { console.error('NOTES_DIR is required'); process.exit(1); }
const OG = process.env.OG_IMAGES !== '0';
const h36 = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const nameOf = (n) => (/^overview$/i.test(String(n.title).trim()) && n.sub && n.sub.length ? n.sub[n.sub.length - 1] : n.title);
const plain = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const clip = (s, n = 155) => (s.length <= n ? s : `${s.slice(0, n).replace(/\s+\S*$/, '')}…`);
const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/manifest.json'), 'utf8'));
const shell = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const { owner, branch } = manifest;
const raw = (t, p) => `https://raw.githubusercontent.com/${owner}/${t.repo}/${branch}/${p.split('/').map(encodeURIComponent).join('/')}`;
const notePath = (t, n) => `notes/${t.slug}/${n.slug}/`;
const bySrc = new Map();
manifest.tracks.forEach((t) => t.sections.forEach((s) => s.notes.forEach((n) => bySrc.set(`${t.slug}|${n.path}`, n))));

// the note's Markdown as HTML for a page that works without JavaScript: images from the course repo,
// links to other notes to their own pages, no table of contents (its #links only work in the full site)
function body(t, n, md) {
  let html = marked.parse(md.replace(/^\ufeff/, ''), { gfm: true, headerIds: false, mangle: false });
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  html = html.replace(/<h([1-3])>([^<]*(?:Table of Contents|Contents|الفهرس|المحتويات)[^<]*)<\/h\1>\s*<(ul|ol)>[\s\S]*?<\/\3>/i, '');
  html = html.replace(/^\s*<h1>[\s\S]*?<\/h1>/, '');
  const dir = n.path.split('/').slice(0, -1).join('/');
  html = html.replace(/(<img[^>]*\ssrc=")([^"]+)"/g, (m, a, src) => {
    if (/^(https?:|data:)/.test(src)) return m;
    const p = new URL(src, `https://x/${dir ? `${dir}/` : ''}`).pathname.slice(1).split('/').map(decodeURIComponent).join('/');
    return `${a}${raw(t, p)}" loading="lazy"`;
  });
  html = html.replace(/(<a[^>]*\shref=")([^"]+)"/g, (m, a, href) => {
    if (/^(https?:|mailto:)/.test(href)) return m;
    if (href.startsWith('#')) return `${a}${notePath(t, n)}${href}"`;
    const [p] = href.split('#');
    if (!/\.md$/i.test(p)) return m;
    const target = new URL(p, `https://x/${dir ? `${dir}/` : ''}`).pathname.slice(1).split('/').map(decodeURIComponent).join('/');
    const other = bySrc.get(`${t.slug}|${target}`);
    return other ? `${a}${notePath(t, other)}"` : `${a}https://github.com/${owner}/${t.repo}/blob/${branch}/${encodeURI(target)}"`;
  });
  return html;
}
// one or two sentences on what the note teaches: its "goal of this section" box or its first real paragraph
function describe(html, fallback) {
  const parts = [...html.matchAll(/<(blockquote|p)>([\s\S]*?)<\/\1>/g)].map((m) => plain(m[2]))
    .map((s) => s.replace(/^((the\s+)?goal(\s+of\s+this\s+(section|note|lesson|part))?|الهدف(\s+من\s+\S+(\s+\S+)?\s+د[هي])?)\s*:\s*/i, '').trim())
    .filter((s) => s.length >= 60 && !/^\|/.test(s));
  return clip(parts[0] || fallback);
}

function page(t, n, i, all, mix, en) {
  const title = nameOf(n);
  const url = `${SITE}/${notePath(t, n)}`;
  const desc = describe(en || mix, `${title}: a ${t.name} study note by Bn Yasser.`);
  const img = OG ? `${SITE}/og/${t.slug}/${n.slug}.jpg` : `${SITE}/assets/og.png`;
  const prev = all[i - 1], next = all[i + 1];
  const ld = [{
    '@context': 'https://schema.org', '@type': 'TechArticle', headline: title, description: desc, url, image: img,
    inLanguage: en ? ['ar', 'en'] : 'ar', author: { '@type': 'Person', name: 'Bn Yasser', alternateName: 'Amr Yasser', url: `${SITE}/whoami/` },
    isPartOf: { '@type': 'Course', name: t.name, url: `${SITE}/?t=${t.slug}` }, ...(n.updated ? { dateModified: n.updated } : {}), ...(n.added ? { datePublished: n.added } : {}),
  }, {
    '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Blue Team Notes', item: `${SITE}/` },
      { '@type': 'ListItem', position: 2, name: t.name, item: `${SITE}/?t=${t.slug}` },
      { '@type': 'ListItem', position: 3, name: title, item: url },
    ],
  }];
  const head = [
    `<title>${esc(title)} | ${esc(t.name)} | Bn Yasser</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${url}">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:title" content="${esc(title)} | Blue Team Notes">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:image" content="${img}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="${OG ? 630 : 627}">`,
    `<meta property="og:image:alt" content="${esc(`${title}, a ${t.name} note on Blue Team Notes`)}">`,
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n');
  let html = shell
    .replace(/<title>[\s\S]*?<\/title>\n/, '')
    .replace(/<meta name="description"[^>]*>\n/, '')
    .replace(/<link rel="canonical"[^>]*>\n/, '')
    .replace(/<meta property="og:[^>]*>\n/g, '')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n/g, '')
    .replace('<meta name="twitter:card"', `${head}\n<meta name="twitter:card"`);
  const article = `
    <article class="note static-note" data-c="${t.slug}">
      <nav class="strail" aria-label="You are here"><ol><li><a href="./">Blue Team Notes</a></li><li><a href="?t=${t.slug}">${esc(t.name)}</a></li><li aria-current="page">${esc(title)}</li></ol></nav>
      <header class="note-head"><h1>${esc(title)}</h1>
        <p class="meta">${esc(t.name)}${n.section ? ` · ${esc(n.section)}` : ''} · Note ${i + 1} of ${all.length}${n.updated ? ` · Updated <time datetime="${n.updated}">${fmtDate(n.updated)}</time>` : ''} · by <a href="whoami/">Bn Yasser</a></p>
      </header>
      <div class="prose" dir="auto" lang="ar">${mix}</div>
      ${en ? `<section class="prose" lang="en" dir="ltr"><h2>English version</h2>${en}</section>` : ''}
      <nav class="pager" aria-label="Previous and next note">
        ${prev ? `<a class="prev" href="${notePath(t, prev)}"><small>Previous</small>${esc(nameOf(prev))}</a>` : '<span></span>'}
        ${next ? `<a class="next" href="${notePath(t, next)}"><small>Next</small>${esc(nameOf(next))}</a>` : ''}
      </nav>
    </article>`;
  html = html.replace(/<main id="main" tabindex="-1">[\s\S]*?<\/main>/, `<main id="main" tabindex="-1">${article}\n  </main>`);
  return { html, title, desc };
}

// ---------- the author's profile: whoami/ and whoami/ar/ ----------
// The page itself is drawn by assets/app.js (ME and ME_AR); this copy is what search engines and link previews read.
// Keep the summary in step with ME.summary / ME_AR.summary there.
const WHO = {
  en: { url: `${SITE}/whoami/`, lang: 'en', dir: 'ltr', role: 'SOC Analyst & Cybersecurity Instructor', place: 'Cairo, Egypt',
    summary: 'Blue Team and SOC-focused cybersecurity professional with a Computer Science degree and a SOC-specialized Cybersecurity Diploma. Hands-on in security monitoring, alert triage, log analysis and incident investigation with Splunk SIEM, Wireshark, and Windows Security Event Logs.',
    open: 'Open to SOC Analyst roles', cv: 'Download CV', other: ['whoami/ar/', 'اقرأ الصفحة بالعربي'] },
  ar: { url: `${SITE}/whoami/ar/`, lang: 'ar', dir: 'rtl', role: 'SOC Analyst & Cybersecurity Instructor', place: 'القاهرة، مصر',
    summary: 'متخصص في الأمن السيبراني بتركيز على الـ Blue Team والـ SOC، حاصل على بكالوريوس علوم الحاسب ودبلومة أمن سيبراني تخصص SOC. خبرة عملية في Security Monitoring وAlert Triage وLog Analysis والتحقيق في الحوادث باستخدام Splunk SIEM وWireshark وWindows Security Event Logs.',
    open: 'متاح لوظائف SOC Analyst', cv: 'تحميل الـ CV', other: ['whoami/', 'Read this page in English'] },
};
function whoPage(k) {
  const w = WHO[k];
  const title = `Bn Yasser (Amr Yasser) | ${w.role}`;
  const desc = clip(w.summary);
  const ld = [{
    '@context': 'https://schema.org', '@type': 'ProfilePage', url: w.url, inLanguage: w.lang,
    mainEntity: { '@type': 'Person', '@id': `${SITE}/#me`, name: 'Bn Yasser', alternateName: 'Amr Yasser', jobTitle: w.role, description: w.summary,
      image: `${SITE}/assets/og-whoami.jpg`, address: { '@type': 'PostalAddress', addressLocality: 'Cairo', addressCountry: 'EG' },
      sameAs: ['https://www.linkedin.com/in/bn-yasser/', 'https://github.com/ammaryasser28'] },
  }];
  const head = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${w.url}">`,
    `<link rel="alternate" hreflang="en" href="${WHO.en.url}">`,
    `<link rel="alternate" hreflang="ar" href="${WHO.ar.url}">`,
    `<link rel="alternate" hreflang="x-default" href="${WHO.en.url}">`,
    `<meta property="og:type" content="profile">`,
    `<meta property="og:url" content="${w.url}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:image" content="${SITE}/assets/og-whoami.jpg">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="Bn Yasser, ${esc(w.role)}">`,
    `<meta property="profile:first_name" content="Amr">`,
    `<meta property="profile:last_name" content="Yasser">`,
    `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
  ].join('\n');
  let html = shell
    .replace(/<title>[\s\S]*?<\/title>\n/, '')
    .replace(/<meta name="description"[^>]*>\n/, '')
    .replace(/<link rel="canonical"[^>]*>\n/, '')
    .replace(/<meta property="og:[^>]*>\n/g, '')
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n/g, '')
    .replace('<meta name="twitter:card"', `${head}\n<meta name="twitter:card"`);
  if (k === 'ar') html = html.replace(/<html lang="[^"]*"/, '<html lang="ar"');
  const body = `
    <article class="note static-note static-who" lang="${w.lang}" dir="${w.dir}">
      <header class="note-head"><p>${esc(w.open)}</p><h1>Bn Yasser</h1><p>Amr Yasser · <span dir="ltr">${esc(w.role)}</span> · ${esc(w.place)}</p></header>
      <p>${esc(w.summary)}</p>
      <p><a href="assets/Amr_Yasser_SOC_Analyst_CV.pdf">${esc(w.cv)}</a> · <a href="https://www.linkedin.com/in/bn-yasser/">LinkedIn</a> · <a href="https://github.com/ammaryasser28">GitHub</a> · <a href="${w.other[0]}">${esc(w.other[1])}</a></p>
    </article>`;
  return html.replace(/<main id="main" tabindex="-1">[\s\S]*?<\/main>/, `<main id="main" tabindex="-1">${body}\n  </main>`);
}
for (const k of ['en', 'ar']) {
  const dir = path.join(ROOT, k === 'en' ? 'whoami' : 'whoami/ar');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), whoPage(k));
}

// ---------- the preview images ----------
const OG_INDEX = path.join(ROOT, 'og/index.json');
const ogDone = fs.existsSync(OG_INDEX) ? JSON.parse(fs.readFileSync(OG_INDEX, 'utf8')) : {};
const OG_VERSION = 1; // bump to redraw every image after changing the design below
const ogCard = (t, title, num) => `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@500;600;700&display=swap" rel="stylesheet">
<style>
  html,body{margin:0;width:1200px;height:630px;overflow:hidden}
  body{font-family:'IBM Plex Sans',sans-serif;color:#fff;background:#0b1220;position:relative}
  .grid{position:absolute;inset:0;background-image:linear-gradient(rgba(70,100,200,.12) 1px,transparent 1px),linear-gradient(90deg,rgba(70,100,200,.12) 1px,transparent 1px);background-size:48px 48px}
  .glow{position:absolute;right:-160px;top:-200px;width:720px;height:720px;border-radius:50%;background:radial-gradient(circle,rgba(66,98,230,.45),transparent 65%)}
  .bar{position:absolute;left:0;top:0;bottom:0;width:10px;background:linear-gradient(#4f74ff,#2747c9)}
  .in{position:absolute;inset:72px 84px 64px 84px;display:flex;flex-direction:column}
  .top{display:flex;align-items:center;gap:20px}
  .top img{width:72px;height:72px}
  .eyebrow{font-size:26px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:#8fa6ff}
  h1{margin:auto 0;font-size:${title.length > 60 ? 58 : title.length > 36 ? 68 : 80}px;line-height:1.08;font-weight:700;letter-spacing:-.02em;max-width:1000px}
  .foot{display:flex;justify-content:space-between;align-items:center;font-size:26px;color:#c3cde0}
  .foot b{color:#fff;font-weight:600}
  .chip{padding:8px 18px;border:1px solid #2c3a57;border-radius:999px;background:#121c30}
</style></head><body><div class="grid"></div><div class="glow"></div><div class="bar"></div>
<div class="in"><div class="top"><img src="data:image/svg+xml;base64,${fs.readFileSync(path.join(ROOT, 'assets/logo.svg')).toString('base64')}"><span class="eyebrow">${esc(t.name)} · Note ${num}</span></div>
<h1>${esc(title)}</h1>
<div class="foot"><span><b>Blue Team Notes</b> · by Bn Yasser</span><span class="chip">ammaryasser28.github.io</span></div></div></body></html>`;

(async () => {
  const keep = new Set();
  const urls = [];
  const jobs = [];
  for (const t of manifest.tracks) {
    const all = t.sections.flatMap((s) => s.notes.map((n) => ({ ...n, section: s.name })));
    const base = path.join(NOTES, t.repo.toLowerCase());
    all.forEach((n, i) => {
      if (!n.slug) return;
      let md;
      try { md = fs.readFileSync(path.join(base, n.path), 'utf8'); } catch (e) { console.log(`missing ${t.slug}/${n.path}`); return; }
      const enFile = path.join(base, '.site', 'en', `${h36(`${t.slug}|${n.path}`)}.md`);
      const en = fs.existsSync(enFile) ? body(t, n, fs.readFileSync(enFile, 'utf8')) : '';
      const p = page(t, n, i, all, body(t, n, md), en);
      const dir = path.join(ROOT, 'notes', t.slug, n.slug);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'index.html'), p.html);
      keep.add(`${t.slug}/${n.slug}`);
      urls.push({ loc: `${SITE}/${notePath(t, n)}`, lastmod: n.updated });
      const sig = crypto.createHash('sha1').update(JSON.stringify([OG_VERSION, t.name, p.title, i + 1])).digest('hex').slice(0, 12);
      const file = path.join(ROOT, 'og', t.slug, `${n.slug}.jpg`);
      if (OG && (ogDone[`${t.slug}/${n.slug}`] !== sig || !fs.existsSync(file))) jobs.push({ t, title: p.title, num: i + 1, file, k: `${t.slug}/${n.slug}`, sig });
    });
  }
  // pages and images of notes that were deleted or renamed
  for (const d of ['notes', 'og']) {
    const top = path.join(ROOT, d);
    if (!fs.existsSync(top)) continue;
    for (const c of fs.readdirSync(top)) {
      const cd = path.join(top, c);
      if (!fs.statSync(cd).isDirectory()) continue;
      for (const x of fs.readdirSync(cd)) {
        const k = `${c}/${x.replace(/\.jpg$/, '')}`;
        if (!keep.has(k)) { fs.rmSync(path.join(cd, x), { recursive: true, force: true }); delete ogDone[k]; }
      }
    }
  }
  if (jobs.length) {
    const { chromium } = require('playwright');
    const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
    const pg = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    for (const j of jobs) {
      await pg.setContent(ogCard(j.t, j.title, j.num), { waitUntil: 'networkidle' });
      await pg.evaluate(() => document.fonts.ready);
      fs.mkdirSync(path.dirname(j.file), { recursive: true });
      await pg.screenshot({ path: j.file, type: 'jpeg', quality: 86 });
      ogDone[j.k] = j.sig;
    }
    await browser.close();
  }
  if (OG) fs.writeFileSync(OG_INDEX, JSON.stringify(ogDone, Object.keys(ogDone).sort(), 0));

  // sitemap: the main pages, every course and every note
  const today = new Date().toISOString().slice(0, 10);
  const newest = urls.map((u) => u.lastmod).filter(Boolean).sort().pop() || today;
  const main = ['', '?courses', '?new', '?interview', 'whoami/', 'whoami/ar/'].map((q) => ({ loc: `${SITE}/${q}`, lastmod: newest }))
    .concat(manifest.tracks.map((t) => ({ loc: `${SITE}/?t=${t.slug}`, lastmod: newest })));
  fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${main.concat(urls).map((u) => `  <url><loc>${xml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);
  fs.writeFileSync(path.join(ROOT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  // 404.html: the full site, which shows "not found" for an unknown address, or a note added since the last build
  fs.writeFileSync(path.join(ROOT, '404.html'), shell
    .replace(/<link rel="canonical"[^>]*>\n/, '')
    .replace('<meta name="viewport"', '<meta name="robots" content="noindex">\n<meta name="viewport"'));
  console.log(`pages ${keep.size}, preview images drawn ${jobs.length}, sitemap ${main.length + urls.length} addresses`);
})();
