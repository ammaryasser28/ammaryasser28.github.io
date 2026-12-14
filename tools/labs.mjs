// Builds the Labs section from data/labs.json and labs/<slug>/lab.md:
//   labs/<slug>/index.html  the lab's own page: the full lab, its title, description, link preview and canonical address
//   labs/<slug>/og.jpg      its link preview image (drawn only when its title or category changes)
//   labs/index.html         the Labs page, for search engines and visitors without JavaScript
//   labs/index.json         what the site's script reads: every lab's details plus its parts, tasks and figures counts
// Visitors with JavaScript get the full site on the same address; assets/app.js shows the same lab markup.
// Run from the repository root after tools/pages.mjs (it adds the labs to sitemap.xml):  node tools/labs.mjs
// OG_IMAGES=0 skips the preview images (no browser needed).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const { marked } = require('marked');
const ROOT = process.cwd();
const SITE = 'https://bnyasser.com';
const OG = process.env.OG_IMAGES !== '0';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const fmtDate = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const slugify = (s) => String(s).toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// the same line icons as assets/app.js
const I = {
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  net: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>',
  term: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="m7 10 3 2.5L7 15M12.5 15H17"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.500 6h.2M4.500 12h.2M4.500 18h.2"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  alert: '<path d="M12 4 21 19H3z"/><path d="M12 10v4M12 16.600v.2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.2"/>',
  bulb: '<path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1 1 15.5 14.5c-.6.5-1 1.200-1 2H9.500c0-.8-.4-1.500-1-2z"/>',
  shield: '<path d="M12 3 19 6v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
  zoom: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5M11 8.5v5M8.5 11h5"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  bug: '<rect x="8" y="7" width="8" height="12" rx="4"/><path d="M12 7V4M4 13h4M16 13h4M5 8l3 2M19 8l-3 2M5 19l3-2M19 19l-3-2"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
  tools: '<path d="M14.5 6.5a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z"/><path d="m4 4 4.5 4.5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-5"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
  server: '<rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="13" width="16" height="7" rx="1.5"/><path d="M8 7.5h.2M8 16.5h.2"/>',
  route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>',
  flask: '<path d="M9 3h6M10 3v6.2L4.8 18.4A1.7 1.7 0 0 0 6.300 21h11.4a1.7 1.7 0 0 0 1.5-2.600L14 9.200V3"/><path d="M7.3 15h9.4"/>',
};
const ic = (name, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[name] || I.notes}</svg>`;
const KINDS = {
  setup: { label: 'Setup', icon: 'tools' }, build: { label: 'Build', icon: 'layers' }, attack: { label: 'Attack', icon: 'bug' },
  detect: { label: 'Detect', icon: 'search' }, mitigate: { label: 'Mitigate', icon: 'shield' }, verify: { label: 'Verify', icon: 'check' },
};
const STEPS = { 'what to do': ['do', 'What to do', 'list'], run: ['run', 'Run', 'term'], verify: ['verify', 'Verify', 'eye'] };
const CALLOUTS = { note: ['Note', 'info'], tip: ['Tip', 'bulb'], warning: ['Warning', 'alert'], safety: ['Safety', 'shield'], ip: ['Your IP addresses will be different', 'net'] };
// <WAZUH_SERVER_IP>, <VICTIM_IP> and <KALI_IP> in the text and commands: the reader's own IPs replace them on the page
const IPS = { WAZUH_SERVER_IP: 'wazuh', VICTIM_IP: 'victim', KALI_IP: 'kali' };

// an image's width and height, read from its header (WebP, PNG or JPEG), so the page doesn't jump while it loads
function size(file) {
  const b = fs.readFileSync(file);
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const k = b.toString('ascii', 12, 16);
    if (k === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
    if (k === 'VP8L') { const n = b.readUInt32LE(21); return [(n & 0x3fff) + 1, ((n >> 14) & 0x3fff) + 1]; }
    if (k === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  }
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i < b.length;) {
      const m = b[i + 1], len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
      i += 2 + len;
    }
  }
  throw new Error(`can't read the size of ${file}`);
}

const h36 = (str) => { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; return h.toString(36); };

// a small network drawing from a ```topology block: machines in a row on one network, arrows between them
//   network: VMware NAT network
//   Kali | Kali Linux | attacker          name | what runs on it | attacker, victim or siem
//   Kali -> Victim : HTTP requests
function topology(src) {
  const nodes = [], edges = [];
  let net = '';
  src.trim().split('\n').map((l) => l.trim()).filter(Boolean).forEach((l) => {
    const m = /^network:\s*(.+)$/i.exec(l);
    if (m) { net = m[1]; return; }
    const e = /^(.+?)\s*->\s*(.+?)\s*:\s*(.+)$/.exec(l);
    if (e) { edges.push({ from: e[1], to: e[2], label: e[3] }); return; }
    const [name, sub = '', role = 'victim'] = l.split('|').map((x) => x.trim());
    nodes.push({ name, sub, role });
  });
  const W = 920, nw = 190, nh = 112, gap = (W - 60 - nodes.length * nw) / Math.max(1, nodes.length - 1), top = 74;
  const x = (i) => 30 + i * (nw + gap);
  const idx = (n) => nodes.findIndex((o) => o.name === n);
  const icon = { attacker: I.bug, victim: I.server, siem: I.shield };
  const parts = [];
  parts.push(`<rect class="tp-net" x="8" y="34" width="${W - 16}" height="${nh + 84}" rx="18"/>`);
  if (net) parts.push(`<text class="tp-net-label" x="28" y="60">${esc(net)}</text>`);
  edges.forEach((e) => {
    const a = idx(e.from), b = idx(e.to);
    if (a < 0 || b < 0) return;
    const fwd = b > a, x1 = fwd ? x(a) + nw : x(a), x2 = fwd ? x(b) : x(b) + nw, y = top + nh / 2 + 6;
    const mid = (x1 + x2) / 2;
    parts.push(`<path class="tp-edge" d="M${x1 + (fwd ? 6 : -6)} ${y}H${x2 + (fwd ? -10 : 10)}"/>`);
    parts.push(`<path class="tp-head" d="M${x2 + (fwd ? -12 : 12)} ${y - 6}l${fwd ? 9 : -9} 6-${fwd ? 9 : -9} 6z"/>`);
    parts.push(`<text class="tp-edge-label" x="${mid}" y="${y - 12}" text-anchor="middle">${esc(e.label)}</text>`);
  });
  nodes.forEach((n, i) => {
    parts.push(`<g class="tp-node tp-${esc(n.role)}" transform="translate(${x(i)} ${top})">
      <rect width="${nw}" height="${nh}" rx="14"/>
      <g transform="translate(${nw / 2 - 14} 16) scale(1.17)"><svg width="24" height="24" viewBox="0 0 24 24" class="tp-ico">${icon[n.role] || I.server}</svg></g>
      <text class="tp-name" x="${nw / 2}" y="${66}" text-anchor="middle">${esc(n.name)}</text>
      <text class="tp-sub" x="${nw / 2}" y="${88}" text-anchor="middle">${esc(n.sub)}</text></g>`);
  });
  const label = `Lab network: ${nodes.map((n) => `${n.name} (${n.sub})`).join(', ')}. ${edges.map((e) => `${e.from} to ${e.to}: ${e.label}`).join('. ')}.`;
  // the same network as a Mermaid flowchart: on the page it is drawn and made interactive like the notes'
  // diagrams (zoom, full screen, hover to trace links); the drawing above is what shows until then, or without JavaScript
  const id = (n) => `n${idx(n)}`;
  const mm = ['flowchart LR', `  subgraph net["${net.replace(/"/g, "'")}"]`, '    direction LR',
    ...nodes.map((n, i) => `    n${i}["<b>${n.name.replace(/"/g, "'")}</b><br/>${n.sub.replace(/"/g, "'").replace(/ /g, '#nbsp;')}"]:::${n.role}`),
    ...edges.filter((e) => idx(e.from) >= 0 && idx(e.to) >= 0).map((e) => `    ${id(e.from)} -- "${e.label.replace(/"/g, "'")}" --> ${id(e.to)}`),
    '  end',
    '  classDef attacker stroke:#e5484d,stroke-width:2px',
    '  classDef siem stroke:#3e63dd,stroke-width:2px'].join('\n');
  return `<figure class="diagram lab-dg" dir="ltr" data-h="${h36(mm)}" aria-label="${esc(label)}"><pre class="mermaid">${esc(mm)}</pre><div class="dg-fallback lab-topo"><svg viewBox="0 0 ${W} ${nh + 126}" role="img" aria-label="${esc(label)}">${parts.join('')}</svg></div></figure>`;
}

// Markdown to HTML, then the lab's own pieces: numbered figures, code blocks with a copy button, callouts
function md(src, ctx) {
  let html = marked.parse(src, { gfm: true, headerIds: false, mangle: false });
  html = html.replace(/<pre><code class="language-topology">([\s\S]*?)<\/code><\/pre>/g, (m, code) => topology(code.replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")));
  html = html.replace(/<pre><code(?: class="language-([\w+#-]+)")?>([\s\S]*?)<\/code><\/pre>/g, (m, lang, code) => `<div class="code" dir="ltr"><div class="code-head"><span>${esc(lang || 'code')}</span><button class="code-copy" type="button" data-copy>${ic('copy')}<span>Copy</span></button></div><pre tabindex="0"><code${lang ? ` class="language-${lang}"` : ''}>${code}</code></pre></div>`);
  // short inline code (a flag, a command, a path) never breaks across lines; long ones still wrap
  html = html.replace(/<code>([^<]{1,28})<\/code>/g, '<code class="nw">$1</code>');
  html = html.replace(/<p><img src="([^"]+)" alt="([^"]*)"(?: title="[^"]*")?><\/p>/g, (m, src, alt) => {
    const n = ++ctx.figs;
    const file = path.join(ROOT, 'labs', ctx.slug, src);
    const [w, h] = size(file);
    ctx.figures.push({ n, src: `labs/${ctx.slug}/${src}`, alt });
    return `<figure class="lab-fig" id="figure-${n}" style="--w:${w}px"><button class="fig-open" type="button" data-fig="${n}" aria-label="Enlarge figure ${n}"><img src="labs/${ctx.slug}/${src}" alt="${alt}" width="${w}" height="${h}" loading="lazy" decoding="async"><span class="fig-zoom">${ic('zoom')}</span></button><figcaption><b>Figure ${n}</b>${alt}</figcaption></figure>`;
  });
  html = html.replace(/<blockquote>\s*<p>\[!(\w+)\]\s*([\s\S]*?)<\/blockquote>/g, (m, kind, rest) => {
    const k = kind.toLowerCase(), [label, icon] = CALLOUTS[k] || CALLOUTS.note;
    return `<aside class="lab-callout ${k}"><p class="lab-callout-title">${ic(icon)}${label}</p><p>${rest}</aside>`;
  });
  html = html.replace(/<li><input disabled="" type="checkbox"> ?([\s\S]*?)<\/li>/g, (m, text) => `<li class="chk"><label><input type="checkbox" disabled><span>${text}</span></label></li>`);
  html = html.replace(/<table>/g, '<div class="table" tabindex="0"><table>').replace(/<\/table>/g, '</table></div>');
  html = html.replace(/<a href="(https?:[^"]+)"/g, '<a href="$1" target="_blank" rel="noopener"');
  html = html.replace(/&lt;(WAZUH_SERVER_IP|VICTIM_IP|KALI_IP)&gt;/g, (m, k) => `<span class="ipv" data-ip="${IPS[k]}">${m}</span>`);
  return html;
}

// lab.md as its intro sections, its parts (each with tasks, each task with steps) and its closing sections
function parse(slug, text) {
  const ctx = { slug, figs: 0, figures: [] };
  const lines = text.replace(/^\ufeff/, '').replace(/<!--[\s\S]*?-->\n*/g, '').split('\n');
  const intro = [], outro = [], parts = [];
  let sec = null, part = null, task = null, inCode = false;
  for (const l of lines) {
    if (/^```/.test(l)) inCode = !inCode;
    let m;
    if (!inCode && (m = /^# (Part \d+):\s*(.+?)\s*(?:\{(\w+)\})?\s*$/.exec(l))) {
      part = { num: m[1], title: m[2], kind: m[3] || 'build', tasks: [] }; parts.push(part); task = null; sec = null; continue;
    }
    if (!inCode && (m = /^### Task (\d+):\s*(.+?)\s*$/.exec(l)) && part) {
      task = { num: +m[1], title: m[2], lines: [] }; part.tasks.push(task); continue;
    }
    if (!inCode && (m = /^## (.+?)\s*$/.exec(l))) {
      sec = { title: m[1], lines: [] }; (parts.length ? outro : intro).push(sec); part = null; task = null; continue;
    }
    if (task) task.lines.push(l); else if (sec) sec.lines.push(l);
  }
  // a task's steps: the text under each **What to do**, **Run**, **Verify** and **Expected result** label
  const steps = (ls) => {
    const out = [];
    let cur = { k: 'text', lines: [] };
    for (const l of ls) {
      const m = /^\*\*(What to do|Run|Verify|Expected result)\*\*\s*$/i.exec(l.trim());
      if (m) { out.push(cur); cur = { k: m[1].toLowerCase(), lines: [] }; } else cur.lines.push(l);
    }
    out.push(cur);
    return out.filter((s) => s.lines.join('').trim());
  };
  const stepHtml = (s) => {
    const body = md(s.lines.join('\n'), ctx);
    if (s.k === 'expected result') {
      // the screenshot of the result sits under the box, not inside it
      const figs = [];
      const text = body.replace(/<figure class="lab-fig"[\s\S]*?<\/figure>/g, (f) => { figs.push(f); return ''; });
      return `<div class="lab-result"><p class="lab-result-title">${ic('check')}Expected result</p>${text}</div>${figs.join('')}`;
    }
    const st = STEPS[s.k];
    if (!st) return body;
    return `<div class="lab-step" data-k="${st[0]}"><p class="lab-step-title">${ic(st[2])}${st[1]}</p>${body}</div>`;
  };
  const sections = (list) => list.map((s) => ({ ...s, id: slugify(s.title), html: md(s.lines.join('\n'), ctx) }));
  const introS = sections(intro);
  const partsH = parts.map((p, pi) => ({
    ...p, id: `part-${pi + 1}`,
    tasks: p.tasks.map((t) => ({ ...t, id: `task-${t.num}`, html: steps(t.lines).map(stepHtml).join('\n') })),
  }));
  const outroS = sections(outro);
  return { intro: introS, parts: partsH, outro: outroS, figures: ctx.figures };
}

// the whole lab, as it shows on its page: header, outline, intro, parts and tasks, closing sections
function article(lab, cat, L, all) {
  const tasks = L.parts.flatMap((p) => p.tasks);
  const introBlock = (s) => {
    const t = s.title.toLowerCase();
    if (t === 'scenario') return `<section class="lab-scenario" id="${s.id}" aria-labelledby="${s.id}-h"><p class="lab-kicker" id="${s.id}-h">${ic('target')}Scenario</p>${s.html}</section>`;
    return `<section class="lab-sec" id="${s.id}"><h2>${esc(s.title)}</h2>${s.html}</section>`;
  };
  const outroBlock = (s) => {
    const t = s.title.toLowerCase();
    if (t === 'safety') return `<section class="lab-safety" id="${s.id}" aria-labelledby="${s.id}-h"><p class="lab-kicker" id="${s.id}-h">${ic('shield')}Safety</p>${s.html}</section>`;
    if (t === 'checklist') return `<section class="lab-sec lab-check" id="${s.id}"><h2>${ic('list')}Checklist</h2><p class="lab-check-lead">Tick each one off before you call the lab done.</p>${s.html}</section>`;
    return `<section class="lab-sec" id="${s.id}"><h2>${esc(s.title)}</h2>${s.html}</section>`;
  };
  const partBlock = (p) => {
    const k = KINDS[p.kind] || KINDS.build;
    return `
      <section class="lab-part" id="${p.id}" data-kind="${p.kind}" aria-labelledby="${p.id}-h">
        <header class="lab-part-head"><span class="lab-part-ico">${ic(k.icon)}</span><div><p class="lab-part-num">${esc(p.num)} <span class="lab-part-kind">${k.label}</span></p><h2 id="${p.id}-h">${esc(p.title)}</h2></div></header>
        ${p.tasks.map((t) => `
        <section class="lab-task" id="${t.id}" aria-labelledby="${t.id}-h">
          <header class="lab-task-head"><span class="lab-task-num" aria-hidden="true">${String(t.num).padStart(2, '0')}</span><h3 id="${t.id}-h"><span class="sr-only">Task ${t.num}: </span>${esc(t.title)}</h3></header>
          <div class="lab-task-body">${t.html}</div>
        </section>`).join('')}
      </section>`;
  };
  const toc = `
      <nav class="lab-toc" aria-label="Lab outline">
        <p class="lab-toc-title">Lab outline</p>
        <div class="lab-progress" hidden><div class="lab-progress-bar"><i></i></div><p><b data-done>0</b> of ${tasks.length} tasks done</p></div>
        <ol class="lab-toc-list">
          <li class="lab-toc-intro"><a href="#${L.intro[0] ? L.intro[0].id : 'top'}">Overview</a></li>
          ${L.parts.map((p) => `<li class="lab-toc-part"><a href="#${p.id}"><span>${esc(p.num)}</span>${esc(p.title)}</a>
            <ol>${p.tasks.map((t) => `<li><a href="#${t.id}" data-task="${t.id}"><span class="lab-toc-dot" aria-hidden="true"></span>${esc(t.title)}</a></li>`).join('')}</ol></li>`).join('')}
          ${L.outro.filter((s) => s.title.toLowerCase() !== 'safety').map((s) => `<li class="lab-toc-intro"><a href="#${s.id}">${esc(s.title)}</a></li>`).join('')}
        </ol>
      </nav>`;
  const facts = [
    ['gauge', 'Difficulty', esc(lab.difficulty)],
    ['route', 'On the path', `<a href="labs/#${esc(cat.id)}">Stage ${cat.stage} · ${esc(cat.name)}</a>`],
    ['shield', 'SIEM', esc(lab.siem)],
    ['flask', 'Lab type', esc(lab.type)],
    ['layers', 'Phases', [...new Set(L.parts.map((p) => (KINDS[p.kind] || KINDS.build).label))].join(', ')],
    ...(lab.mitre && lab.mitre.length ? [['target', 'MITRE ATT&amp;CK', lab.mitre.map((m) => `<a href="https://attack.mitre.org/techniques/${esc(m.id.replace('.', '/'))}/" target="_blank" rel="noopener">${esc(m.id)}</a> ${esc(m.name)}`).join(', ')]] : []),
  ];
  const related = (lab.related || []).length ? `
      <section class="lab-sec lab-related" id="theory">
        <h2>${ic('notes')}The theory behind this lab</h2>
        <ul class="lab-related-list">${lab.related.map((r) => `<li><a href="notes/${esc(r.t)}/${esc(r.slug)}/">${ic('notes')}<span>${esc(r.title)}</span></a></li>`).join('')}</ul>
      </section>` : '';
  const more = all.filter((x) => x.slug !== lab.slug && x.category === lab.category);
  const moreBlock = more.length ? `
      <section class="lab-sec lab-more" id="more-labs"><h2>More labs in ${esc(cat.name)}</h2>
        <ul class="lab-related-list">${more.map((x) => `<li><a href="labs/${esc(x.slug)}/">${ic('flask')}<span>${esc(x.title)}</span></a></li>`).join('')}</ul></section>` : '';
  return `
    <article class="lab" data-lab="${esc(lab.slug)}" lang="en" dir="ltr">
      <nav class="trail" aria-label="You are here" dir="ltr"><ol>
        <li><a class="tr-home" href="./" aria-label="Dashboard" title="Dashboard"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/></svg></a></li>
        <li><a class="tr-chip" href="labs/"><span>Labs</span></a></li>
        <li><a class="tr-chip" href="labs/#${esc(cat.id)}"><span>Stage ${cat.stage} · ${esc(cat.name)}</span></a></li>
        <li class="tr-here" aria-current="page"><span>${esc(lab.title)}</span></li>
      </ol></nav>
      <header class="lab-hero" id="top">
        <h1>${esc(lab.title)}</h1>
        <p class="lab-sum">${esc(lab.summary)}</p>
        <dl class="lab-facts">${facts.map(([i, k, v]) => `<div>${ic(i)}<dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
        <div class="lab-tools"><span>Tools</span><ul class="chips sm">${lab.tools.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
        <p class="lab-by">By <a href="whoami/">Bn Yasser</a>${lab.added ? ` · <time datetime="${esc(lab.added)}">${fmtDate(lab.added)}</time>` : ''}</p>
      </header>
      <div class="lab-layout">
        ${toc}
        <div class="lab-body prose">
          ${L.intro.map(introBlock).join('\n')}
          ${L.parts.map(partBlock).join('\n')}
          ${L.outro.filter((s) => s.title.toLowerCase() !== 'safety').map(outroBlock).join('\n')}
          ${L.outro.filter((s) => s.title.toLowerCase() === 'safety').map(outroBlock).join('\n')}
          ${related}${moreBlock}
        </div>
      </div>
    </article>`;
}

// ---------- the pages ----------
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/labs.json'), 'utf8'));
const shell = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
// the path: 7 stages in order; stage 3 holds three tracks that run side by side. Every stage without tracks,
// and every track, is a section a lab belongs to (its "stage" in data/labs.json).
const sections = data.stages.flatMap((st) => (st.tracks
  ? st.tracks.map((t) => ({ ...t, stage: st.n, stageName: st.name, level: st.level, track: true }))
  : [{ id: st.id, name: st.name, icon: st.icon, blurb: st.blurb, stage: st.n, stageName: st.name, level: st.level }]));
const catBy = new Map(sections.map((c) => [c.id, c]));
const SIEMS = ['Wazuh', 'Splunk', 'Wazuh + Splunk', 'No SIEM'], TYPES = ['Investigate', 'Build'];
data.path.forEach((x) => {
  if (!catBy.has(x.stage)) throw new Error(`path: ${x.title}: unknown stage ${x.stage}`);
  if (!SIEMS.includes(x.siem) || !TYPES.includes(x.type)) throw new Error(`path: ${x.title}: bad siem or type`);
});
data.labs.forEach((l) => {
  const p = data.path.find((x) => x.title === l.title);
  if (!p) throw new Error(`${l.slug}: not on the path (data/labs.json "path" needs an entry with its exact title)`);
  if (p.stage !== l.stage || p.siem !== l.siem || p.type !== l.type) throw new Error(`${l.slug}: stage, siem or type differ from its path entry`);
  l.category = l.stage;
});
const withHead = (head, body) => shell
  .replace(/<title>[\s\S]*?<\/title>\n/, '')
  .replace(/<meta name="description"[^>]*>\n/, '')
  .replace(/<link rel="canonical"[^>]*>\n/, '')
  .replace(/<meta property="og:[^>]*>\n/g, '')
  .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\n/g, '')
  .replace('<meta name="twitter:card"', `${head}\n<meta name="twitter:card"`)
  .replace(/<main id="main" tabindex="-1">[\s\S]*?<\/main>/, `<main id="main" tabindex="-1">${body}\n  </main>`);
const headOf = ({ title, desc, url, img, alt, type = 'article', ld }) => [
  `<title>${esc(title)}</title>`,
  `<meta name="description" content="${esc(desc)}">`,
  `<link rel="canonical" href="${url}">`,
  `<meta property="og:type" content="${type}">`,
  `<meta property="og:url" content="${url}">`,
  `<meta property="og:title" content="${esc(title)}">`,
  `<meta property="og:description" content="${esc(desc)}">`,
  `<meta property="og:image" content="${img}">`,
  `<meta property="og:image:width" content="1200">`,
  `<meta property="og:image:height" content="${/og\.png$/.test(img) ? 627 : 630}">`,
  `<meta property="og:image:alt" content="${esc(alt)}">`,
  `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`,
].join('\n');

const OG_INDEX = path.join(ROOT, 'labs/og.json');
const ogDone = fs.existsSync(OG_INDEX) ? JSON.parse(fs.readFileSync(OG_INDEX, 'utf8')) : {};
const OG_VERSION = 1;
const ogCard = (cat, title) => `<!doctype html><html><head><meta charset="utf-8">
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
<div class="in"><div class="top"><img src="data:image/svg+xml;base64,${fs.readFileSync(path.join(ROOT, 'assets/logo.svg')).toString('base64')}"><span class="eyebrow">Hands-on lab · ${esc(cat.name)}</span></div>
<h1>${esc(title)}</h1>
<div class="foot"><span><b>Blue Team Notes</b> · by Bn Yasser</span><span class="chip">bnyasser.com/labs</span></div></div></body></html>`;

(async () => {
  const index = [];
  const jobs = [];
  for (const lab of data.labs) {
    const cat = catBy.get(lab.category);
    if (!cat) throw new Error(`${lab.slug}: unknown stage ${lab.category}`);
    const L = parse(lab.slug, fs.readFileSync(path.join(ROOT, 'labs', lab.slug, 'lab.md'), 'utf8'));
    const tasks = L.parts.flatMap((p) => p.tasks);
    const url = `${SITE}/labs/${lab.slug}/`;
    const ogFile = path.join(ROOT, 'labs', lab.slug, 'og.jpg');
    const img = OG || fs.existsSync(ogFile) ? `${url}og.jpg` : `${SITE}/assets/og.png`;
    const desc = lab.summary;
    const ld = [{
      '@context': 'https://schema.org', '@type': 'TechArticle', headline: lab.title, description: desc, url, image: img, inLanguage: 'en',
      proficiencyLevel: lab.difficulty, author: { '@type': 'Person', name: 'Bn Yasser', alternateName: 'Amr Yasser', url: `${SITE}/whoami/` },
      ...(lab.added ? { datePublished: lab.added } : {}), ...(lab.updated ? { dateModified: lab.updated } : {}),
    }, {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Blue Team Notes', item: `${SITE}/` },
        { '@type': 'ListItem', position: 2, name: 'Labs', item: `${SITE}/labs/` },
        { '@type': 'ListItem', position: 3, name: lab.title, item: url },
      ],
    }];
    const html = withHead(headOf({ title: `${lab.title} | Labs | Bn Yasser`, desc, url, img, alt: `${lab.title}, a hands-on lab on Blue Team Notes`, ld }), `\n    <div class="page lab-page">${article(lab, cat, L, data.labs)}\n    </div>`);
    fs.writeFileSync(path.join(ROOT, 'labs', lab.slug, 'index.html'), html);
    index.push({ ...lab, parts: L.parts.length, tasks: tasks.length, steps: tasks.map((t) => t.title), figures: L.figures.length, cover: fs.existsSync(path.join(ROOT, 'labs', lab.slug, 'img/cover.webp')) ? `labs/${lab.slug}/img/cover.webp` : '' });
    const sig = crypto.createHash('sha1').update(JSON.stringify([OG_VERSION, cat.name, lab.title])).digest('hex').slice(0, 12);
    if (OG && (ogDone[lab.slug] !== sig || !fs.existsSync(ogFile))) jobs.push({ cat, title: lab.title, file: ogFile, k: lab.slug, sig });
  }
  const cats = sections.filter((c) => index.some((l) => l.category === c.id));
  // what the site reads: the stages, every section (a stage or a track), the published labs, and the whole path
  // (each entry with its lab's slug once that lab is published)
  const bySlug = new Map(index.map((l) => [l.title, l.slug]));
  const pathOut = data.path.map((x) => ({ ...x, ...(bySlug.has(x.title) ? { slug: bySlug.get(x.title) } : {}) }));
  fs.writeFileSync(path.join(ROOT, 'labs/index.json'), `${JSON.stringify({ stages: data.stages, categories: sections, labs: index, path: pathOut }, null, 1)}\n`);

  // the Labs page: the path, stage by stage, with every lab on it (published ones linked)
  const listDesc = 'The SOC analyst labs path: seven stages of hands-on labs, from reading your first log line to a full intrusion investigation, in Wazuh and Splunk.';
  const row = (x) => (x.slug ? `<li><a href="labs/${esc(x.slug)}/">${esc(x.title)}</a>: ${esc(index.find((l) => l.slug === x.slug).summary)}</li>` : `<li>${esc(x.title)} (coming soon)</li>`);
  const list = `
    <div class="page labs-page static-labs">
      <header class="cp-head"><div class="cp-text"><h1>Labs</h1><p>${esc(listDesc)}</p></div></header>
      ${data.stages.map((st) => `
      <section class="labs-cat" id="${esc(st.id)}"><h2>Stage ${st.n}: ${esc(st.name)}</h2><p>${esc(st.blurb)}</p>
        ${st.tracks ? st.tracks.map((t) => `<h3 id="${esc(t.id)}">${esc(t.name)}</h3><p>${esc(t.blurb)}</p><ul>${pathOut.filter((x) => x.stage === t.id).map(row).join('')}</ul>`).join('')
    : `<ul>${pathOut.filter((x) => x.stage === st.id).map(row).join('')}</ul>`}
      </section>`).join('')}
    </div>`;
  fs.writeFileSync(path.join(ROOT, 'labs/index.html'), withHead(headOf({
    title: 'Labs | Bn Yasser', desc: listDesc, url: `${SITE}/labs/`, img: `${SITE}/assets/og.png`, alt: 'Hands-on SOC labs on Blue Team Notes', type: 'website',
    ld: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Labs', url: `${SITE}/labs/`, description: listDesc,
      hasPart: index.map((l) => ({ '@type': 'TechArticle', headline: l.title, url: `${SITE}/labs/${l.slug}/` })) }],
  }), list));

  if (jobs.length) {
    const { chromium } = require('playwright');
    const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
    const pg = await browser.newPage({ viewport: { width: 1200, height: 630 } });
    for (const j of jobs) {
      await pg.setContent(ogCard(j.cat, j.title), { waitUntil: 'networkidle' });
      await pg.evaluate(() => document.fonts.ready);
      await pg.screenshot({ path: j.file, type: 'jpeg', quality: 86 });
      ogDone[j.k] = j.sig;
    }
    await browser.close();
  }
  if (OG) fs.writeFileSync(OG_INDEX, `${JSON.stringify(ogDone)}\n`);

  // the labs join the sitemap that tools/pages.mjs wrote
  const sm = path.join(ROOT, 'sitemap.xml');
  if (fs.existsSync(sm)) {
    const newest = index.map((l) => l.updated || l.added).filter(Boolean).sort().pop();
    const urls = [{ loc: `${SITE}/labs/`, lastmod: newest }, ...index.map((l) => ({ loc: `${SITE}/labs/${l.slug}/`, lastmod: l.updated || l.added }))];
    let s = fs.readFileSync(sm, 'utf8').replace(/ {2}<url><loc>https:\/\/bnyasser\.com\/labs\/[^\n]*\n/g, '');
    s = s.replace('</urlset>', `${urls.map((u) => `  <url><loc>${xml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>`);
    fs.writeFileSync(sm, s);
  }
  console.log(`labs ${index.length} published, ${data.path.length} on the path, preview images drawn ${jobs.length}`);
})();
