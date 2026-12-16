(() => {
  'use strict';

  const main = document.getElementById('main');
  const navEl = document.getElementById('nav');
  const RAW = 'https://raw.githubusercontent.com';
  const PHOTO = 'https://github.com/ammaryasser28.png?size=240';
  let DATA = null;
  let INDEX = [];
  let WRITEUPS = []; // data/writeups.json: investigation and lab write-ups, shown once there is at least one
  let LABS = { stages: [], categories: [], labs: [], path: [] }; // labs/index.json, built by tools/labs.mjs from data/labs.json
  let DIAGRAMS = 658; // replaced by the sum of each course repo's .site/meta.json, or the site's diagrams/meta.json
  const noteCache = new Map();
  const V = window.Visuals;

  /* ---------- helpers ---------- */
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = (path) => path.split('/').map(encodeURIComponent).join('/');
  // "2026-12-04" as "4 Dec 2026"
  const fmtDate = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
  const trackBy = (slug) => DATA.tracks.find((t) => t.slug === slug);
  // "You are here": a home button, then a pill for each level above this page, then the page itself.
  // Always left to right, also on an Arabic note. `extra` is anything to put at the far end.
  const trail = (parts, here = '', extra = '', cls = '') => `
      <nav class="trail ${cls}" aria-label="You are here" dir="ltr">
        <ol>
          <li><a class="tr-home" href="./" aria-label="Dashboard" title="Dashboard">${ic('home')}</a></li>
          ${parts.map((x) => `<li><a class="tr-chip${x.c ? ' tr-course' : ''}" href="${x.href}"${x.c ? ` data-c="${x.c}"` : ''}>${x.num ? `<span class="tr-num">${x.num}</span>` : ''}<span>${x.html || esc(x.label)}</span></a></li>`).join('')}
          ${here ? `<li class="tr-here" aria-current="page"><span>${here}</span></li>` : ''}
        </ol>${extra}
      </nav>`;
  const courseCrumb = (t) => ({ href: `?t=${t.slug}`, label: t.name, c: t.slug, num: DATA.tracks.indexOf(t) + 1 });
  // every note has its own page, /notes/<course>/<slug>/ (tools/pages.mjs writes a ready-made copy for
  // search engines and link previews); a note the index has no slug for yet keeps the ?t=&n= address
  const SLUG = new Map(), BYSLUG = new Map();
  const NOTE_PATH = /^\/notes\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/;
  // the profile has its own address too, so its link preview is the author's, not the site's: whoami/
  const WHO_PATH = /^\/whoami\/?$/;
  // the Labs page and each lab's own page: labs/ and labs/<slug>/ (tools/labs.mjs writes both)
  const LAB_PATH = /^\/labs(?:\/([a-z0-9-]+))?\/?$/;
  const noteHref = (t, path) => { const s = SLUG.get(`${t.slug}|${path}`); return s ? `notes/${t.slug}/${s}/` : `?t=${t.slug}&n=${encodeURIComponent(path)}`; };
  // the page's parameters, read from ?t=&n= or from a note's own address
  function qp() {
    const p = new URLSearchParams(location.search);
    const w = WHO_PATH.exec(location.pathname);
    if (w) p.set('whoami', '');
    const lb = LAB_PATH.exec(location.pathname);
    if (lb && !p.has('labs')) p.set('labs', lb[1] || '');
    const m = NOTE_PATH.exec(location.pathname);
    if (m && !p.get('n')) {
      const path = BYSLUG.get(`${m[1]}|${m[2]}`);
      if (path) { p.set('t', m[1]); p.set('n', path); } else if (DATA) p.set('t', '-missing');
    }
    return p;
  }
  // an "Overview" note is named after its folder ("Transport Layer"), wherever the note is named on its own
  const nameOf = (n) => (n && /^overview$/i.test(String(n.title).trim()) && n.sub && n.sub.length ? n.sub[n.sub.length - 1] : n.title);
  const flatNotes = (t) => t.sections.flatMap((s) => s.notes.map((n) => ({ ...n, section: s.name })));
  // the exact commit GitHub reported on this visit, so an edit shows at once (the branch name is cached for minutes)
  const refOf = (t) => t.ref || DATA.branch;
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- reading progress, kept in this browser ---------- */
  const store = {
    get(k, d) { try { const v = localStorage.getItem('btn:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('btn:' + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  const readSet = new Set(store.get('read', []));

  /* ---------- language: the original notes (Arabic with English terms) or English only ---------- */
  // The English version of each note lives in its course repo as .site/en/<note key>.md.
  // ?lang=en or ?lang=mix in a link picks the language for that visitor, like the button does.
  let LANG = store.get('lang', 'mix') === 'en' ? 'en' : 'mix';
  (() => { const q = new URLSearchParams(location.search).get('lang'); if (q === 'en' || q === 'mix') { LANG = q; store.set('lang', q); } })();
  const setLangUI = () => {
    document.documentElement.setAttribute('data-lang', LANG);
    document.querySelectorAll('.lang button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === LANG)));
  };
  setLangUI();
  // the switch sits only where the language changes something: on each note and on the interview page
  // compact: the small version in the sticky bar above a note (an icon instead of the written label)
  const langSwitch = (label = 'Notes language', compact = false) => `<div class="lang-pick${compact ? ' compact' : ''}"${compact ? ` title="${label}"` : ''}><span class="lang-lbl" aria-hidden="true">${ic('globe')}${compact ? '' : label}</span><div class="lang" role="group" aria-label="${label}">
      <button type="button" data-lang="mix" aria-pressed="${LANG === 'mix'}" title="The original notes: Arabic explanations with English terms"><span lang="ar" class="l-ar">عربي</span><span class="l-plus">+</span><span class="l-en">EN</span></button>
      <button type="button" data-lang="en" aria-pressed="${LANG === 'en'}" title="Every note in English only">EN</button>
    </div></div>`;
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('.lang button[data-lang]');
    if (!b || b.dataset.lang === LANG) return;
    LANG = b.dataset.lang; store.set('lang', LANG); setLangUI();
    if (!DATA) return;
    // on a note, the reader stays at the section they were reading, now in the other language
    if (qp().get('n')) {
      const h = [...document.querySelectorAll('#prose [data-j]')].filter((x) => x.getBoundingClientRect().top < 160).pop();
      history.replaceState(history.state, '', `${location.pathname}${location.search}${h ? `#~s${h.dataset.j}` : ''}`);
      if (!h) scrollTo(0, 0);
      return route(true);
    }
    const y = scrollY; route(true); setTimeout(() => scrollTo(0, y), 0);
  });
  const key = (t, path) => `${t.slug}|${path}`;

  /* ---------- stars: notes, sections and diagrams a reader wants to come back to ---------- */
  // Saved in this browser, newest first. A section is remembered by its position in the note (j) and a
  // diagram by its number (d), never by its text, so a star made in one language shows in the other too.
  let STARS = store.get('stars', []);
  if (!Array.isArray(STARS)) STARS = [];
  const starKey = (e) => `${e.t}|${e.n}${e.kind === 'sec' ? `#${e.j}` : e.kind === 'dg' ? `@${e.d}` : ''}`;
  const isStar = (k) => STARS.some((e) => e.k === k);
  const noteStarred = (t, path) => isStar(`${t.slug}|${path}`);
  const STAR_SVG = '<svg class="star-i" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.6 2.6 5.4 5.9.7-4.4 4 1.2 5.9L12 16.7l-5.3 2.9 1.2-5.9-4.4-4 5.9-.7z"/></svg>';
  const STAR_WORD = { note: 'note', sec: 'section', dg: 'diagram' };
  const starBtn = (e, cls = '', text = false) => {
    const k = starKey(e), on = isStar(k);
    return `<button type="button" class="star ${cls}" data-star="${esc(k)}" data-star-e="${esc(JSON.stringify(e))}" aria-pressed="${on}" aria-label="Star this ${STAR_WORD[e.kind]}" title="${on ? 'Remove the star' : `Star this ${STAR_WORD[e.kind]} to find it again under Starred`}">${STAR_SVG}${text ? '<span class="s-off">Star</span><span class="s-on">Starred</span>' : ''}</button>`;
  };
  const starMark = (t, path) => (noteStarred(t, path) ? `<span class="star-mark" title="Starred">${STAR_SVG}</span>` : '');
  const starHref = (e) => { const t = trackBy(e.t); return `${noteHref(t, e.n)}${e.kind === 'sec' ? `#~s${e.j}` : e.kind === 'dg' ? `#diagram-${e.d}` : ''}`; };
  // the title of a starred section in the language being read, when the headings index has it
  const starTitle = (e) => {
    if (e.kind === 'note') return e.title;
    const cur = LANG === 'en' ? 'en' : 'mix', title = cleanHead(e.title);
    const lists = HEADS.get(`${e.t}|${e.n}`);
    if (e.lang !== cur && lists && lists[e.lang] && lists[cur]) {
      const i = lists[e.lang].indexOf(title);
      if (i >= 0 && lists[cur][i]) return lists[cur][i];
    }
    return title;
  };
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-star]');
    if (!b) return;
    ev.preventDefault(); ev.stopPropagation();
    let e; try { e = JSON.parse(b.dataset.starE); } catch (err) { return; }
    const k = b.dataset.star, had = isStar(k);
    STARS = had ? STARS.filter((x) => x.k !== k) : [{ ...e, k, at: Date.now() }, ...STARS];
    store.set('stars', STARS);
    renderNav();
    const p = qp();
    if (p.has('starred') || (!p.get('t') && !p.has('courses') && !p.has('roadmap') && !p.has('whoami') && !p.has('interview'))) { const y = scrollY; route(true); scrollTo(0, y); return; }
    document.querySelectorAll('[data-star]').forEach((x) => {
      if (x.dataset.star !== k) return;
      x.setAttribute('aria-pressed', String(!had));
      x.title = had ? `Star this ${STAR_WORD[e.kind]} to find it again under Starred` : 'Remove the star';
      if (!had) { x.classList.remove('pop'); void x.offsetWidth; x.classList.add('pop'); }
    });
  }, true);
  // Notes were reorganized into numbered modules (Dec 2026). data/moved.json maps each old "course|path"
  // to its new one, so old links still open the right note and this browser keeps its reading progress and stars.
  let MOVED = {};
  function migrateMoved() {
    let changed = false;
    [...readSet].forEach((k) => { if (MOVED[k]) { readSet.delete(k); readSet.add(MOVED[k]); changed = true; } });
    if (changed) store.set('read', [...readSet]);
    let starsChanged = false;
    STARS = STARS.map((e) => {
      const to = MOVED[`${e.t}|${e.n}`];
      if (!to) return e;
      starsChanged = true;
      const [t, ...rest] = to.split('|');
      const ne = { ...e, t, n: rest.join('|') };
      return { ...ne, k: starKey(ne) };
    });
    if (starsChanged) store.set('stars', STARS);
    const last = store.get('last', null);
    if (last && MOVED[`${last.t}|${last.n}`]) { const [t, ...rest] = MOVED[`${last.t}|${last.n}`].split('|'); store.set('last', { t, n: rest.join('|') }); }
  }
  const isRead = (t, path) => readSet.has(key(t, path));
  const readCount = (t) => flatNotes(t).filter((n) => isRead(t, n.path)).length;
  function markRead(t, path, on = true) {
    if (isRead(t, path) === on) return;
    if (on) readSet.add(key(t, path)); else readSet.delete(key(t, path));
    store.set('read', [...readSet]);
    renderNav();
    const chip = document.getElementById('read-chip');
    if (chip) { chip.hidden = !on; chip.classList.toggle('pop', on); }
    const mb = document.getElementById('mark-read');
    if (mb) { mb.setAttribute('aria-pressed', String(on)); mb.querySelector('span').textContent = on ? 'Mark as unread' : 'Mark as read'; }
  }

  // the search box's hint: the full one where it fits, a short one on a phone
  const narrow = matchMedia('(max-width: 600px)');
  function searchHint() {
    const q = document.getElementById('q');
    if (q && INDEX) q.placeholder = narrow.matches ? 'Search' : `Search ${INDEX.length} notes${LABS.labs.length ? ' and labs' : ''}: Kerberos, Wazuh, 4624`;
  }
  narrow.addEventListener('change', searchHint);
  function buildIndex() {
    TITLES = null;
    SLUG.clear(); BYSLUG.clear();
    DATA.tracks.forEach((t) => flatNotes(t).forEach((n) => { if (n.slug) { SLUG.set(`${t.slug}|${n.path}`, n.slug); BYSLUG.set(`${t.slug}|${n.slug}`, n.path); } }));
    INDEX = DATA.tracks.flatMap((t) => flatNotes(t).map((n) => ({
      track: t, note: n, hay: [nameOf(n), n.section, ...n.sub, t.name].join(' ').toLowerCase(),
    })));
    // the search box counts the notes there are now, not the ones there were when the page was written
    searchHint();
  }
  // The headings inside every note, from each course repo's .site/search.json (written by its workflow on
  // every push), so a search finds sections too. Loaded the first time someone searches.
  const HEADS = new Map();
  // a heading's own number ("1. ", "4.1 ", "7 - ") is dropped: the site numbers sections itself
  const HNUM = /^\s*(\d+(?:\.\d+)*\.\s+|\d+(?:\.\d+)+\s+|\d+\s+[-–—]\s+)/;
  const cleanHead = (s) => String(s).replace(HNUM, '');
  let headsLoading = null;
  function loadHeads() {
    if (headsLoading || !DATA) return headsLoading;
    const take = (j) => { Object.entries(j || {}).forEach(([k, v]) => { if (HEADS.has(k) || !v) return; const c = (a) => (Array.isArray(a) ? a.map(cleanHead) : a); HEADS.set(k, Array.isArray(v) ? c(v) : { ...v, mix: c(v.mix), en: c(v.en) }); }); };
    const get = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    headsLoading = Promise.all(DATA.tracks.map((t) => get(`${RAW}/${DATA.owner}/${t.repo}/${refOf(t)}/.site/search.json`).then(take)))
      .then(() => get('diagrams/search.json').then(take));
    return headsLoading;
  }
  const headsOf = (t, path) => { const e = HEADS.get(key(t, path)); return (e && ((LANG === 'en' && e.en) || e.mix)) || []; };

  /* ---------- icons ---------- */
  const I = {
    home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/>',
    link: '<path d="M10 14a4 4 0 0 1 0-5.6l2.4-2.4a4 4 0 0 1 5.6 5.6l-1.2 1.2"/><path d="M14 10a4 4 0 0 1 0 5.6l-2.4 2.4a4 4 0 0 1-5.6-5.6l1.2-1.2"/>',
    star: '<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
    github: '<path d="M9 19c-4 1.3-4-2-6-2.5M15 21v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12 12 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21"/>',
    linkedin: '<path d="M4 9h3v11H4zM5.5 4.2a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM10 9h3v1.6c.6-1 1.7-1.8 3.3-1.8 3 0 3.7 2 3.7 4.6V20h-3v-5.8c0-1.4-.3-2.6-1.8-2.6s-2.2 1.1-2.2 2.6V20h-3z"/>',
    mail: '<path d="M3 6h18v12H3z"/><path d="m3 7 9 6 9-6"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    chev: '<path d="m15 6-6 6 6 6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.3 6.3l2.5 2.5M15.2 15.2l2.5 2.5M6.3 17.7l2.5-2.5M15.2 8.8l2.5-2.5"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    quote: '<path d="M9 7H6a2 2 0 0 0-2 2v3h5v5H4M20 7h-3a2 2 0 0 0-2 2v3h5v5h-5"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    diagram: '<rect x="3" y="4" width="6" height="5" rx="1"/><rect x="15" y="4" width="6" height="5" rx="1"/><rect x="9" y="15" width="6" height="5" rx="1"/><path d="M6 9v3h12V9M12 12v3"/>',
    notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    bug: '<rect x="8" y="7" width="8" height="12" rx="4"/><path d="M12 7V4M4 13h4M16 13h4M5 8l3 2M19 8l-3 2M5 19l3-2M19 19l-3-2"/>',
    globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>',
    net: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    log: '<path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    shield: '<path d="M12 3 19 6v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
    c_info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6v.2"/>',
    c_bulb: '<path d="M9 18h6M10 21h4M8.5 14.5A6 6 0 1 1 15.5 14.5c-.6.5-1 1.200-1 2H9.500c0-.8-.4-1.500-1-2z"/>',
    c_flag: '<path d="M5 21V4M5 4h11l-1.500 4L16 12H5"/>',
    c_alert: '<path d="M12 4 21 19H3z"/><path d="M12 10v4M12 16.600v.2"/>',
    c_target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    c_key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2.500 2.500M14 9l2 2"/>',
    c_copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>',
    c_list: '<path d="M9 6h11M9 12h11M9 18h11M4.500 6h.2M4.500 12h.2M4.500 18h.2"/>',
    term: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="m7 10 3 2.5L7 15M12.5 15H17"/>',
    qa: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5z"/><path d="M9.8 8a2.3 2.3 0 1 1 3.2 2.1c-.6.3-1 .8-1 1.400v.2M12 13.6v.2"/>',
    download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14"/>',
    upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 20h14"/>',
    route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8"/>',
    phone: '<path d="M6.5 3.5h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>',
    pin: '<path d="M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    brief: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18"/>',
    cap: '<path d="m2.5 9.5 9.5-5 9.5 5-9.5 5z"/><path d="M6.5 12v4.5c1.5 1.5 3.5 2 5.5 2s4-.5 5.5-2V12M21.5 9.5V15"/>',
    award: '<circle cx="12" cy="9" r="5.5"/><path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
    zoom: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5M11 8.5v5M8.5 11h5"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    tools: '<path d="M14.5 6.5a4 4 0 0 0 5 5l-9 9a2.1 2.1 0 0 1-3-3l9-9a4 4 0 0 0-2-2z"/><path d="m4 4 4.5 4.5"/>',
    flask: '<path d="M9 3h6M10 3v6.2L4.8 18.4A1.7 1.7 0 0 0 6.300 21h11.4a1.7 1.7 0 0 0 1.5-2.600L14 9.200V3"/><path d="M7.3 15h9.4"/>',
    gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="m12 17 4-5"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  };
  const ic = (name, cls = 'i') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[name]}</svg>`;
  const avatar = (cls) => `<span class="avatar ${cls}"><img src="${PHOTO}" alt="Bn Yasser" loading="lazy" onerror="this.parentElement.classList.add('fallback');this.remove()"><span class="avatar-fb" aria-hidden="true">BY</span></span>`;

  /* ---------- shell: sidebar ---------- */
  // the Courses group in the sidebar: open on the Courses page and inside a course; a click on
  // "Courses" while already on that page folds or unfolds it (coursesFold), until the page changes
  let coursesFold = null;
  let coursesWasOpen = false;
  // a course's notes as a tree: each folder is a group that opens and closes; the one holding the
  // note on screen is open, and any the reader opened stay open while they move around
  const navOpen = new Set();
  function navTree(t, items, curNote, key) {
    const out = [], groups = new Map();
    items.forEach((x) => {
      if (!x.rest.length) { out.push(x); return; }
      const g = x.rest[0];
      if (!groups.has(g)) { groups.set(g, []); out.push({ group: g }); }
      groups.get(g).push({ n: x.n, rest: x.rest.slice(1) });
    });
    // inside a folder its "Overview" comes first
    const ov = out.findIndex((x) => x.n && /^overview$/i.test(x.n.title.trim()));
    if (ov > 0) out.unshift(out.splice(ov, 1)[0]);
    return out.map((x) => {
      if (x.n) {
        const n = x.n;
        return `<a class="tree-item${n.path === curNote ? ' current' : ''}${isRead(t, n.path) ? ' read' : ''}" href="${noteHref(t, n.path)}"${n.path === curNote ? ' aria-current="page"' : ''}>
              <span class="dot">${ic('check', 'tick')}</span><span>${esc(n.title)}</span>${starMark(t, n.path)}</a>`;
      }
      const kids = groups.get(x.group), gk = `${key}/${x.group}`;
      const has = kids.some((k) => k.n.path === curNote), o = has || navOpen.has(gk);
      const all = kids.length;
      const done = kids.filter((k) => isRead(t, k.n.path)).length;
      return `<div class="tree-g${o ? ' open' : ''}${has ? ' has-cur' : ''}">
            <button class="tree-grp" type="button" data-g="${esc(gk)}" aria-expanded="${o}">${ic('chev', 'i tg-chev')}<span>${esc(x.group)}</span><small>${done ? `${done}/` : ''}${all}</small></button>
            <div class="tree-kids">${navTree(t, kids, curNote, gk)}</div>
          </div>`;
    }).join('');
  }
  function renderNav() {
    if (!DATA) return;
    const p = qp();
    const cur = p.get('t'), curNote = p.get('n');
    const onCourses = p.has('courses') && !cur;
    const onMe = p.has('whoami') && !cur;
    const onStars = p.has('starred') && !cur;
    const onIv = p.has('interview') && !cur;
    const onNew = p.has('new') && !cur;
    const onWu = p.has('writeups') && !cur;
    const onLabs = p.has('labs') && !cur;
    const onRm = p.has('roadmap') && !cur;
    const onHome = !cur && !onCourses && !onMe && !onStars && !onIv && !onNew && !onWu && !onLabs && !onRm;
    if (!onCourses) coursesFold = null;
    const open = coursesFold === null ? (onCourses || !!cur) : !coursesFold;
    const animate = open && !coursesWasOpen;
    coursesWasOpen = open;
    navEl.innerHTML = `
      <div class="nav-top">
        <a class="brand" href="./" title="Home">${V.monogram()}<span class="brand-text">Bn <b>Yasser</b><small> From Zero to SOC Analyst</small></span></a>
        <button class="collapse" type="button" aria-label="Collapse the sidebar" title="Collapse the sidebar">${ic('chev')}</button>
      </div>
      <nav class="nav-scroll" aria-label="Site">
        <p class="nav-label">Main</p>
        <a class="nav-item${onHome ? ' active' : ''}" href="./">${ic('home')}<span>Dashboard</span></a>
        <a class="nav-item nav-stars${onStars ? ' active' : ''}" href="?starred">${ic('star')}<span>Starred</span>${STARS.length ? `<span class="nc-count">${STARS.length}</span>` : ''}</a>
        <a class="nav-item nav-who${onMe ? ' active' : ''}" href="whoami/" title="About the author">${ic('term')}<span><code>whoami</code></span></a>
        <p class="nav-label">Learn</p>
        <a class="nav-item nav-rm${onRm ? ' active' : ''}" href="?roadmap" title="The whole path from zero to job-ready on one page">${ic('route')}<span>Roadmap</span></a>
        <a class="nav-item nav-courses${onCourses ? ' active' : ''}" href="?courses" aria-expanded="${open}" aria-controls="nav-courses">${ic('layers')}<span>Courses</span><span class="nc-count">${DATA.tracks.length}</span>${ic('chev', 'i nc-chev')}</a>
        <div class="nav-group${open && !animate ? ' open' : ''}" id="nav-courses"><div class="ng-inner">
        ${DATA.tracks.map((t, i) => {
          const done = readCount(t), pct = Math.round((done / t.count) * 100);
          const open = t.slug === cur;
          return `
          <a class="nav-item course-item${open ? ' active' : ''}" data-c="${t.slug}" href="?t=${t.slug}" title="${esc(t.name)}">
            <span class="num">${i + 1}</span>
            <span class="ci-text"><span>${esc(t.name)}</span><span class="mini-bar"><i style="width:${pct}%"></i></span></span>
            <span class="ci-count">${done}/${t.count}</span>
          </a>
          ${open ? `<div class="tree">${t.sections.map((s) => `
            <p class="tree-sec">${esc(s.name)}</p>
            ${navTree(t, s.notes.map((n) => ({ n, rest: n.sub || [] })), curNote, `${t.slug}|${s.name}`)}`).join('')}
          </div>` : ''}`;
        }).join('')}
        </div></div>
        ${LABS.labs.length ? `<a class="nav-item nav-labs${onLabs ? ' active' : ''}" href="labs/" title="Hands-on labs, step by step with screenshots">${ic('flask')}<span>Labs</span><span class="nc-count">${LABS.labs.length}</span></a>` : ''}
        <a class="nav-item nav-iv${onIv ? ' active' : ''}" href="?interview" title="Interview questions from the notes and real SOC interviews">${ic('qa')}<span>Interview Questions</span></a>
        ${WRITEUPS.length ? `<a class="nav-item nav-wu${onWu ? ' active' : ''}" href="?writeups" title="Investigations and lab write-ups">${ic('pen')}<span>Write-ups</span><span class="nc-count">${WRITEUPS.length}</span></a>` : ''}
        <p class="nav-label">Explore</p>
        <a class="nav-item nav-new${onNew ? ' active' : ''}" href="?new" title="The newest and most recently updated notes">${ic('spark')}<span>What's new</span></a>
      </nav>
`;
    navEl.querySelector('.collapse').addEventListener('click', () => {
      const c = document.body.classList.toggle('nav-collapsed');
      store.set('collapsed', c);
    });
    navEl.querySelectorAll('.tree-grp').forEach((b) => b.addEventListener('click', () => {
      const g = b.parentElement, o = g.classList.toggle('open');
      b.setAttribute('aria-expanded', o);
      if (o) navOpen.add(b.dataset.g); else navOpen.delete(b.dataset.g);
    }));
    const group = navEl.querySelector('.nav-group');
    const btn = navEl.querySelector('.nav-courses');
    // closed items can't be tabbed to
    const sync = () => { const o = group.classList.contains('open'); btn.setAttribute('aria-expanded', o); group.inert = !o; };
    if (animate) requestAnimationFrame(() => requestAnimationFrame(() => { group.classList.add('open'); sync(); }));
    sync();
    btn.addEventListener('click', (e) => {
      if (!onCourses) return; // the router opens the Courses page, and the group with it
      e.preventDefault(); e.stopPropagation();
      const o = group.classList.toggle('open');
      coursesFold = !o; coursesWasOpen = o; sync();
    });
    const curItem = navEl.querySelector('.tree-item.current');
    if (curItem) curItem.scrollIntoView({ block: 'center' });
  }
  if (store.get('collapsed', false)) document.body.classList.add('nav-collapsed');
  // "On this page" folds away to its icon, and the note takes the room; the choice is remembered
  if (store.get('tocOff', false)) document.body.classList.add('toc-off');
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-toc-toggle]');
    if (!b) return;
    const off = document.body.classList.toggle('toc-off');
    store.set('tocOff', off);
    b.setAttribute('aria-expanded', String(!off));
    b.title = `${off ? 'Show' : 'Hide'} On this page`;
  });
  const closeNav = () => document.body.classList.remove('nav-open');
  document.getElementById('menu').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  document.getElementById('scrim').addEventListener('click', closeNav);

  /* ---------- theme ---------- */
  document.querySelector('.theme').addEventListener('click', () => {
    const root = document.documentElement;
    const curT = root.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = curT === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) { /* storage unavailable */ }
    if (((DATA && qp().get('n')) || LAB_PATH.test(location.pathname)) && document.querySelector('.diagram')) {
      const y = scrollY; route(); setTimeout(() => scrollTo(0, y), 60);
    }
  });

  /* ---------- routing ---------- */
  function go(href) { history.pushState({}, '', new URL(href, document.baseURI)); route(); }
  // the pages this script draws: the dashboard with its ?parameters, and each note's own address
  const ownPage = (u) => u.origin === location.origin && (u.pathname === '/' || u.pathname === '/index.html' || NOTE_PATH.test(u.pathname) || WHO_PATH.test(u.pathname) || LAB_PATH.test(u.pathname));
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target === '_blank' || a.hasAttribute('download')) return;
    const raw = a.getAttribute('href') || '';
    // a link to a part of this page ("#section") stays on this page, whatever the page's address
    if (raw.startsWith('#')) {
      e.preventDefault();
      closeNav();
      if (raw === '#main') { main.focus(); scrollTo(0, 0); return; }
      scrollToHash(raw);
      history.replaceState(history.state, '', location.pathname + location.search + raw);
      return;
    }
    const url = new URL(a.href, document.baseURI);
    if (!ownPage(url)) return;
    e.preventDefault();
    closeNav();
    if (url.pathname === location.pathname && url.search === location.search && url.hash) { scrollToHash(url.hash); history.replaceState({}, '', url); return; }
    go(url.href);
  });
  addEventListener('popstate', () => route());

  function scrollToHash(hash) {
    if (!hash) return;
    let id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) { /* keep raw */ }
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    if (el && el.classList.contains('topic')) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  }
  // opening a note at a section: diagrams above it keep changing size while they draw, so stay on the
  // section until the page settles (about 2.5 s), unless the reader scrolls first
  function settleHash(hash) {
    let id = hash.slice(1);
    try { id = decodeURIComponent(id); } catch (e) { /* keep raw */ }
    const el = document.getElementById(id);
    if (!el) return;
    let stop = false;
    const evs = ['wheel', 'touchstart', 'keydown', 'mousedown'];
    const cancel = () => { stop = true; };
    evs.forEach((ev) => addEventListener(ev, cancel, { passive: true, once: true }));
    const t0 = performance.now();
    const tick = () => {
      if (stop || !el.isConnected) return evs.forEach((ev) => removeEventListener(ev, cancel));
      el.scrollIntoView({ block: 'start' });
      if (performance.now() - t0 < 2500) requestAnimationFrame(tick); else evs.forEach((ev) => removeEventListener(ev, cancel));
    };
    tick();
  }

  // visit counter (GoatCounter): one hit per page, also for in-site navigation
  let tracked = '';
  function track() {
    const path = location.pathname + location.search;
    if (path === tracked) return;
    const send = () => {
      const gc = window.goatcounter;
      if (!gc || !gc.count) return false;
      tracked = path;
      try { gc.count({ path, title: document.title }); } catch (e) { /* blocked or offline */ }
      return true;
    };
    if (!send()) { let n = 0; const t = setInterval(() => { if (send() || ++n > 20) clearInterval(t); }, 500); }
  }

  function route(quiet) {
    if (!quiet) setTimeout(track, 0);
    // an address the site doesn't have (404.html serves the site for any of them)
    if (!ownPage(location)) { canonical('./'); renderNav(); return renderMissing(); }
    const p = qp();
    const to = p.get('t') && p.get('n') && MOVED[`${p.get('t')}|${p.get('n')}`];
    if (to && !(trackBy(p.get('t')) && flatNotes(trackBy(p.get('t'))).some((x) => x.path === p.get('n')))) {
      const [mt, ...rest] = to.split('|');
      p.set('t', mt); p.set('n', rest.join('|'));
      history.replaceState(history.state, '', `?${p.toString()}${location.hash}`);
    }
    const t = p.get('t') && trackBy(p.get('t'));
    const n = p.get('n');
    // an old ?t=&n= link moves to the note's own address, the one worth sharing
    const pretty = t && n && SLUG.get(`${t.slug}|${n}`);
    if (pretty && !NOTE_PATH.test(location.pathname)) history.replaceState(history.state, '', new URL(`notes/${t.slug}/${pretty}/${location.hash}`, document.baseURI));
    // an old ?whoami link moves to the profile's own address
    if (p.has('whoami') && !t) {
      const to = 'whoami/';
      if (!WHO_PATH.test(location.pathname)) history.replaceState(history.state, '', new URL(`${to}${location.hash}`, document.baseURI));
      canonical(to); renderNav(); return renderWhoami();
    }
    // the Labs page and the labs: an old ?labs link moves to its own address
    if (p.has('labs') && !t) {
      const s = p.get('labs'), to = s ? `labs/${s}/` : 'labs/';
      if (location.pathname !== `/${to}`) history.replaceState(history.state, '', new URL(`${to}${location.hash}`, document.baseURI));
      canonical(to); renderNav(); return s ? renderLab(s) : renderLabs();
    }
    canonical(pretty ? `notes/${t.slug}/${pretty}/` : canonicalSearch(p));
    renderNav();
    if (t && n) return renderNote(t, n);
    if (t) return renderTrack(t);
    if (p.get('t')) return renderMissing();
    if (p.has('courses')) return renderCourses();
    if (p.has('roadmap')) return renderRoadmap();
    if (p.has('whoami')) return renderWhoami();
    if (p.has('interview')) return renderInterview();
    if (p.has('new')) return renderNew();
    if (p.has('writeups')) return renderWriteups();
    if (p.has('starred')) return renderStarred();
    renderHome();
  }
  // tells search engines which address is the real one for this page
  function canonical(rel) {
    let l = document.querySelector('link[rel="canonical"]');
    if (!l) { l = document.createElement('link'); l.rel = 'canonical'; document.head.appendChild(l); }
    l.href = new URL(rel, 'https://bnyasser.com/').href;
  }
  function canonicalSearch(p) {
    const keep = ['t', 'courses', 'roadmap', 'whoami', 'interview', 'new', 'writeups'].filter((k) => p.has(k));
    if (!keep.length || (p.get('t') && !trackBy(p.get('t')))) return './';
    return `?${keep.map((k) => (p.get(k) ? `${k}=${encodeURIComponent(p.get(k))}` : k)).join('&')}`;
  }
  function setTitle(s) { document.title = s ? `${s} | Bn Yasser` : 'Bn Yasser | From Zero to SOC Analyst'; }

  /* ---------- home ---------- */
  const PICKS = [
    { t: 'sec450', n: '450.3 - Understanding Hosts, Logs, and Files/Interpreting Important Events.md', icon: 'log', hook: 'The Windows and Linux events an analyst reads every shift: 4624, 4625, 4688, 7045 and Kerberos.' },
    { t: 'essentials', n: '02 - Security Frameworks/04 - MITRE ATT&CK Framework.md', icon: 'grid', hook: 'Tactics, techniques and procedures, and how the matrix describes a real intrusion.' },
    { t: 'essentials', n: '02 - Security Frameworks/05 - Pyramid of Pain.md', icon: 'pyramid', hook: 'Why blocking a hash barely slows an attacker down, and blocking their behaviour does.' },
    { t: 'essentials', n: '02 - Security Frameworks/02 - Cyber Kill Chain.md', icon: 'chain', hook: 'The seven phases of an attack and where a SOC can break the chain.' },
    { t: 'sec450', n: '450.1 - Blue Team Tools and Operation /SIEM and Automation.md', icon: 'siem', hook: 'What a SIEM collects, how correlation turns events into alerts, and where automation helps.' },
    { t: 'essentials', n: '07 - Log Analysis & Digital Forensics/03 - Impossible Travel & VPN Detection.md', icon: 'globe', hook: 'One account logging in from two countries an hour apart, and how to rule out the VPN.' },
    { t: 'essentials', n: '03 - Network Security Architecture/07 - DNS Sinkhole — How It Works & How It Can Be Bypassed.md', icon: 'sink', hook: 'Redirecting malicious domains to a safe address so infected hosts reveal themselves.' },
    { t: 'pre-security', n: '01 - Introduction to Cyber Security/01 - What Is Cybersecurity — Careers, Red vs Blue & the SOC.md', icon: 'radar', hook: 'Red, blue and purple teams, the SOC tiers and the daily work of a SOC analyst.' },
  ];
  const pickList = () => PICKS.map((p) => ({ ...p, track: trackBy(p.t) }))
    .filter((p) => p.track && flatNotes(p.track).some((x) => x.path === p.n))
    .map((p) => ({ ...p, note: flatNotes(p.track).find((x) => x.path === p.n) }));

  // the Courses page: the four courses as one study path, each a card with its topics and where to pick up
  const courseCards = () => `
        <ol class="cpath">
          ${DATA.tracks.map((t, i) => {
            const all = flatNotes(t), d = readCount(t), pct = Math.round((d / t.count) * 100);
            const next = all.find((n) => !isRead(t, n.path)) || all[0];
            const tops = topicsOf(t);
            const cta = d === 0 ? 'Start the course' : d >= t.count ? 'Review the course' : 'Continue';
            return `
            <li class="cp-step reveal" style="--d:${i}" data-c="${t.slug}">
              <span class="cp-node" aria-hidden="true">${i + 1}</span>
              <article class="cp-card">
                <a class="cp-art" href="?t=${t.slug}" tabindex="-1" aria-hidden="true">${V.courseArt(t.slug)}</a>
                <div class="cp-body">
                  <div class="cp-top">
                    <span class="cp-kicker">Course ${i + 1} of ${DATA.tracks.length}${i === 0 ? '<b>Start here</b>' : ''}${t.status ? '<em>In progress</em>' : ''}</span>
                    <h2><a href="?t=${t.slug}">${esc(t.name)}</a></h2>
                    <span class="ar" dir="rtl" lang="ar">${esc(t.ar)}</span>
                  </div>
                  <p class="cp-blurb">${esc(t.blurb)}</p>
                  <ul class="cp-facts">
                    <li>${ic('notes')}<b>${t.count}</b> notes</li>
                    <li>${ic('layers')}<b>${tops.length}</b> topics</li>
                  </ul>
                  <ul class="cp-topics" aria-label="Topics">${tops.slice(0, 6).map((x) => `<li>${esc(x.name.replace(/^[\d.]+\s*-\s*/, ''))}</li>`).join('')}${tops.length > 6 ? `<li class="more">+${tops.length - 6} more</li>` : ''}</ul>
                  <div class="cp-foot">
                    <div class="cp-prog"><span class="pbar thin"><i style="--w:${pct}%"></i></span><small><b>${d}</b> of ${t.count} read · ${pct}%</small></div>
                    <a class="btn primary cp-go" href="${noteHref(t, next.path)}" title="${esc(nameOf(next))}">${cta}${ic('chev', 'i cp-chev')}</a>
                  </div>
                </div>
              </article>
            </li>`; }).join('')}
        </ol>`;

  /* ---------- the Courses page: the four courses as one study map, each course a stage and each topic a stop on it ---------- */
  const COURSE_HUE = { 'pre-security': 192, intro: 252, essentials: 156, sec450: 26 };
  function renderCourses() {
    setTitle('Courses');
    const total = DATA.tracks.reduce((a, t) => a + t.count, 0);
    const readTotal = DATA.tracks.reduce((a, t) => a + readCount(t), 0);
    const pct = Math.round((readTotal / total) * 100);
    const curT = DATA.tracks.find((t) => readCount(t) < t.count) || DATA.tracks[0];
    const nextN = flatNotes(curT).find((n) => !isRead(curT, n.path)) || flatNotes(curT)[0];
    const topicTile = (t, x, k) => {
      const d = x.notes.filter((n) => isRead(t, n.path)).length, all = x.notes.length, fin = d >= all, p = Math.round((d / all) * 100);
      return `<li><a class="lm-tile is-live is-topic${fin ? ' done' : ''}" href="?t=${t.slug}#topic-${k}">
              <span class="lm-art" aria-hidden="true">${ic(topicIcon(x.name))}<i>Topic ${k + 1}</i></span>
              <span class="lm-body"><b dir="auto">${esc(x.name.replace(/^[\d.]+\s*-\s*/, ''))}</b><span class="lm-tags"><span class="lm-type">${ic('notes')}${plural(all, 'note')}</span>${d && !fin ? `<small class="lm-read">${d} of ${all} read</small>` : ''}</span></span>
              <span class="lm-state${fin ? ' ok' : d ? ' prog' : ''}"${d && !fin ? ` style="--p:${p}"` : ''} title="${fin ? 'Read' : d ? `${p}% read` : 'Open the topic'}">${fin ? ic('check') : d ? `<small>${p}%</small>` : ic('arrow')}</span>
            </a></li>`;
    };
    const courseBlock = (t, i) => {
      const all = flatNotes(t), d = readCount(t), p = Math.round((d / t.count) * 100);
      const next = all.find((n) => !isRead(t, n.path)) || all[0];
      const cta = d === 0 ? 'Start the course' : d >= t.count ? 'Review the course' : 'Continue';
      return `
        <li class="lm-stage lm-course${d ? ' has-live' : ''}" id="course-${t.slug}" data-c="${t.slug}" style="--h:${COURSE_HUE[t.slug] || 228}" aria-labelledby="course-${t.slug}-h">
          <header class="lm-head lm-course-head">
            <a class="lm-banner" href="?t=${t.slug}" tabindex="-1" aria-hidden="true">${V.courseArt(t.slug)}</a>
            <p class="lm-kicker"><b>Course ${i + 1}</b><span>${plural(t.count, 'note')} · ${plural(topicsOf(t).length, 'topic')}</span>${i === 0 ? '<em>Start here</em>' : ''}${t.status ? '<em>In progress</em>' : ''}</p>
            <h2 id="course-${t.slug}-h"><a href="?t=${t.slug}">${esc(t.name)}</a></h2>
            <p class="lm-ar" dir="rtl" lang="ar">${esc(t.ar)}</p>
            <p>${esc(t.blurb)}</p>
            <div class="lm-course-foot">
              <div class="lm-course-prog"><span class="pbar thin"><i style="--w:${p}%"></i></span><small><b>${p}%</b> · ${d} of ${t.count} read</small></div>
              <a class="btn primary" href="${noteHref(t, next.path)}" title="${esc(nameOf(next))}">${cta}${ic('chev', 'i go-r')}</a>
            </div>
          </header>
          <ul class="lm-tiles">${topicsOf(t).map((x, k) => topicTile(t, x, k)).join('')}</ul>
        </li>`;
    };
    main.innerHTML = `
    <div class="page courses-page">
${trail([], 'Courses')}
      <header class="lp-hero reveal">
        <div class="lp-hero-text">
          <p class="lp-eyebrow">${ic('route')}Study path</p>
          <h1>Courses</h1>
          <p>Four courses in reading order, from networking basics to SANS SEC450. Each one builds on the one before it, and every topic opens straight to its notes.</p>
          <ul class="lp-goal">
            <li>${ic('layers')}${DATA.tracks.length} courses in order</li>
            <li>${ic('notes')}${total} notes</li>
            <li>${ic('globe')}Arabic with English terms, or English only</li>
          </ul>
        </div>
        <div class="lp-prog-card">
          <p class="lp-prog-label">Your progress</p>
          <div class="lp-prog-row"><b>${pct}%</b><span class="pbar"><i style="--w:${pct}%"></i></span></div>
          <p class="lp-prog-sub">${readTotal} of ${total} notes read</p>
          <a class="btn primary" href="${noteHref(curT, nextN.path)}" title="${esc(nameOf(nextN))}">${readTotal ? 'Continue' : 'Start'}: ${esc(curT.name)}${ic('chev', 'i go-r')}</a>
          <p class="fine">Saved in this browser only.</p>
        </div>
      </header>
      <nav class="lp-steps lp-steps-c reveal" aria-label="Courses in order"><ol>
        ${DATA.tracks.map((t, i) => `<li class="${readCount(t) ? 'has-live' : ''}"><a href="?courses#course-${t.slug}"><span class="lp-step-n">${i + 1}</span><span class="lp-step-name">${esc(t.name)}<small>${Math.round((readCount(t) / t.count) * 100)}% read</small></span></a></li>`).join('')}
      </ol></nav>
      <div class="lm-canvas">
        <ol class="lm-flow">
          ${DATA.tracks.map(courseBlock).join('')}
          <li class="lm-stage lm-end"><a class="lm-finish" href="labs/">${ic('flask')}<div><h2>Next: Hands-on Labs</h2><p>Put the courses into practice on your own virtual machines, stage by stage.</p></div>${ic('chev', 'i go-r')}</a></li>
        </ol>
      </div>
    </div>`;
    V.enhance(main);
    if (location.hash) setTimeout(() => scrollToHash(location.hash), 60); else scrollTo(0, 0);
  }

  /* ---------- the roadmap: the whole path, from zero to job-ready, on one page ---------- */
  // A course's level comes from its notes' levels in data/lessons.json: one level when at least 80% of
  // the notes that have one share it, otherwise the range ("Beginner to Intermediate").
  const LEVELS = ['Beginner', 'Intermediate', 'Advanced'];
  function courseLevel(t) {
    const c = {}; let n = 0;
    flatNotes(t).forEach((x) => { const L = LESSONS[`${t.slug}|${x.path}`]; if (L && LEVELS.includes(L.level)) { c[L.level] = (c[L.level] || 0) + 1; n += 1; } });
    if (!n) return '';
    const [top, k] = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    if (k / n >= 0.8) return top;
    const have = LEVELS.filter((l) => c[l]);
    return `${have[0]} to ${have[have.length - 1]}`;
  }
  // fills every [data-level="<course>"] on the page once the lesson details have loaded; hides the ones
  // for a course whose notes have no level yet
  const fillLevels = (root) => loadLessons().then(() => root.querySelectorAll('[data-level]').forEach((el) => {
    const t = trackBy(el.dataset.level), lv = t ? courseLevel(t) : '';
    const box = el.closest('[data-level-box]') || el;
    if (lv) { el.textContent = lv; box.hidden = false; } else box.hidden = true;
  }));
  // the labs are a module of their own on the path, after the courses and before interview practice:
  // a lab says which notes to read first, so it can be opened whenever its topic is reached
  const labTasks = (l) => Math.min(labDone(l.slug).size, l.tasks || 0);
  const labPct = (l) => (l.tasks ? Math.round((labTasks(l) / l.tasks) * 100) : 0);
  const labsFinished = () => LABS.labs.filter((l) => l.tasks && labTasks(l) >= l.tasks).length;
  const labState = (l) => { const p = labPct(l); return p >= 100 ? 'Completed' : p ? `${p}% done` : 'Not started'; };
  const labCat = (l) => LABS.categories.find((c) => c.id === l.category) || { id: '', name: 'Labs', icon: 'flask' };
  // the whole path's progress: every note counts as one, every lab as one (a lab half done counts half)
  const pathPct = () => {
    const notes = DATA.tracks.reduce((a, t) => a + t.count, 0), read = DATA.tracks.reduce((a, t) => a + readCount(t), 0);
    const labs = LABS.labs.reduce((a, l) => a + (l.tasks ? labTasks(l) / l.tasks : 0), 0);
    return Math.round(((read + labs) / Math.max(1, notes + LABS.labs.length)) * 100);
  };
  // the modules of the path: the courses, the labs (once there is one), then interview practice
  const pathMods = () => DATA.tracks.length + (LABS.labs.length ? 1 : 0) + 1;

  // "Where do I start?": three yes-or-no questions, one per course; the first "not yet" is the starting point
  const START_Q = [
    { t: 'pre-security', q: 'Can you explain what an IP address and a port are, and the layers of the OSI model?' },
    { t: 'intro', q: 'Do you know the CIA triad, how encryption works and what a firewall does?' },
    { t: 'essentials', q: 'Do you know how a SOC works, the Cyber Kill Chain and MITRE ATT&CK?' },
  ];
  const startCourse = () => { const s = store.get('start', ''); return trackBy(s) ? s : ''; };
  function startBox() {
    const s = startCourse(), t = s && trackBy(s);
    const first = t && flatNotes(t)[0];
    const done = t ? `
          <div class="rs-result">
            <p class="rs-k">Your starting point</p>
            <p class="rs-pick" data-c="${t.slug}"><span class="rs-num">${DATA.tracks.indexOf(t) + 1}</span><span><b>${esc(t.name)}</b><small>${DATA.tracks.indexOf(t) ? 'The courses before it cover what you said you already know. Come back to them whenever you need a refresher.' : 'The path starts here, and no background is needed.'}</small></span></p>
            <div class="rs-go"><a class="btn primary" href="${noteHref(t, first.path)}">Start with the first note${ic('chev', 'i go-r')}</a><button class="btn" type="button" data-start-again>Answer again</button></div>
          </div>` : '';
    return `
        <section class="panel rm-start reveal" id="start" aria-labelledby="rs-h">
          <div class="panel-head"><span class="panel-ico">${ic('c_target')}</span><div><h2 id="rs-h">Where should I start?</h2><p>Three quick questions place you on the path, so you don't reread what you already know.</p></div></div>
          ${done || `<div class="rs-quiz" data-q="0">${startQuestion(0)}</div>`}
        </section>`;
  }
  const startQuestion = (i) => `
            <div class="rs-meta">
              <p class="rs-step">Question ${i + 1} of ${START_Q.length}</p>
              <ol class="rs-dots" aria-hidden="true">${START_Q.map((x, k) => `<li class="${k < i ? 'done' : k === i ? 'on' : ''}"></li>`).join('')}</ol>
              ${i ? '<button class="rs-back" type="button" data-start-back>Back</button>' : ''}
            </div>
            <p class="rs-q" id="rs-q">${esc(START_Q[i].q)}</p>
            <div class="rs-opts" role="group" aria-labelledby="rs-q">
              <button class="rs-opt" type="button" data-start-yes><span class="rs-opt-ico">${ic('check')}</span><span><b>Yes, I know this</b><small>Skip ahead to the next question</small></span></button>
              <button class="rs-opt" type="button" data-start-no><span class="rs-opt-ico">${ic('book')}</span><span><b>Not yet</b><small>Start the path from here</small></span></button>
            </div>`;
  function wireStart(root) {
    const box = root.querySelector('.rm-start');
    if (!box) return;
    box.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-start-again')) { store.set('start', ''); return rerender('#start'); }
      const quiz = box.querySelector('.rs-quiz');
      if (!quiz) return;
      const i = Number(quiz.dataset.q);
      if (b.hasAttribute('data-start-back')) { quiz.dataset.q = i - 1; quiz.innerHTML = startQuestion(i - 1); quiz.querySelector('[data-start-yes]').focus(); return; }
      if (b.hasAttribute('data-start-no')) { store.set('start', START_Q[i].t); return rerender('#start'); }
      if (b.hasAttribute('data-start-yes')) {
        if (i + 1 >= START_Q.length) { store.set('start', DATA.tracks[DATA.tracks.length - 1].slug); return rerender('#start'); }
        quiz.dataset.q = i + 1; quiz.innerHTML = startQuestion(i + 1);
        quiz.querySelector('[data-start-yes]').focus();
      }
    });
  }
  // draws the page again in place, keeping the reader where they were
  const rerender = (focusSel) => {
    const y = scrollY; route(true); scrollTo(0, y);
    const f = focusSel && main.querySelector(`${focusSel} .btn, ${focusSel} h2`);
    if (f) f.focus({ preventScroll: true });
  };

  /* ---------- progress backup: everything this browser remembers, as a file ---------- */
  const BACKUP_SITE = 'bnyasser.com';
  const backupBox = () => `
        <section class="panel rm-backup reveal" id="backup" aria-labelledby="bk-h">
          <div class="panel-head"><span class="panel-ico">${ic('download')}</span><div><h2 id="bk-h">Keep your progress safe</h2><p>Notes read, lab tasks, stars and interview practice are saved in this browser only. Download a backup file to move them to another device or browser, or to keep them if you clear your browsing data.</p></div></div>
          <div class="bk-go"><button class="btn primary" type="button" data-backup>${ic('download')}Download a backup</button><button class="btn" type="button" data-restore>${ic('upload')}Restore from a file</button><input type="file" accept=".json,application/json" data-restore-file hidden></div>
          <p class="bk-msg" role="status" aria-live="polite"></p>
        </section>`;
  function backupNow() {
    const data = {};
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith('btn:')) { try { data[k.slice(4)] = JSON.parse(localStorage.getItem(k)); } catch (e) { /* skip a broken value */ } }
      }
    } catch (e) { return false; }
    const day = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify({ site: BACKUP_SITE, version: 1, saved: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `bnyasser-progress-${day}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return true;
  }
  // a restore adds to what this browser already has: lists are merged, and a setting this browser
  // already has (language, last note, starting point) is kept
  function restoreFrom(obj) {
    if (!obj || obj.site !== BACKUP_SITE || !obj.data || typeof obj.data !== 'object' || Array.isArray(obj.data)) throw new Error('not a backup');
    let n = 0;
    Object.entries(obj.data).forEach(([k, v]) => {
      if (!/^[\w:.-]{1,120}$/.test(k) || v === null || v === undefined) return;
      const cur = store.get(k, undefined);
      if (k === 'stars') {
        if (!Array.isArray(v)) return;
        const mine = Array.isArray(cur) ? cur : [];
        const have = new Set(mine.map((e) => e && e.k));
        const add = v.filter((e) => e && typeof e === 'object' && typeof e.k === 'string' && typeof e.t === 'string' && typeof e.n === 'string' && !have.has(e.k));
        if (add.length) { store.set(k, [...mine, ...add]); n += 1; }
      } else if (Array.isArray(v)) {
        const mine = Array.isArray(cur) ? cur : [];
        const merged = [...new Set([...mine, ...v.filter((x) => typeof x === 'string' || typeof x === 'number')])];
        if (merged.length !== mine.length) { store.set(k, merged); n += 1; }
      } else if (cur === undefined || cur === '' ) { store.set(k, v); n += 1; }
    });
    return n;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-backup], [data-restore]');
    if (!b) return;
    const box = b.closest('.rm-backup'), msg = box && box.querySelector('.bk-msg');
    if (b.hasAttribute('data-backup')) {
      const ok = backupNow();
      if (msg) msg.textContent = ok ? 'Backup downloaded. Keep the file somewhere safe, and restore it from this page on any browser.' : 'This browser blocks saved data, so there is nothing to back up.';
      return;
    }
    box.querySelector('[data-restore-file]').click();
  });
  document.addEventListener('change', (e) => {
    const inp = e.target.closest && e.target.closest('[data-restore-file]');
    if (!inp || !inp.files || !inp.files[0]) return;
    const msg = inp.closest('.rm-backup').querySelector('.bk-msg');
    const f = inp.files[0];
    inp.value = '';
    if (f.size > 2e6) { msg.textContent = 'That file is too big to be a backup from this site.'; return; }
    f.text().then((txt) => {
      const n = restoreFrom(JSON.parse(txt));
      msg.textContent = n ? 'Progress restored. Reloading the page…' : 'Nothing new in that file: this browser already has all of it.';
      if (n) setTimeout(() => location.reload(), 900);
    }).catch(() => { msg.textContent = 'That file isn\'t a progress backup from this site. Pick the .json file you downloaded here.'; });
  });

  function renderRoadmap() {
    setTitle('Roadmap');
    const tracks = DATA.tracks;
    const total = tracks.reduce((a, t) => a + t.count, 0);
    const readTotal = tracks.reduce((a, t) => a + readCount(t), 0);
    const nLabs = LABS.labs.length, labsDone = labsFinished();
    const pct = pathPct();
    const s = startCourse(), si = Math.max(0, tracks.findIndex((t) => t.slug === s));
    // "You are here": the first course, from the starting point on, that isn't finished
    const cur = tracks.findIndex((t, i) => i >= si && readCount(t) < t.count);
    const curT = tracks[cur];
    const nextNote = curT && (flatNotes(curT).find((n) => !isRead(curT, n.path)) || flatNotes(curT)[0]);
    const nMods = pathMods();
    // the labs module is "here" once every course from the starting point is read and a lab is still open
    const labsHere = cur < 0 && nLabs > 0 && labsDone < nLabs;
    const labRow = (l) => {
      const p = labPct(l), fin = p >= 100;
      return `<li><a class="rt-row rt-lab${fin ? ' done' : ''}" href="labs/${esc(l.slug)}/">
                  <span class="rt-ico">${ic(fin ? 'check' : 'flask')}</span>
                  <span class="rt-name">${esc(l.title)}<small>${esc(l.difficulty)}${(l.tools || []).length ? ` · ${esc(l.tools.slice(0, 3).join(', '))}` : ''}</small></span>
                  <span class="rt-prog"><span>${labState(l)}</span><span class="pbar thin"><i style="--w:${p}%"></i></span></span>
                </a></li>`;
    };
    const topicRows = (t) => topicsOf(t).map((x, k) => {
      const d = x.notes.filter((n) => isRead(t, n.path)).length, all = x.notes.length, fin = d >= all;
      return `<li><a class="rt-row${fin ? ' done' : ''}" href="?t=${t.slug}#topic-${k}">
                  <span class="rt-ico">${ic(fin ? 'check' : topicIcon(x.name))}</span>
                  <span class="rt-name">${esc(x.name.replace(/^[\d.]+\s*-\s*/, ''))}</span>
                  <span class="rt-prog"><span>${d}/${plural(all, 'note')}</span><span class="pbar thin"><i style="--w:${Math.round((d / all) * 100)}%"></i></span></span>
                </a></li>`;
    }).join('');
    const mod = (t, i) => {
      const d = readCount(t), p = Math.round((d / t.count) * 100), fin = d >= t.count;
      const all = flatNotes(t);
      const next = all.find((n) => !isRead(t, n.path)) || all[0];
      const here = i === cur, before = i < si && !fin;
      const tops = topicsOf(t);
      const state = fin ? 'done' : here ? 'here' : before ? 'skip' : 'next';
      const cta = fin ? 'Review' : d ? 'Continue' : 'Start';
      return `
          <li class="rm-step is-${state} reveal" id="step-${i + 1}" style="--d:${i}" data-c="${t.slug}"${here ? ' aria-current="step"' : ''}>
            <span class="rm-node" aria-hidden="true">${fin ? ic('check') : i + 1}</span>
            <article class="rm-mod">
              <div class="rm-mod-head">
                <a class="rm-art" href="?t=${t.slug}" tabindex="-1" aria-hidden="true">${V.courseArt(t.slug)}</a>
                <div class="rm-mod-body">
                  <p class="rm-kicker">Module ${i + 1}${here ? '<b>You are here</b>' : ''}${fin ? '<em class="ok">Completed</em>' : ''}${before ? '<em>Optional refresher</em>' : ''}${t.status ? '<em>In progress</em>' : ''}</p>
                  <h3><a href="?t=${t.slug}">${esc(t.name)}</a></h3>
                  <p class="ar" dir="rtl" lang="ar">${esc(t.ar)}</p>
                  <p class="rm-blurb">${esc(t.blurb)}</p>
                  <ul class="rm-chips">
                    <li data-level-box hidden>${ic('gauge')}<span data-level="${t.slug}"></span></li>
                    <li>${ic('notes')}${t.count} notes</li>
                    <li>${ic('layers')}${plural(tops.length, 'topic')}</li>
                  </ul>
                </div>
              </div>
              <div class="rm-mod-foot">
                <div class="rm-prog"><span class="pbar"><i style="--w:${p}%"></i></span><small><b>${p}%</b> · ${d} of ${t.count} notes read</small></div>
                <button class="btn rm-toggle" type="button" aria-expanded="${here}" aria-controls="mod-${i + 1}">${ic('chev', 'i rm-chev')}<span>${here ? 'Hide' : 'Show'} contents</span></button>
                <a class="btn${here ? ' primary' : ''} rm-go" href="${noteHref(t, next.path)}" title="${esc(nameOf(next))}">${cta}${ic('chev', 'i go-r')}</a>
              </div>
              <div class="rm-mod-list" id="mod-${i + 1}"${here ? '' : ' hidden'}>
                <ol class="rt-list">${topicRows(t)}</ol>
              </div>
            </article>
          </li>`;
    };
    let k = tracks.length;
    const extra = [];
    if (nLabs) {
      k += 1;
      // every lab, grouped by category, so the module grows with the labs
      const cats = LABS.categories.filter((c) => LABS.labs.some((l) => l.category === c.id));
      const newest = [...LABS.labs].sort((a, b) => (b.added || '').localeCompare(a.added || ''));
      const nextLab = LABS.labs.find((l) => labPct(l) > 0 && labPct(l) < 100) || LABS.labs.find((l) => labPct(l) === 0) || newest[0];
      const lp = Math.round((labsDone / nLabs) * 100);
      extra.push(`
          <li class="rm-step rm-labs is-${labsDone >= nLabs ? 'done' : labsHere ? 'here' : 'next'} reveal" id="step-labs" style="--d:${k}" data-c="labs"${labsHere ? ' aria-current="step"' : ''}>
            <span class="rm-node" aria-hidden="true">${labsDone >= nLabs ? ic('check') : ic('flask')}</span>
            <article class="rm-mod rm-mod-plain">
              <div class="rm-iv-row">
                <span class="rm-iv-ico">${ic('flask')}</span>
                <div class="rm-mod-body">
                  <p class="rm-kicker">Module ${k}${labsHere ? '<b>You are here</b>' : ''}${labsDone >= nLabs ? '<em class="ok">Completed</em>' : ''}<em>Open any time</em></p>
                  <h3><a href="labs/">Hands-on Labs</a></h3>
                  <p class="rm-blurb">Put the courses into practice on your own virtual machines: build the SOC stack, run real attacks against it, then catch them in the logs. Each lab lists the notes to read first, so you can open one as soon as you reach its topic.</p>
                  <ul class="rm-chips">
                    <li>${ic('flask')}${plural(nLabs, 'lab')}</li>
                    <li>${ic('route')}${plural(LABS.stages.length, 'stage')}</li>
                  </ul>
                </div>
              </div>
              <div class="rm-mod-foot">
                <div class="rm-prog"><span class="pbar"><i style="--w:${lp}%"></i></span><small><b>${lp}%</b> · ${labsDone} of ${plural(nLabs, 'lab')} completed</small></div>
                <button class="btn rm-toggle" type="button" aria-expanded="${labsHere}" aria-controls="mod-labs">${ic('chev', 'i rm-chev')}<span>${labsHere ? 'Hide' : 'Show'} contents</span></button>
                <a class="btn${labsHere ? ' primary' : ''} rm-go" href="labs/${esc(nextLab.slug)}/" title="${esc(nextLab.title)}">${labPct(nextLab) ? 'Continue' : 'Start'} a lab${ic('chev', 'i go-r')}</a>
              </div>
              <div class="rm-mod-list" id="mod-labs"${labsHere ? '' : ' hidden'}>
                ${cats.map((c) => `
                <p class="rt-cat">${ic(c.icon || 'flask')}<a href="labs/#${esc(c.id)}">Stage ${c.stage} · ${esc(c.name)}</a></p>
                <ol class="rt-list">${LABS.labs.filter((l) => l.category === c.id).map(labRow).join('')}</ol>`).join('')}
                <a class="rt-all" href="labs/">See the whole labs path${ic('chev', 'i go-r')}</a>
              </div>
            </article>
          </li>`);
    }
    k += 1;
    extra.push(`
          <li class="rm-step rm-iv is-${cur < 0 && !labsHere ? 'here' : 'next'} reveal" id="step-iv" style="--d:${k}"${cur < 0 && !labsHere ? ' aria-current="step"' : ''}>
            <span class="rm-node" aria-hidden="true">${ic('qa')}</span>
            <article class="rm-mod rm-mod-plain">
              <div class="rm-iv-row">
                <span class="rm-iv-ico">${ic('qa')}</span>
                <div class="rm-mod-body">
                  <p class="rm-kicker">Module ${k} · Final module</p>
                  <h3><a href="?interview">Interview practice</a></h3>
                  <p class="rm-blurb">SOC Analyst interview questions with model answers, in Arabic and English. Practise them one by one, then run a mock interview.</p>
                </div>
              </div>
              <div class="rm-mod-foot">
                <div class="rm-prog"><span class="pbar"><i id="rm-iv-bar" style="--w:0%"></i></span><small id="rm-iv-n">${ivSeen.size} practised</small></div>
                <a class="btn" href="?interview">Browse the questions</a>
                <a class="btn rm-go" href="?interview&amp;mock">Mock interview${ic('chev', 'i go-r')}</a>
              </div>
            </article>
          </li>`);
    // the path at a glance: one stop per course, the labs, then the interview, each with its progress
    const stops = tracks.map((t, i) => {
      const d = readCount(t);
      return { href: `#step-${i + 1}`, c: t.slug, label: t.name, sub: `${d}/${t.count} notes`, p: Math.round((d / t.count) * 100), done: d >= t.count, here: i === cur, num: i + 1 };
    });
    if (nLabs) stops.push({ href: '#step-labs', c: 'labs', label: 'Hands-on Labs', sub: `${labsDone}/${plural(nLabs, 'lab')}`, p: Math.round((labsDone / nLabs) * 100), done: labsDone >= nLabs, here: labsHere, icon: 'flask' });
    stops.push({ href: '#step-iv', label: 'Interview practice', sub: 'Final module', p: 0, icon: 'qa', here: cur < 0 && !labsHere });
    const hereStop = stops.findIndex((x) => x.here);

    main.innerHTML = `
    <div class="page roadmap-page">
${trail([], 'Roadmap')}
      <header class="rp-hero reveal">
        <div class="rp-top">
          <div class="rp-main">
            <p class="rp-eyebrow">${ic('route')}Learning path</p>
            <h1>SOC Analyst Roadmap</h1>
            <p class="rp-lead">From zero to job-ready as a SOC analyst, free: ${tracks.length} courses in reading order${nLabs ? ', hands-on labs to practise what they teach' : ''}, then interview practice. Start where your knowledge ends, and pick up where you stopped.</p>
            <ul class="rp-meta">
              <li data-level-box hidden>${ic('gauge')}<span data-level-path></span></li>
              <li>${ic('layers')}${plural(nMods, 'module')}</li>
              <li>${ic('notes')}${total} notes</li>
              ${nLabs ? `<li>${ic('flask')}${plural(nLabs, 'lab')}</li>` : ''}
              <li data-iv-count hidden>${ic('qa')}<span></span></li>
            </ul>
          </div>
          <aside class="rp-card" aria-label="Your progress on the path">
            <div class="rp-ring" style="--p:${pct}"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="52" class="fg" pathLength="100"/></svg><span><b>${pct}%</b><small>complete</small></span></div>
            <ul class="rp-counts">
              <li><span>Notes read</span><b>${readTotal}<small> / ${total}</small></b></li>
              ${nLabs ? `<li><span>Labs completed</span><b>${labsDone}<small> / ${nLabs}</small></b></li>` : ''}
            </ul>
            ${nextNote ? `<a class="btn primary rp-go" href="${noteHref(curT, nextNote.path)}" title="${esc(nameOf(nextNote))}">${readTotal ? 'Continue the path' : 'Start the path'}${ic('chev', 'i go-r')}</a>` : `<a class="btn primary rp-go" href="?interview&amp;mock">Start a mock interview${ic('chev', 'i go-r')}</a>`}
          </aside>
        </div>
        <nav class="rm-journey" aria-label="The path at a glance">
          <ol style="--n:${stops.length}">${stops.map((x) => `
            <li class="rj-stop${x.done ? ' done' : ''}${x.here ? ' here' : ''}"${x.c ? ` data-c="${x.c}"` : ''}>
              <a href="${x.href}"${x.here ? ' aria-current="step"' : ''} aria-label="${esc(`${x.label}, ${x.here ? 'you are here' : x.sub}`)}">
                <span class="rj-dot" style="--p:${x.p}">${x.done ? ic('check') : x.icon ? ic(x.icon) : x.num}</span>
                <span class="rj-text"><b>${esc(x.label)}</b><small>${x.here ? 'You are here' : esc(x.sub)}</small></span>
              </a>
            </li>`).join('')}
          </ol>
          ${hereStop >= 0 ? `<p class="rj-cap">You are here: module ${hereStop + 1} of ${stops.length}, <b>${esc(stops[hereStop].label)}</b></p>` : ''}
        </nav>
      </header>
      ${startBox()}
      <section class="rp-content" aria-labelledby="rpc-h">
        <div class="rp-content-head reveal"><h2 id="rpc-h">Path content</h2><button class="rp-all" type="button" data-expand-all>Expand all</button></div>
        <ol class="rm-path" aria-label="Modules of the path">
          ${tracks.map(mod).join('')}${extra.join('')}
        </ol>
      </section>
      <section class="rm-how reveal" aria-labelledby="how-h">
        <h2 id="how-h">How the path works</h2>
        <ol>
          <li><span class="rh-ico">${ic('book')}</span><b>Read the notes in order</b><p>The notes explain each topic with interactive diagrams, in Arabic with English terms or in English only. Mark each note as read when you finish it.</p></li>
          <li><span class="rh-ico">${ic('flask')}</span><b>Practise in the labs</b><p>The labs have a module of their own. Each one lists the notes to read first, so open it when you reach its topic, then build it on your own virtual machines step by step.</p></li>
          <li><span class="rh-ico">${ic('qa')}</span><b>Prepare for the interview</b><p>Practise SOC Analyst interview questions with model answers, then run a mock interview.</p></li>
          <li><span class="rh-ico">${ic('check')}</span><b>Track your progress</b><p>This page shows how far you are in every module. Back up your progress to keep it or move it to another device.</p></li>
        </ol>
      </section>
      ${backupBox()}
    </div>`;
    V.enhance(main);
    wireStart(main);
    // a module's contents open and close; "Expand all" opens every one (or closes them all)
    const toggles = [...main.querySelectorAll('.rm-toggle')];
    const setOpen = (b, o) => { b.setAttribute('aria-expanded', String(o)); b.querySelector('span').textContent = `${o ? 'Hide' : 'Show'} contents`; main.querySelector(`#${b.getAttribute('aria-controls')}`).hidden = !o; };
    const allBtn = main.querySelector('[data-expand-all]');
    const syncAll = () => { allBtn.textContent = toggles.every((b) => b.getAttribute('aria-expanded') === 'true') ? 'Collapse all' : 'Expand all'; };
    toggles.forEach((b) => b.addEventListener('click', () => { setOpen(b, b.getAttribute('aria-expanded') !== 'true'); syncAll(); }));
    allBtn.addEventListener('click', () => { const o = allBtn.textContent === 'Expand all'; toggles.forEach((b) => setOpen(b, o)); syncAll(); });
    syncAll();
    // the path's level: from its first course's level to its last one's
    loadLessons().then(() => {
      main.querySelectorAll('[data-level]').forEach((el) => { const lv = courseLevel(trackBy(el.dataset.level)); el.closest('[data-level-box]').hidden = !lv; el.textContent = lv; });
      const lv = tracks.map(courseLevel).filter(Boolean).flatMap((x) => x.split(' to '));
      const box = main.querySelector('[data-level-path]');
      if (box && lv.length) { const a = lv[0], b = lv[lv.length - 1]; box.textContent = a === b ? a : `${a} to ${b}`; box.closest('[data-level-box]').hidden = false; }
    });
    const ivFill = (n) => {
      const el = main.querySelector('#rm-iv-n'); if (!el) return;
      const d = IV.questions.filter((q) => ivSeen.has(q.id)).length;
      el.innerHTML = `<b>${Math.round((d / n) * 100)}%</b> · ${d} of ${n} questions practised`;
      main.querySelector('#rm-iv-bar').style.setProperty('--w', `${Math.round((d / n) * 100)}%`);
      const c = main.querySelector('[data-iv-count]');
      if (c) { c.querySelector('span').textContent = `${n} interview questions`; c.hidden = false; }
    };
    if (IV) ivFill(IV.questions.length); else loadIvCore().then(() => ivFill(IV.questions.length)).catch(() => {});
    if (location.hash) setTimeout(() => scrollToHash(location.hash), 60); else scrollTo(0, 0);
  }

  /* ---------- starred ---------- */
  const STAR_KIND = { note: ['notes', 'Note'], sec: ['log', 'Section'], dg: ['diagram', 'Diagram'] };
  // rows for a list of stars; ones whose note no longer exists are left out
  const starList = (list) => `
        <ul class="star-list">${list.filter((e) => trackBy(e.t) && flatNotes(trackBy(e.t)).some((x) => x.path === e.n)).map((e, i) => {
          const t = trackBy(e.t), note = flatNotes(t).find((x) => x.path === e.n);
          const [icon, word] = STAR_KIND[e.kind] || STAR_KIND.note;
          const title = e.kind === 'dg' ? `Diagram: ${starTitle(e)}` : starTitle(e);
          return `
          <li class="reveal" style="--d:${i % 6}" data-c="${t.slug}">
            <a href="${starHref(e)}">
              <span class="sl-ico">${ic(icon)}</span>
              <span class="sl-text"><b dir="auto">${esc(title)}</b><small>${word} · ${esc(t.name)}${e.kind === 'note' ? (note.section ? ` / ${esc(note.section)}` : '') : ` / ${esc(note.title)}`}</small></span>
              <span class="sl-go" aria-hidden="true">${ic('chev')}</span>
            </a>
            ${starBtn(e, 'star-row')}
          </li>`; }).join('')}
        </ul>`;
  let starFilter = '';
  // one lab as a card: cover, difficulty (and its category, where the page doesn't group by category), summary, tools,
  // and the reader's progress once they started it
  function labCard(l, k, withCat) {
    const pct = labPct(l), cat = labCat(l);
    return `
        <a class="lab-card reveal" style="--d:${Math.min(k, 6)}" href="labs/${esc(l.slug)}/">
          <span class="lab-card-shot">${l.cover ? `<img src="${esc(l.cover)}" alt="" loading="lazy" decoding="async">` : ''}</span>
          <span class="lab-card-body">
            <span class="lab-card-meta"><span>${ic('gauge')}${esc(l.difficulty)}</span>${withCat === true ? `<span>${ic(cat.icon || 'flask')}${cat.stage ? `Stage ${cat.stage} · ` : ''}${esc(cat.name)}</span>` : ''}${l.type ? `<span>${ic(l.type === 'Build' ? 'tools' : 'search')}${esc(l.type)}</span>` : ''}${l.siem ? siemBadge(l.siem) : ''}</span>
            <strong>${esc(l.title)}</strong>
            <span class="lab-card-sum">${esc(l.summary)}</span>
            ${pct ? `<span class="lab-card-foot"><span>${pct >= 100 ? `${ic('check')}Completed` : 'Your progress'}</span><span class="lab-card-prog" role="img" aria-label="${pct}% done"><i style="width:${pct}%"></i></span><span class="lab-card-pct">${pct}%</span></span>` : ''}
            <span class="lab-card-tools">${(l.tools || []).map((x) => `<span>${esc(x)}</span>`).join('')}</span>
          </span>
          <span class="lab-card-go" aria-hidden="true">${ic('arrow')}</span>
        </a>`;
  }

  /* ---------- what's new: the newest notes and the latest edits, from the course repos' history ---------- */
  function renderNew() {
    setTitle("What's new");
    const all = DATA.tracks.flatMap((t) => flatNotes(t).map((n) => ({ t, n })));
    const dated = all.filter((x) => x.n.updated);
    const added = [...dated].sort((a, b) => (b.n.added || '').localeCompare(a.n.added || '') || nameOf(a.n).localeCompare(nameOf(b.n))).slice(0, 12);
    const shown = new Set(added.map((x) => x.n));
    const edited = [...dated].filter((x) => !shown.has(x.n) && x.n.updated !== x.n.added)
      .sort((a, b) => b.n.updated.localeCompare(a.n.updated) || nameOf(a.n).localeCompare(nameOf(b.n))).slice(0, 12);
    const last = dated.map((x) => x.n.updated).sort().pop();
    const row = ({ t, n }, d, k) => `
        <li class="reveal" style="--d:${Math.min(k, 8)}"><a class="wn-row" data-c="${t.slug}" href="${noteHref(t, n.path)}">
          <time datetime="${d}">${fmtDate(d)}</time>
          <span class="wn-text"><b dir="auto">${esc(nameOf(n))}</b><small>${esc(t.name)} · ${esc(n.section)}</small></span>
          ${ic('chev', 'i wn-go')}
        </a></li>`;
    main.innerHTML = `
    <div class="page new-page">
${trail([], "What's new")}
      <header class="cp-head reveal">
        <div class="cp-text">
          <h1>What's new</h1>
          <p>The newest notes and the latest edits, taken from each course's history on GitHub. The site updates itself within minutes of every change.</p>
        </div>
        <div class="ch-stats cp-stats">
          <div><b data-count="${all.length}">${all.length}</b><span>Notes</span></div>
          ${LABS.labs.length ? `<div><b data-count="${LABS.labs.length}">${LABS.labs.length}</b><span>${LABS.labs.length === 1 ? 'Lab' : 'Labs'}</span></div>` : ''}
          ${last ? `<div><b class="wn-last">${fmtDate(last)}</b><span>Last update</span></div>` : ''}
        </div>
      </header>
      ${LABS.labs.length ? `
      <section class="wn-sec"><h2 class="reveal">${ic('flask')}New labs</h2><ul class="wn-list">${[...LABS.labs].sort((a, b) => (b.added || '').localeCompare(a.added || '')).map((l, k) => `
        <li class="reveal" style="--d:${Math.min(k, 8)}"><a class="wn-row" href="labs/${esc(l.slug)}/">
          ${l.added ? `<time datetime="${esc(l.added)}">${fmtDate(l.added)}</time>` : '<span></span>'}
          <span class="wn-text"><b>${esc(l.title)}</b><small>Lab · ${esc(labCat(l).name)} · ${esc(l.difficulty)}</small></span>
          ${ic('chev', 'i wn-go')}
        </a></li>`).join('')}</ul></section>` : ''}
      ${dated.length ? `
      <section class="wn-sec"><h2 class="reveal">${ic('spark')}Newest notes</h2><ul class="wn-list">${added.map((x, k) => row(x, x.n.added || x.n.updated, k)).join('')}</ul></section>
      ${edited.length ? `<section class="wn-sec"><h2 class="reveal">${ic('pen')}Recently updated</h2><ul class="wn-list">${edited.map((x, k) => row(x, x.n.updated, k)).join('')}</ul></section>` : ''}` : `
      <div class="state"><h1>No dates yet</h1><p>The dates appear after the next site update.</p></div>`}
    </div>`;
    V.enhance(main);
    scrollTo(0, 0);
  }

  /* ---------- write-ups: investigations and labs, each a Markdown file in writeups/ ---------- */
  // data/writeups.json: {"writeups": [{"slug", "title", "date": "YYYY-MM-DD", "summary", "tags": [...], "file": "writeups/<slug>.md"}]}
  async function renderWriteups() {
    const p = qp(), one = p.get('writeups');
    const w = one && WRITEUPS.find((x) => x.slug === one);
    if (!w) {
      setTitle('Write-ups');
      main.innerHTML = `
      <div class="page wu-page">
${trail([], 'Write-ups')}
        <header class="cp-head reveal"><div class="cp-text"><h1>Write-ups</h1>
          <p>Investigations and hands-on labs, written up the way a SOC analyst reports them: the evidence, what it shows, and how the attack was stopped.</p></div></header>
        ${WRITEUPS.length ? `<div class="wu-grid">${WRITEUPS.map((x, k) => `
          <a class="panel reveal wu-card" style="--d:${Math.min(k, 6)}" href="?writeups=${encodeURIComponent(x.slug)}">
            ${x.date ? `<time datetime="${esc(x.date)}">${fmtDate(x.date)}</time>` : ''}
            <h2>${esc(x.title)}</h2>
            ${x.summary ? `<p>${esc(x.summary)}</p>` : ''}
            ${(x.tags || []).length ? `<ul class="chips sm">${x.tags.map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
          </a>`).join('')}</div>` : `<div class="state"><h1>The first write-ups are on the way</h1><p>Meanwhile, <a href="?courses">the notes</a> cover the theory behind every lab.</p></div>`}
      </div>`;
      V.enhance(main);
      scrollTo(0, 0);
      return;
    }
    setTitle(w.title);
    main.innerHTML = `
    <div class="page wu-page">
${trail([{ href: '?writeups', label: 'Write-ups' }], esc(w.title))}
      <article class="note wu-note">
        <header class="note-head"><h1>${esc(w.title)}</h1>
          <div class="meta">${w.date ? `<span><time datetime="${esc(w.date)}">${fmtDate(w.date)}</time></span>` : ''}${(w.tags || []).map((g) => `<span>${esc(g)}</span>`).join('')}</div>
        </header>
        <div class="prose" id="wu-prose"><div class="skeleton" role="status" aria-label="Loading the write-up"><i></i><i></i><i></i></div></div>
      </article>
    </div>`;
    scrollTo(0, 0);
    const box = document.getElementById('wu-prose');
    try {
      const r = await fetch(w.file || `writeups/${w.slug}.md`);
      if (!r.ok) throw new Error(r.status);
      const md = await r.text();
      if (qp().get('writeups') !== one) return;
      box.innerHTML = DOMPurify.sanitize(marked.parse(md, { gfm: true, headerIds: false, mangle: false }));
      box.setAttribute('dir', 'auto');
    } catch (e) {
      box.innerHTML = '<div class="state"><h1>This write-up didn\'t load</h1><p>Check your connection and reload the page.</p></div>';
    }
  }

  /* ---------- labs: hands-on build guides, each a page of its own at labs/<slug>/ ---------- */
  // tools/labs.mjs turns labs/<slug>/lab.md into that page's lab markup; the site shows the same markup,
  // taken from the page itself on a first visit or fetched once when the reader comes from another page.
  const STATIC_LAB = (() => { const a = main.querySelector('article.lab'); return a ? { slug: a.dataset.lab, html: a.outerHTML } : null; })();
  const labCache = new Map();
  if (STATIC_LAB) labCache.set(STATIC_LAB.slug, STATIC_LAB.html);
  const labDone = (slug) => new Set(store.get(`lab:${slug}`, []));
  const plural = (n, w, ws) => `${n} ${n === 1 ? w : ws || `${w}s`}`;
  let labFilter = '';

  // a lab's SIEM as a small badge: Wazuh, Splunk, both, or No SIEM
  const SIEM_CLS = { Wazuh: 'wz', Splunk: 'sp', 'Wazuh + Splunk': 'both', 'No SIEM': 'none' };
  const siemBadge = (x) => `<span class="siem-b ${SIEM_CLS[x] || 'none'}">${esc(x)}</span>`;
  // old addresses of the Labs page's sections, from before the path had stages
  const LAB_HASH_ALIAS = { '#soc-lab': '#build' };

  // the Labs page: one learning path in seven stages (stage 3 is three tracks side by side), every lab of the
  // path in order; published labs open, the rest show as coming soon
  function renderLabs() {
    setTitle('Labs');
    const byTitle = new Map(LABS.labs.map((l) => [l.title, l]));
    const entries = (id) => LABS.path.filter((x) => x.stage === id).map((x) => ({ ...x, lab: x.slug ? LABS.labs.find((l) => l.slug === x.slug) : byTitle.get(x.title) }));
    const stageIds = (st) => (st.tracks ? st.tracks.map((t) => t.id) : [st.id]);
    const liveIn = (st) => stageIds(st).some((id) => entries(id).some((e) => e.lab));
    const done = LABS.labs.filter((l) => labPct(l) >= 100).length;
    const ordered = LABS.path.map((x) => byTitle.get(x.title)).filter(Boolean);
    const next = ordered.find((l) => labPct(l) > 0 && labPct(l) < 100) || ordered.find((l) => labPct(l) < 100);
    const pct = LABS.labs.length ? Math.round((done / LABS.labs.length) * 100) : 0;
    const filt = (e) => ` data-siem="${esc(e.siem)}"`;
    // each stage and track has its own colour; each lab's art shows its main tool
    const HUE = { foundations: 188, build: 228, 'windows-ad': 262, network: 24, web: 152, intel: 326, detection: 42, ir: 356, capstone: 214, tracks: 228 };
    const TOOL_ICON = { 'Linux shell': 'term', 'Event Viewer': 'log', Wireshark: 'net', Wazuh: 'shield', Splunk: 'search', 'Wazuh + Splunk': 'layers', Thunderbird: 'mail', oletools: 'notes', VirusTotal: 'globe', YARA: 'bug', Hayabusa: 'log', 'Volatility 3': 'monitor' };
    const art = (e) => `<span class="lm-art" aria-hidden="true">${ic(TOOL_ICON[e.tool] || 'flask')}<i>${esc(e.tool)}</i></span>`;
    // one lab on the map: published ones open; the rest are locked until they are published
    const tile = (e) => {
      const tags = `<span class="lm-tags">${siemBadge(e.siem)}<span class="lm-type">${ic(e.type === 'Build' ? 'tools' : 'search')}${esc(e.type)}</span></span>`;
      if (e.lab) {
        const l = e.lab, p = labPct(l), fin = p >= 100;
        return `<li${filt(e)}><a class="lm-tile is-live${fin ? ' done' : ''}" href="labs/${esc(l.slug)}/">${art(e)}
              <span class="lm-body"><b>${esc(l.title)}</b>${tags}</span>
              <span class="lm-state${fin ? ' ok' : p ? ' prog' : ''}"${p && !fin ? ` style="--p:${p}"` : ''} title="${fin ? 'Completed' : p ? `${p}% done` : 'Open the lab'}">${fin ? ic('check') : p ? `<small>${p}%</small>` : ic('arrow')}</span>
            </a></li>`;
      }
      return `<li${filt(e)}><div class="lm-tile is-soon">${art(e)}
              <span class="lm-body"><b>${esc(e.title)}</b>${tags}</span>
              <span class="lm-state lock">${ic('lock')}<small>Coming soon</small></span>
            </div></li>`;
    };
    const head = (x, kicker, small) => `
            <header class="lm-head${small ? ' small' : ''}">
              <span class="lm-head-ico">${ic(x.icon || 'flask')}</span>
              <p class="lm-kicker">${kicker}</p>
              <h${small ? 3 : 2} id="${esc(x.id)}-h">${esc(x.name)}</h${small ? 3 : 2}>
              <p>${esc(x.blurb)}</p>
            </header>`;
    const stageBlock = (st) => `
        <li class="lm-stage${st.tracks ? ' lm-split' : ''}${liveIn(st) ? ' has-live' : ''}" id="${esc(st.id)}" style="--h:${HUE[st.id] || 228}" aria-labelledby="${esc(st.id)}-h">
          ${head(st, `<b>Stage ${st.n}</b><span>${esc(st.level)}</span>${st.tracks ? '<em>Any order</em>' : ''}`)}
          ${st.tracks ? `<div class="lm-branches">${st.tracks.map((t) => `
            <section class="lm-track" id="${esc(t.id)}" style="--h:${HUE[t.id] || 228}" aria-labelledby="${esc(t.id)}-h">
              ${head(t, '<b>Track</b>', true)}
              <ul class="lm-tiles">${entries(t.id).map(tile).join('')}</ul>
              <span class="lm-tail" aria-hidden="true"></span>
            </section>`).join('')}
          </div>` : `<ul class="lm-tiles">${entries(st.id).map(tile).join('')}</ul>`}
        </li>`;
    main.innerHTML = `
    <div class="page labs-page">
${trail([], 'Labs')}
      <header class="lp-hero reveal">
        <div class="lp-hero-text">
          <p class="lp-eyebrow">${ic('route')}Learning path</p>
          <h1>SOC Analyst Labs</h1>
          <p>One path of hands-on labs, from reading your first log line to running a full intrusion investigation. Each stage builds on the one before it, and every lab ends with evidence you found yourself.</p>
          <ul class="lp-goal">
            <li>${ic('check')}Zero experience to SOC Tier 1</li>
            <li>${ic('shield')}Defensive: you are the analyst</li>
            <li>${ic('layers')}Wazuh and Splunk</li>
            <li>${ic('monitor')}Runs on a normal laptop</li>
          </ul>
        </div>
        <div class="lp-prog-card">
          <p class="lp-prog-label">Your progress</p>
          <div class="lp-prog-row"><b>${pct}%</b><span class="pbar"><i style="--w:${pct}%"></i></span></div>
          <p class="lp-prog-sub">${done} of ${plural(LABS.labs.length, 'published lab')} completed</p>
          ${next ? `<a class="btn primary" href="labs/${esc(next.slug)}/">${labPct(next) ? 'Continue' : 'Start'}: ${esc(next.title)}${ic('chev', 'i go-r')}</a>` : ''}
          <p class="fine">Saved in this browser only.</p>
        </div>
      </header>
      <nav class="lp-steps reveal" aria-label="Stages of the path"><ol>
        ${LABS.stages.map((st) => `<li class="${liveIn(st) ? 'has-live' : ''}"><a href="labs/#${esc(st.id)}"><span class="lp-step-n">${st.n}</span><span class="lp-step-name">${esc(st.name)}${st.tracks ? `<small>${st.tracks.length} tracks</small>` : `<small>${esc(st.level)}</small>`}</span></a></li>`).join('')}
      </ol></nav>
      <div class="lp-bar reveal">
        <div class="cert-tabs lp-filter" role="group" aria-label="Show labs by SIEM">
          ${['All labs', 'Wazuh', 'Splunk', 'No SIEM'].map((x) => `<button type="button" data-siem="${x === 'All labs' ? '' : esc(x)}" aria-pressed="${(labFilter || 'All labs') === x}">${esc(x)}</button>`).join('')}
        </div>
        <dl class="lp-legend">
          <div>${ic('search')}<dt>Investigate</dt><dd>work from provided evidence</dd></div>
          <div>${ic('tools')}<dt>Build</dt><dd>set up and test on your own VMs</dd></div>
        </dl>
      </div>
      <div class="lm-canvas">
        <ol class="lm-flow">
          ${LABS.stages.map(stageBlock).join('')}
          <li class="lm-stage lm-end"><div class="lm-finish">${ic('award')}<div><h2>Job-ready SOC Tier 1</h2><p>Triage alerts, investigate endpoints, network and web, enrich indicators and write the report.</p></div></div></li>
        </ol>
      </div>
      <p class="lp-note">${ic('c_info')}New labs are published here as they are finished. Lab names and order can still change before a lab goes live.</p>
    </div>`;
    const apply = () => {
      main.querySelectorAll('.lp-filter button').forEach((x) => x.setAttribute('aria-pressed', String((x.dataset.siem || '') === labFilter)));
      main.querySelectorAll('.lm-flow [data-siem]').forEach((el) => {
        const v = el.dataset.siem;
        el.classList.toggle('lp-dim', !!labFilter && !(v === labFilter || (v === 'Wazuh + Splunk' && labFilter !== 'No SIEM')));
      });
    };
    main.querySelectorAll('.lp-filter button').forEach((b) => b.addEventListener('click', () => { labFilter = b.dataset.siem; apply(); }));
    apply();
    V.enhance(main);
    const h = LAB_HASH_ALIAS[location.hash] || location.hash;
    if (h) setTimeout(() => scrollToHash(h), 60); else scrollTo(0, 0);
  }

  async function renderLab(slug) {
    const lab = LABS.labs.find((l) => l.slug === slug);
    if (!lab) return renderMissing();
    setTitle(lab.title);
    let html = labCache.get(slug);
    if (!html) {
      main.innerHTML = `<div class="page lab-page"><div class="skeleton" role="status" aria-label="Loading the lab"><i></i><i></i><i></i></div></div>`;
      scrollTo(0, 0);
      try {
        const r = await fetch(`labs/${slug}/`);
        if (!r.ok) throw new Error(r.status);
        const a = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('article.lab');
        if (!a) throw new Error('no lab');
        html = a.outerHTML; labCache.set(slug, html);
      } catch (e) {
        if (qp().get('labs') !== slug) return;
        main.innerHTML = '<div class="page"><div class="state"><h1>This lab didn\'t load</h1><p>Check your connection and reload the page.</p></div></div>';
        return;
      }
      if (qp().get('labs') !== slug) return;
    }
    main.innerHTML = `<div class="page lab-page">${html}</div>`;
    labEnhance(main.querySelector('article.lab'), lab);
    if (location.hash) setTimeout(() => scrollToHash(location.hash), 60); else scrollTo(0, 0);
  }

  function labEnhance(art, lab) {
    const slug = lab.slug;
    // "Read first": the theory notes behind the lab, ticked when read, at the top of the lab
    const rel = (lab.related || []).map((r) => ({ ...r, t: trackBy(r.t), path: BYSLUG.get(`${r.t}|${r.slug}`) })).filter((r) => r.t && r.path);
    const hero = art.querySelector('.lab-hero');
    if (rel.length && hero && !hero.querySelector('.lab-prep')) {
      const rd = rel.filter((r) => isRead(r.t, r.path)).length;
      const by = hero.querySelector('.lab-by');
      const html = `
        <div class="lab-prep${rd === rel.length ? ' all-read' : ''}">
          <p class="lab-prep-h">${ic('book')}<b>Read first</b><small>${rd === rel.length ? 'You read all of them' : `${rd} of ${rel.length} read`}</small></p>
          <ul>${rel.map((r) => { const on = isRead(r.t, r.path); return `<li><a href="${noteHref(r.t, r.path)}" data-c="${r.t.slug}"${on ? ' class="read"' : ''}>${ic(on ? 'check' : 'notes')}<span>${esc(r.title)}</span><small>${esc(r.t.name)}</small></a></li>`; }).join('')}</ul>
        </div>`;
      if (by) by.insertAdjacentHTML('beforebegin', html); else hero.insertAdjacentHTML('beforeend', html);
    }
    const tasks = [...art.querySelectorAll('.lab-task')];
    const bar = art.querySelector('.lab-progress');
    // tasks the reader marked as done, kept in this browser
    const done = labDone(slug);
    const sync = () => {
      store.set(`lab:${slug}`, [...done]);
      tasks.forEach((t) => {
        const on = done.has(t.id);
        t.classList.toggle('is-done', on);
        const b = t.querySelector('.lab-done');
        if (b) { b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Done' : 'Mark as done'; }
        const a = art.querySelector(`.lab-toc a[data-task="${t.id}"]`);
        if (a) a.classList.toggle('done', on);
      });
      const n = tasks.filter((t) => done.has(t.id)).length;
      bar.hidden = false;
      bar.querySelector('[data-done]').textContent = n;
      bar.querySelector('i').style.width = `${tasks.length ? (n / tasks.length) * 100 : 0}%`;
      bar.classList.toggle('complete', n === tasks.length);
    };
    tasks.forEach((t) => {
      const head = t.querySelector('.lab-task-head');
      head.insertAdjacentHTML('beforeend', `<button type="button" class="lab-done" aria-pressed="false" aria-label="Mark task ${t.id.replace('task-', '')} as done">${ic('check')}<span>Mark as done</span></button>`);
      head.querySelector('.lab-done').addEventListener('click', () => { if (done.has(t.id)) done.delete(t.id); else done.add(t.id); sync(); });
    });
    sync();
    // the checklist at the end: real checkboxes, remembered too
    const boxes = [...art.querySelectorAll('.lab-check input[type="checkbox"]')];
    const ticked = new Set(store.get(`labchk:${slug}`, []));
    boxes.forEach((b, i) => {
      b.disabled = false; b.checked = ticked.has(i);
      b.addEventListener('change', () => { if (b.checked) ticked.add(i); else ticked.delete(i); store.set(`labchk:${slug}`, [...ticked]); });
    });
    // the reader's own IPs: typed once, they replace <WAZUH_SERVER_IP> and the others in every command and step
    const ipBox = art.querySelector('.lab-callout.ip');
    const ipKeys = [['wazuh', 'Wazuh Server', '192.168.71.129'], ['victim', 'Victim', '192.168.71.131'], ['kali', 'Kali', '192.168.71.130']]
      .filter(([k]) => art.querySelector(`.ipv[data-ip="${k}"]:not(.lab-callout.ip .ipv)`));
    if (ipBox && ipKeys.length) {
      const IPV4 = /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/;
      const mine = store.get(`labip:${slug}`, {});
      ipBox.insertAdjacentHTML('afterend', `<div class="lab-ips"><p class="lab-ips-title">${ic('net')}Your lab IPs</p>
        <div class="lab-ips-grid">${ipKeys.map(([k, label, ex]) => `<label><span>${label}</span><input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-ip="${k}" placeholder="e.g. ${ex}" value="${esc(mine[k] || '')}" aria-describedby="lab-ips-hint"></label>`).join('')}</div>
        <p class="lab-ips-hint" id="lab-ips-hint">Kept in this browser only. Until you fill a box, the page shows the placeholder, like <code>&lt;VICTIM_IP&gt;</code>.</p></div>`);
      const apply = () => {
        ipKeys.forEach(([k]) => {
          const v = IPV4.test(mine[k] || '') ? mine[k] : '';
          art.querySelectorAll(`.ipv[data-ip="${k}"]:not(.lab-callout.ip .ipv)`).forEach((sp) => {
            if (!sp.dataset.ph) sp.dataset.ph = sp.textContent;
            sp.textContent = v || sp.dataset.ph; sp.classList.toggle('set', !!v);
          });
        });
      };
      art.querySelectorAll('.lab-ips input').forEach((inp) => inp.addEventListener('input', () => {
        const v = inp.value.trim(), ok = !v || IPV4.test(v);
        inp.setAttribute('aria-invalid', String(!ok));
        mine[inp.dataset.ip] = ok ? v : '';
        store.set(`labip:${slug}`, mine); apply();
      }));
      apply();
    }
    // the outline folds away on small screens
    const toc = art.querySelector('.lab-toc');
    const tt = toc.querySelector('.lab-toc-title');
    tt.outerHTML = `<button type="button" class="lab-toc-title" aria-expanded="false" aria-controls="lab-toc-list">${ic('c_list')}<span>Lab outline</span>${ic('chev', 'i lab-toc-chev')}</button>`;
    const list = toc.querySelector('.lab-toc-list'); list.id = 'lab-toc-list';
    toc.classList.add('folded');
    const tbtn = toc.querySelector('.lab-toc-title');
    tbtn.addEventListener('click', () => { const o = toc.classList.toggle('folded'); tbtn.setAttribute('aria-expanded', String(!o)); });
    list.addEventListener('click', (e) => { if (e.target.closest('a') && matchMedia('(max-width: 1279px)').matches) { toc.classList.add('folded'); tbtn.setAttribute('aria-expanded', 'false'); } });
    // the outline follows the reader: the task on screen is highlighted
    const links = new Map([...toc.querySelectorAll('a[href^="#"]')].map((a) => [a.getAttribute('href').slice(1), a]));
    const targets = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
    if (targets.length) {
      let cur = null, raf = 0;
      const spy = () => {
        raf = 0;
        if (!art.isConnected) return removeEventListener('scroll', onScroll);
        let pick = null;
        for (const el of targets) { if (el.getBoundingClientRect().top <= 140) pick = el; }
        const a = pick && links.get(pick.id);
        if (a === cur) return;
        if (cur) cur.classList.remove('on');
        cur = a;
        if (!a) return;
        a.classList.add('on');
        // keep the highlighted line inside the outline's own scroll box
        if (!toc.classList.contains('folded') || !matchMedia('(max-width: 1279px)').matches) {
          const tr = list.getBoundingClientRect(), r = a.getBoundingClientRect();
          if (r.top < tr.top + 24 || r.bottom > tr.bottom - 24) list.scrollTop += r.top - tr.top - tr.height / 3;
        }
      };
      const onScroll = () => { if (!raf) raf = requestAnimationFrame(spy); };
      addEventListener('scroll', onScroll, { passive: true });
      setTimeout(spy, 400);
    }
    // the lab's network diagram: drawn with Mermaid and made interactive, exactly like the notes' diagrams
    const dgs = [...art.querySelectorAll('figure.lab-dg')].filter((f) => f.querySelector('pre.mermaid') && !f.dataset.ready);
    if (dgs.length) {
      (async () => {
        let mm;
        try { if (document.fonts && document.fonts.ready) await document.fonts.ready; mm = await readyMermaid(); } catch (e) { return; }
        const mode = isDark() ? 'd' : 'l';
        for (const f of dgs) {
          if (!f.isConnected || f.dataset.ready) continue;
          // a narrow screen gets the machines stacked top to bottom instead of squeezed in a row
          const narrow = (f.clientWidth || 640) < 700;
          const key = `${mode}|${f.dataset.h}|${narrow ? 'tb' : 'lr'}`;
          try {
            let svg = svgCache.get(key);
            let src = f.querySelector('pre.mermaid').textContent;
            if (narrow) src = src.replace(/^flowchart LR/m, 'flowchart TB').replace(/direction LR/g, 'direction TB');
            if (!svg) { svg = await drawLive(mm, src, f.clientWidth || 640); svgCache.set(key, svg); }
            place(f, svg);
          } catch (e) { /* the drawing stays */ }
        }
      })();
    }
    // screenshots open full size, with the caption, and the arrows (or a swipe) go through all of them
    const figs = [...art.querySelectorAll('.lab-fig')];
    if (!figs.length) return;
    art.insertAdjacentHTML('beforeend', `<dialog class="lab-lb" aria-label="Screenshot viewer">
      <div class="lab-lb-top"><p class="lab-lb-count" aria-live="polite"></p><div class="lab-lb-tools"><a class="lab-lb-full" href="" target="_blank" rel="noopener">${ic('zoom')}Full size</a><button type="button" class="lab-lb-close" aria-label="Close">${ic('close')}</button></div></div>
      <figure><img alt=""><figcaption></figcaption></figure>
      <button type="button" class="lab-lb-nav prev" aria-label="Previous screenshot">${ic('chev')}</button>
      <button type="button" class="lab-lb-nav next" aria-label="Next screenshot">${ic('chev')}</button>
    </dialog>`);
    const lb = art.querySelector('.lab-lb'), img = lb.querySelector('img'), cap = lb.querySelector('figcaption'), count = lb.querySelector('.lab-lb-count'), full = lb.querySelector('.lab-lb-full');
    let at = 0;
    const show = (i) => {
      at = (i + figs.length) % figs.length;
      const f = figs[at], fi = f.querySelector('img');
      img.src = fi.currentSrc || fi.src; img.alt = fi.alt;
      full.href = img.src; full.setAttribute('aria-label', `Open screenshot ${at + 1} full size in a new tab`);
      img.setAttribute('width', fi.getAttribute('width') || ''); img.setAttribute('height', fi.getAttribute('height') || '');
      cap.innerHTML = f.querySelector('figcaption').innerHTML;
      count.textContent = `Screenshot ${at + 1} of ${figs.length}`;
    };
    figs.forEach((f, i) => f.querySelector('.fig-open').addEventListener('click', () => {
      show(i);
      if (lb.showModal) { lb.showModal(); document.documentElement.classList.add('lb-lock'); } else window.open(img.src, '_blank', 'noopener');
    }));
    lb.addEventListener('close', () => {
      document.documentElement.classList.remove('lb-lock');
      const f = figs[at];
      if (f && f.getBoundingClientRect().top > innerHeight) f.scrollIntoView({ block: 'center' });
      if (f) f.querySelector('.fig-open').focus({ preventScroll: true });
    });
    lb.querySelector('.lab-lb-close').addEventListener('click', () => lb.close());
    lb.querySelector('.prev').addEventListener('click', () => show(at - 1));
    lb.querySelector('.next').addEventListener('click', () => show(at + 1));
    lb.addEventListener('click', (e) => { if (e.target === lb || e.target.tagName === 'FIGURE') lb.close(); });
    lb.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') { e.preventDefault(); show(at - 1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); show(at + 1); }
    });
    let x0 = null;
    lb.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    lb.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) show(at + (dx < 0 ? 1 : -1));
    });
  }

  function renderStarred() {
    setTitle('Starred');
    if (!HEADS.size) loadHeads()?.then(() => { if (HEADS.size && qp().has('starred') && STARS.some((e) => e.kind !== 'note')) { const y = scrollY; renderStarred(); scrollTo(0, y); } });
    const live = STARS.filter((e) => trackBy(e.t) && flatNotes(trackBy(e.t)).some((x) => x.path === e.n));
    const count = (k) => live.filter((e) => e.kind === k).length;
    if (starFilter && !count(starFilter)) starFilter = '';
    const shown = live.filter((e) => !starFilter || e.kind === starFilter);
    main.innerHTML = `
    <div class="page stars-page">
${trail([], 'Starred')}
      <header class="cp-head reveal">
        <div class="cp-text">
          <h1>Starred</h1>
          <p>Everything you starred, in one place: whole notes, single sections and diagrams. Each one opens exactly where you left the star.</p>
        </div>
        <div class="ch-stats cp-stats">
          <div><b data-count="${count('note')}">${count('note')}</b><span>Notes</span></div>
          <div><b data-count="${count('sec')}">${count('sec')}</b><span>Sections</span></div>
          <div><b data-count="${count('dg')}">${count('dg')}</b><span>Diagrams</span></div>
        </div>
      </header>
      ${live.length ? `
      <div class="cert-tabs star-tabs reveal" role="group" aria-label="Show one kind of star">
        ${[['', 'All', live.length], ['note', 'Notes', count('note')], ['sec', 'Sections', count('sec')], ['dg', 'Diagrams', count('dg')]].filter(([k, , c]) => !k || c).map(([k, l, c]) => `<button type="button" data-kind="${k}" aria-pressed="${starFilter === k}">${l}<span>${c}</span></button>`).join('')}
      </div>
      ${DATA.tracks.filter((t) => shown.some((e) => e.t === t.slug)).map((t) => `
      <section class="star-group" data-c="${t.slug}">
        <h2 class="reveal"><a href="?t=${t.slug}">${esc(t.name)}</a><span>${shown.filter((e) => e.t === t.slug).length}</span></h2>
        ${starList(shown.filter((e) => e.t === t.slug))}
      </section>`).join('')}
      <p class="fine">Stars are saved in this browser only.</p>` : `
      <div class="star-empty reveal">
        <span class="se-star">${STAR_SVG}</span>
        <h2>Nothing starred yet</h2>
        <p>Star anything you want to come back to, before an interview or in the middle of an investigation.</p>
        <ul>
          <li>${ic('notes')}<span><b>A note:</b> the Star button under its title.</span></li>
          <li>${ic('log')}<span><b>A section:</b> the star beside its heading.</span></li>
          <li>${ic('diagram')}<span><b>A diagram:</b> the star in its toolbar.</span></li>
        </ul>
        <a class="btn primary" href="?courses">${ic('layers')}Browse the courses</a>
      </div>`}
    </div>`;
    V.enhance(main);
    main.querySelectorAll('.star-tabs button').forEach((b) => b.addEventListener('click', () => { starFilter = b.dataset.kind; const y = scrollY; renderStarred(); scrollTo(0, y); }));
    scrollTo(0, 0);
  }


  /* ---------- interview: questions built from the notes and from real SOC interviews ---------- */
  let IV = null, ivLevel = '', ivQuery = '', ivRevOnly = false;
  const ivOpen = new Set();
  // data/interview.json has the topics and the questions' details; each language's text is its own file,
  // so a visitor downloads only the language on screen (the other one follows quietly, for search)
  let ivCore = null;
  const ivGot = {};
  const ivLang = () => (LANG === 'en' ? 'en' : 'ar');
  const ivFetch = (lang) => ivGot[lang] || (ivGot[lang] = fetch(`data/interview.${lang}.json`, { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((m) => { IV.questions.forEach((q) => { q[lang] = m[q.id]; delete q._t; }); IV.has[lang] = true; })
    .catch((e) => { delete ivGot[lang]; throw e; }));
  const loadIvCore = () => ivCore || (ivCore = fetch('data/interview.json', { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((d) => { IV = { ...d, has: {} }; })
    .catch((e) => { ivCore = null; throw e; }));
  const loadInterview = (lang = ivLang()) => loadIvCore().then(() => ivFetch(lang)).then(() => IV);
  const ivFmt = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  const ivReview = () => new Set(store.get('iv-review', []));
  const ivSaveReview = (set) => store.set('iv-review', [...set]);
  const ivSeen = new Set(store.get('iv-seen', []));
  // the structured answer: one-line answer, table, key points (steps or cards), diagram, then the interviewer / mistake boxes
  function ivBody(q, ar, opts = {}) {
    const L = ar ? q.ar : q.en, d = ar ? ' dir="rtl" lang="ar"' : ' lang="en"', x = L.x;
    const dg = q.dg && !opts.noDiagram ? `<figure class="diagram iq-dg" dir="ltr" data-h="${h36(q.dg)}"><pre class="mermaid">${esc(q.dg)}</pre></figure>` : '';
    const tip = `<div class="iq-tip"${d}><b>${ic('user')}${ar ? 'الـ interviewer عايز يسمع إيه' : 'What the interviewer wants to hear'}</b><p>${ivFmt(L.tip)}</p></div>`;
    if (!x) return `<p${d}>${esc(L.a)}</p>${dg}${tip}`;
    let n = 0;
    const tbl = x.t ? `<div class="iqx-tbl" style="--i:${++n}"${d}><table><thead><tr>${x.t[0].map((c) => `<th>${ivFmt(c)}</th>`).join('')}</tr></thead><tbody>${x.t.slice(1).map((r) => `<tr>${r.map((c, j) => j ? `<td data-l="${esc(x.t[0][j] || '')}">${ivFmt(c)}</td>` : `<th scope="row">${ivFmt(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>` : '';
    // numbered labels ("1. SYN") read as a timeline; the rest as cards
    const isStep = (p) => /^\d+\.\s/.test(p[0]);
    const nSteps = x.p.filter(isStep).length;
    const li = (p, i, step) => `<li style="--i:${++n}">${opts.check ? `<label><input type="checkbox" data-pt="${i}"><span class="iqx-box">${ic('check')}</span>` : ''}<span class="iqx-n">${step ? p[0].match(/^\d+/)[0] : ic('chev', 'i iqx-dot')}</span><span class="iqx-c"><b>${ivFmt(step ? p[0].replace(/^\d+\.\s*/, '') : p[0])}</b><span>${ivFmt(p[1])}</span></span>${opts.check ? '</label>' : ''}</li>`;
    const group = (step) => {
      const items = x.p.map((p, i) => [p, i]).filter(([p]) => (nSteps > 1 && isStep(p)) === step);
      return items.length ? `<ol class="iqx-pts${step ? ' steps' : ''}${opts.check ? ' check' : ''}"${d}>${items.map(([p, i]) => li(p, i, step)).join('')}</ol>` : '';
    };
    const pts = group(true) + group(false);
    return `<div class="iqx">
              <div class="iqx-short" style="--i:0"${d}><span class="iqx-k">${ic('qa')}${ar ? 'الإجابة في جملة' : 'The answer in one line'}</span><p>${ivFmt(x.s)}</p></div>
              ${tbl}${pts}${dg}
              <div class="iqx-boxes" style="--i:${++n}">${tip}<div class="iq-trap"${d}><b>${ic('close')}${ar ? 'غلطة شائعة بتخسّرك السؤال' : 'The mistake that costs you the question'}</b><p>${ivFmt(x.m)}</p></div></div>
            </div>`;
  }
  function renderInterview() {
    setTitle('Interview Questions');
    if (!IV || !IV.has[ivLang()]) {
      main.innerHTML = `<div class="page iv-page">${trail([], 'Interview Questions')}<p class="iv-loading">Loading the questions…</p></div>`;
      loadInterview().then(() => { if (qp().has('interview')) renderInterview(); })
        .catch(() => { const el = main.querySelector('.iv-loading'); if (el) el.textContent = 'The questions could not be loaded. Check your connection and refresh the page.'; });
      return;
    }
    const p = qp();
    const topics = IV.topics;
    let topic = p.get('topic') || '';
    if (topic && !topics.some((x) => x.id === topic)) topic = '';
    const ar = LANG !== 'en';
    const all = IV.questions;
    const fromNotes = all.filter((q) => q.src === 'notes').length;
    // ?interview&q=<id> opens that one question (a shared link, or a search result)
    const want = p.get('q') && all.find((q) => q.id === p.get('q'));
    if (want) { ivOpen.add(want.id); topic = ''; ivLevel = ''; ivQuery = ''; ivRevOnly = false; }
    main.innerHTML = `
    <div class="page iv-page">
${trail([], 'Interview Questions')}
      <header class="cp-head reveal">
        <div class="cp-text">
          <h1>Interview Questions</h1>
          <p>SOC and blue team interview questions with model answers: built from the notes on this site and from what is actually asked in SOC Analyst interviews. Read the question, answer it out loud, then open the answer to check yourself.</p>
          ${langSwitch('Answers language')}
        </div>
        <div class="ch-stats cp-stats">
          <div><b data-count="${all.length}">${all.length}</b><span>Questions</span></div>
          <div><b data-count="${topics.length}">${topics.length}</b><span>Topics</span></div>
          <div><b data-count="${fromNotes}">${fromNotes}</b><span>From the notes</span></div>
        </div>
        <div class="iv-prog"><div class="iv-prog-top"><span>Practised</span><b id="iv-seen-n">${all.filter((q) => ivSeen.has(q.id)).length} of ${all.length}</b></div><span class="pbar"><i id="iv-seen-bar" style="--w:${Math.round((all.filter((q) => ivSeen.has(q.id)).length / all.length) * 100)}%"></i></span><small>A question counts once you open its answer. Saved in this browser only.</small></div>
      </header>
      <div class="iv-tools reveal">
        <label class="iv-search">${ic('zoom')}<input type="search" placeholder="Search the questions and answers" value="${esc(ivQuery)}" aria-label="Search the interview questions"></label>
        <div class="cert-tabs iv-levels" role="group" aria-label="Level">
          ${[['', 'All levels'], ['Junior', 'Junior'], ['Mid', 'Mid']].map(([k, l]) => `<button type="button" data-level="${k}" aria-pressed="${ivLevel === k}">${l}</button>`).join('')}
        </div>
        <button class="btn iv-rev" type="button" aria-pressed="${ivRevOnly}">${ic('star')}<span></span></button>
        <button class="btn iv-all" type="button">Open all answers</button>
      </div>
      <div class="iv-mock-cta reveal">
        <div><b>${ic('clock')}Mock interview</b><p>One question at a time with a timer. Answer out loud, then reveal the key points and tick the ones you said. Questions you miss are saved to review later.</p></div>
        <button class="btn primary iv-mock" type="button">${ic('qa')}Start a mock interview</button>
      </div>
      <div id="iv-mock" hidden></div>
      <div class="cert-tabs iv-topics reveal" role="group" aria-label="Topic"></div>
      <div id="iv-list"></div>
      <p class="fine">${ar ? 'Answers are shown in Arabic with English terms. Switch the language at the top to read them in English, the way you would answer in the interview.' : 'Answers are shown in English, the way you would say them in the interview. Switch the language at the top to read them in Arabic.'} Facts were checked against the notes and official sources; standards change, so check the linked note for details.</p>
    </div>`;
    const list = main.querySelector('#iv-list'), tabs = main.querySelector('.iv-topics');
    const xText = (x) => x ? `${x.s} ${x.m} ${x.p.flat().join(' ')} ${(x.t || []).flat().join(' ')}` : '';
    // search covers both languages once both are here; until then, the one on screen
    const both = () => IV.has.en && IV.has.ar;
    const langText = (L) => (L ? `${L.q} ${L.a} ${xText(L.x)}` : '');
    const textOf = (q) => q._t || (both() ? (q._t = `${langText(q.en)} ${langText(q.ar)}`.toLowerCase()) : `${langText(q.en)} ${langText(q.ar)}`.toLowerCase());
    if (!both()) setTimeout(() => ivFetch(ivLang() === 'en' ? 'ar' : 'en').then(() => { if (ivQuery.trim() && qp().has('interview') && main.contains(list)) draw(); }).catch(() => {}), 1200);
    let rev = ivReview();
    const shown = () => {
      const s = ivQuery.trim().toLowerCase();
      return all.filter((q) => (!ivLevel || q.level === ivLevel) && (!ivRevOnly || rev.has(q.id)) && (!s || textOf(q).includes(s)));
    };
    const draw = () => {
      const pool = shown();
      if (topic && !pool.some((q) => q.topic === topic) && ivQuery) topic = '';
      tabs.innerHTML = [['', 'All', pool.length], ...topics.map((x) => [x.id, x.en, pool.filter((q) => q.topic === x.id).length])]
        .filter(([k, , c]) => !k || c).map(([k, l, c]) => `<button type="button" data-topic="${k}" aria-pressed="${topic === k}">${esc(l)}<span>${c}</span></button>`).join('');
      const qs = pool.filter((q) => !topic || q.topic === topic);
      const groups = topics.filter((x) => qs.some((q) => q.topic === x.id));
      list.innerHTML = qs.length ? groups.map((g) => `
        <section class="iv-group">
          <h2>${esc(g.en)}${ar ? `<small dir="rtl" lang="ar">${esc(g.ar)}</small>` : ''}<span>${qs.filter((q) => q.topic === g.id).length}</span></h2>
          ${qs.filter((q) => q.topic === g.id).map((q, i) => {
            const L = ar ? q.ar : q.en, d = ar ? ' dir="rtl" lang="ar"' : ' lang="en"', o = ivOpen.has(q.id);
            return `
          <article class="iq${o ? ' open' : ''}" data-id="${q.id}">
            <button class="iq-q" type="button" aria-expanded="${o}" aria-controls="iqa-${q.id}">
              <span class="iq-n${ivSeen.has(q.id) ? ' seen' : ''}"${ivSeen.has(q.id) ? ' title="Practised"' : ''}>${i + 1}</span>
              <span class="iq-text"${d}>${ivFmt(L.q)}</span>
              ${rev.has(q.id) ? `<span class="iq-rev" title="Marked to review">${ic('star')}</span>` : ''}
              <span class="iq-lvl lvl-${q.level.toLowerCase()}">${q.level}</span>
              ${ic('chev', 'i iq-chev')}
            </button>
            <div class="iq-a" id="iqa-${q.id}"${o ? '' : ' hidden'}>
              ${ivBody(q, ar)}
              <div class="iq-foot">
                <span class="iq-src">${q.src === 'notes' ? `${ic('notes')}From the notes` : `${ic('brief')}Commonly asked in SOC interviews`}</span>
                <span class="iq-acts"><button class="iq-mark" type="button" data-rev="${q.id}" aria-pressed="${rev.has(q.id)}">${ic('star')}<span>${rev.has(q.id) ? 'Marked to review' : 'Review later'}</span></button><button class="iq-mark iq-link" type="button" data-qlink="${q.id}">${ic('link')}<span>Copy link</span></button></span>
                ${q.link ? `<a href="${trackBy(q.link.t) ? noteHref(trackBy(q.link.t), q.link.n) : `?t=${q.link.t}&n=${encodeURIComponent(q.link.n)}`}">Read the note: ${esc(q.link.title)} ${ic('chev', 'i')}</a>` : ''}
              </div>
            </div>
          </article>`;
          }).join('')}
        </section>`).join('') : (ivRevOnly && !ivQuery ? `<p class="iv-empty">Nothing to review yet. Questions you mark “Review later” in a mock interview show up here.</p>` : `<p class="iv-empty">No question matches “${esc(ivQuery)}”. Try another word.</p>`);
      main.querySelector('.iv-all').textContent = qs.length && qs.every((q) => ivOpen.has(q.id)) ? 'Close all answers' : 'Open all answers';
      const rb = main.querySelector('.iv-rev'); rb.setAttribute('aria-pressed', String(ivRevOnly)); rb.querySelector('span').textContent = `To review (${rev.size})`;
      ivDraw(list);
    };
    draw();
    V.enhance(main);
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-topic]'); if (!b) return;
      topic = b.dataset.topic;
      const u = new URLSearchParams(location.search); if (topic) u.set('topic', topic); else u.delete('topic');
      history.replaceState(history.state, '', `?${u.toString().replace(/=(?=&|$)/g, '')}`);
      draw();
    });
    main.querySelector('.iv-levels').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-level]'); if (!b) return;
      ivLevel = b.dataset.level;
      main.querySelectorAll('.iv-levels button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      draw();
    });
    let tm;
    main.querySelector('.iv-search input').addEventListener('input', (e) => { clearTimeout(tm); tm = setTimeout(() => { ivQuery = e.target.value; draw(); }, 120); });
    const seenUi = () => {
      const n = all.filter((q) => ivSeen.has(q.id)).length;
      main.querySelector('#iv-seen-n').textContent = `${n} of ${all.length}`;
      main.querySelector('#iv-seen-bar').style.setProperty('--w', `${Math.round((n / all.length) * 100)}%`);
    };
    list.addEventListener('click', (e) => {
      const cl = e.target.closest('[data-qlink]');
      if (cl) {
        const url = `${location.origin}/?interview&q=${encodeURIComponent(cl.dataset.qlink)}`;
        const done = () => { cl.classList.add('done'); cl.querySelector('span').textContent = 'Link copied'; setTimeout(() => { cl.classList.remove('done'); cl.querySelector('span').textContent = 'Copy link'; }, 1600); };
        if (navigator.clipboard) navigator.clipboard.writeText(url).then(done).catch(done); else done();
        return;
      }
      const m = e.target.closest('[data-rev]');
      if (m) {
        rev = ivReview();
        const on = !rev.has(m.dataset.rev);
        if (on) rev.add(m.dataset.rev); else rev.delete(m.dataset.rev);
        ivSaveReview(rev);
        m.setAttribute('aria-pressed', String(on)); m.querySelector('span').textContent = on ? 'Marked to review' : 'Review later';
        const q = m.closest('.iq').querySelector('.iq-q'), star = q.querySelector('.iq-rev');
        if (on && !star) q.querySelector('.iq-lvl').insertAdjacentHTML('beforebegin', `<span class="iq-rev" title="Marked to review">${ic('star')}</span>`);
        if (!on && star) star.remove();
        main.querySelector('.iv-rev span').textContent = `To review (${rev.size})`;
        return;
      }
      const b = e.target.closest('.iq-q'); if (!b) return;
      const art = b.parentElement, id = art.dataset.id, o = !ivOpen.has(id);
      if (o) ivOpen.add(id); else ivOpen.delete(id);
      art.classList.toggle('open', o); b.setAttribute('aria-expanded', String(o)); art.querySelector('.iq-a').hidden = !o;
      if (o && !ivSeen.has(id)) {
        ivSeen.add(id); store.set('iv-seen', [...ivSeen]); seenUi();
        const n = b.querySelector('.iq-n'); n.classList.add('seen'); n.title = 'Practised';
      }
      if (o) ivDraw(art);
    });
    main.querySelector('.iv-rev').addEventListener('click', () => { ivRevOnly = !ivRevOnly; draw(); });
    main.querySelector('.iv-mock').addEventListener('click', () => ivMock(shown().filter((q) => !topic || q.topic === topic), () => { rev = ivReview(); draw(); }));
    main.querySelector('.iv-all').addEventListener('click', () => {
      const qs = shown().filter((q) => !topic || q.topic === topic);
      const openAll = !qs.every((q) => ivOpen.has(q.id));
      qs.forEach((q) => (openAll ? ivOpen.add(q.id) : ivOpen.delete(q.id)));
      draw();
    });
    if (want) {
      const art = list.querySelector(`.iq[data-id="${CSS.escape(want.id)}"]`);
      if (art) { art.classList.add('linked'); requestAnimationFrame(() => art.scrollIntoView({ block: 'start' })); setTimeout(() => art.classList.remove('linked'), 2600); }
    } else if (p.has('mock')) {
      history.replaceState(history.state, '', '?interview');
      scrollTo(0, 0);
      main.querySelector('.iv-mock').click();
    } else scrollTo(0, 0);
  }

  /* mock interview: one question at a time, a timer, then the key points as a checklist */
  function ivMock(pool, onDone) {
    const box = main.querySelector('#iv-mock'), page = main.querySelector('.iv-page');
    if (!box || !pool.length) return;
    const ar = LANG !== 'en', d = ar ? ' dir="rtl" lang="ar"' : ' lang="en"';
    const qs = [...pool];
    for (let k = qs.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [qs[k], qs[j]] = [qs[j], qs[k]]; }
    const N = Math.min(10, qs.length); qs.length = N;
    const TARGET = 90, res = [];
    let i = 0, tick = 0, t0 = 0, spoke = 0;
    const topicName = (id) => (IV.topics.find((t) => t.id === id) || {}).en || '';
    const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    const stop = () => clearInterval(tick);
    const key = (e) => { if (e.key === 'Escape') close(); };
    const close = () => {
      stop(); document.removeEventListener('keydown', key);
      page.classList.remove('mocking'); box.hidden = true; box.innerHTML = '';
      onDone(); scrollTo(0, 0);
    };
    const head = () => `<div class="mk-top"><span>Question ${Math.min(i + 1, N)} of ${N}</span><div class="mk-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${N}" aria-valuenow="${i}"><i style="width:${i / N * 100}%"></i></div><button class="btn icon-only mk-x" type="button" aria-label="End the mock interview" title="End (Esc)">${ic('close')}</button></div>`;
    const meta = (q) => `<div class="mk-meta"><span class="iq-lvl lvl-${q.level.toLowerCase()}">${q.level}</span><span>${esc(topicName(q.topic))}</span></div>`;
    const ask = () => {
      const q = qs[i], L = ar ? q.ar : q.en;
      box.innerHTML = `${head()}<article class="mk-card">${meta(q)}
        <h2 class="mk-q"${d}>${ivFmt(L.q)}</h2>
        <div class="mk-timer"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="trk" cx="60" cy="60" r="52"/><circle class="arc" cx="60" cy="60" r="52" pathLength="100"/></svg><b>0:00</b><span>aim for 1 to 1.5 minutes</span></div>
        <p class="mk-hint">Answer out loud, the way you would in the interview. Then check yourself against the model answer.</p>
        <button class="btn primary mk-show" type="button">Show the model answer</button>
      </article>`;
      t0 = Date.now(); stop();
      const t = box.querySelector('.mk-timer'), b = t.querySelector('b'), arc = t.querySelector('.arc');
      tick = setInterval(() => {
        const sec = Math.floor((Date.now() - t0) / 1000);
        b.textContent = mmss(sec); arc.style.strokeDasharray = `${Math.min(100, sec / TARGET * 100)} 100`; t.classList.toggle('over', sec > TARGET);
      }, 250);
      box.querySelector('.mk-show').focus({ preventScroll: true });
    };
    const reveal = () => {
      stop(); spoke = Math.floor((Date.now() - t0) / 1000);
      const q = qs[i], L = ar ? q.ar : q.en, np = L.x ? L.x.p.length : 0;
      box.innerHTML = `${head()}<article class="mk-card open">${meta(q)}
        <h2 class="mk-q"${d}>${ivFmt(L.q)}</h2>
        <p class="mk-time">${ic('clock')}You took ${mmss(spoke)}${np ? '. Tick the key points you mentioned.' : '.'}</p>
        <div class="iq-a mk-a">${ivBody(q, ar, { check: true })}</div>
        <div class="mk-act"><span class="mk-score">${np ? `0 of ${np} key points` : ''}</span><button class="btn mk-again" type="button">${ic('star')}Review later</button><button class="btn primary mk-ok" type="button">${ic('check')}I nailed it</button></div>
      </article>`;
      box.querySelectorAll('input[data-pt]').forEach((c) => c.addEventListener('change', () => {
        box.querySelector('.mk-score').textContent = `${box.querySelectorAll('input[data-pt]:checked').length} of ${np} key points`;
      }));
      ivDraw(box);
      box.querySelector('.mk-card').scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    const answer = (ok) => {
      const q = qs[i], set = ivReview();
      if (ok) set.delete(q.id); else set.add(q.id);
      ivSaveReview(set); res.push({ q, ok, said: box.querySelectorAll('input[data-pt]:checked').length, of: box.querySelectorAll('input[data-pt]').length });
      i++; if (i < N) ask(); else summary();
    };
    const summary = () => {
      const ok = res.filter((r) => r.ok).length, miss = res.filter((r) => !r.ok).map((r) => r.q);
      box.innerHTML = `${head()}<article class="mk-card mk-sum">
        <h2>Mock interview finished</h2>
        <div class="mk-big"><b>${ok}</b><span>of ${N} nailed</span></div>
        <ol class="mk-list">${res.map((r) => `<li class="${r.ok ? 'ok' : 'again'}">${ic(r.ok ? 'check' : 'star')}<span${d}>${ivFmt((ar ? r.q.ar : r.q.en).q)}</span>${r.of ? `<small>${r.said}/${r.of}</small>` : ''}</li>`).join('')}</ol>
        <p class="mk-hint">${miss.length ? `${miss.length} question${miss.length > 1 ? 's were' : ' was'} added to “To review”. Read their answers, then run another round on them.` : 'Clean round. Try another topic or the Mid level next.'}</p>
        <div class="mk-act">${miss.length ? `<button class="btn primary mk-redo" type="button">${ic('star')}Practice the ${miss.length} to review</button>` : ''}<button class="btn mk-new" type="button">New round</button><button class="btn mk-done" type="button">Back to the questions</button></div>
      </article>`;
      box.querySelector('.mk-redo')?.addEventListener('click', () => { stop(); ivMock(miss, onDone); });
      box.querySelector('.mk-new').addEventListener('click', () => { ivMock(pool, onDone); });
      box.querySelector('.mk-done').addEventListener('click', close);
    };
    box.onclick = (e) => {
      if (e.target.closest('.mk-x')) close();
      else if (e.target.closest('.mk-show')) reveal();
      else if (e.target.closest('.mk-ok')) answer(true);
      else if (e.target.closest('.mk-again')) answer(false);
    };
    document.removeEventListener('keydown', ivMock.key || (() => {})); ivMock.key = key; document.addEventListener('keydown', key);
    page.classList.add('mocking'); box.hidden = false; ask();
    scrollTo(0, 0);
  }

  // diagrams under the open answers: drawn live (cached per theme) when the answer opens, then animated like the notes'
  let ivBusy = Promise.resolve();
  function ivDraw(root) {
    const figs = [...root.querySelectorAll('.iq-a:not([hidden]) figure.iq-dg')].filter((f) => f.querySelector('pre.mermaid') && !f.dataset.ready);
    if (!figs.length) return;
    figs.forEach((f) => f.classList.add('pending'));
    ivBusy = ivBusy.then(async () => {
      let mm;
      try { if (document.fonts && document.fonts.ready) await document.fonts.ready; mm = await readyMermaid(); } catch (e) {
        figs.forEach((f) => { f.classList.remove('pending'); f.classList.add('as-code'); }); return;
      }
      const mode = isDark() ? 'd' : 'l';
      for (const f of figs) {
        if (!f.isConnected || f.dataset.ready) continue;
        const key = `${mode}|${f.dataset.h}`;
        try {
          let svg = svgCache.get(key);
          if (!svg) { svg = await drawLive(mm, f.querySelector('pre.mermaid').textContent, f.clientWidth || 640); svgCache.set(key, svg); }
          place(f, svg);
        } catch (e) { f.classList.remove('pending'); f.classList.add('as-code'); if (window.__ivErr) window.__ivErr.push([f.dataset.h, String(e && e.message || e)]); }
        await new Promise((r) => setTimeout(r, 0));
      }
    });
  }

  /* ---------- whoami: the author's profile ---------- */
  const ME = {
    name: 'Bn Yasser', legal: 'Amr Yasser', role: 'SOC Analyst & Cybersecurity Instructor', place: 'Cairo, Egypt',
    email: 'amry02077@gmail.com',
    linkedin: 'https://www.linkedin.com/in/bn-yasser/', github: 'https://github.com/ammaryasser28',
    cv: 'assets/Amr_Yasser_SOC_Analyst_CV.pdf',
    summary: 'SOC-focused cybersecurity professional with a Computer Science degree and a SOC-specialized Cybersecurity Diploma. Hands-on in security monitoring, alert triage, log analysis and incident investigation with Splunk and Wazuh SIEM, Wireshark, and Windows Security Event Logs.',
    about: [
      'I teach the SOC-track Cybersecurity Diploma as an instructor at Route Academy, build detection and response labs mapped to MITRE ATT&CK, and administer Active Directory daily in an enterprise environment.',
      'I also built this site, bnyasser.com: a free SOC learning platform that takes aspiring analysts from zero to SOC analyst, with a roadmap, the concepts, hands-on labs and interview prep in one place.',
    ],
    facts: [['Based in', 'Cairo, Egypt'], ['Focus', 'SOC, detection and response'], ['Languages', 'Arabic (native), English'], ['Degree', 'B.Sc. Computer Science'], ['Military service', 'Completed'], ['Open to', 'SOC Analyst L1 roles']],
    skills: [
      ['shield', 'Security Operations', ['SIEM (Splunk, Wazuh)', 'Security Monitoring', 'Alert Triage', 'False-Positive Analysis', 'Log Analysis', 'Incident Response', 'Incident Reporting', 'IOC Analysis', 'Threat Hunting', 'Threat Intelligence', 'Phishing Analysis', 'Vulnerability Assessment']],
      ['layers', 'Frameworks', ['MITRE ATT&CK', 'Cyber Kill Chain', 'Pyramid of Pain', 'NIST Cybersecurity Framework', 'Zero Trust']],
      ['net', 'Network Security', ['Wireshark', 'TCP/IP', 'OSI Model', 'ARP / DHCP / DNS / HTTP Analysis', 'IDS/IPS', 'Firewalls (FortiGate)', 'VLANs', 'Port Security', 'DHCP Snooping', 'Dynamic ARP Inspection']],
      ['lock', 'Windows & Identity', ['Active Directory', 'Kerberos & NTLM', 'Windows Security Event Logs', 'Sysmon', 'PowerShell Logging', 'EDR Concepts', 'NTFS Permissions', 'Windows Hardening']],
      ['tools', 'Systems & Tools', ['Linux (Ubuntu, Kali)', 'Bash', 'Python (Basic Scripting)', 'Git', 'GitHub Actions', 'VMware', 'Cisco IOS', 'Cisco Packet Tracer', 'Yersinia', 'arpspoof']],
    ],
    jobs: [
      { t: 'Cybersecurity Instructor', kind: 'Part-time', org: 'Route Academy', when: 'Nov 2026 – Present', now: true, pts: [
        'Promoted from Mentor to Instructor. Teach the full SOC-track Cybersecurity Diploma, all four courses from Introduction to Cybersecurity to Incident Response.',
        'Prepare slides, live demos, and in-class practice for every session, and record and publish each session for students.',
        'Own the track\'s hands-on labs: design SOC labs end to end (attack, detect, mitigate) with the lab environment, step-by-step tasks, explanation material, and graded assignments, giving the mentors a set lab curriculum to run with students.'] },
      { t: 'Cybersecurity Mentor', kind: 'Part-time', org: 'Route Academy', when: 'Jul 2026 – Nov 2026', pts: [
        'Mentored Cybersecurity Diploma students (SOC track) and ran weekly hands-on workshops covering the Introduction to Cybersecurity and Cybersecurity Essentials courses.',
        'Reviewed and graded student incident reports, giving feedback on evidence, indicators of compromise, and recommended mitigations.'] },
      { t: 'Senior IT Specialist', kind: '', org: 'NG University', when: 'Dec 2026 – Present', now: true, pts: [
        'Primary IT in charge of the School of Medicine building (2A): its users, computer labs, and exams. Promoted from IT Specialist.',
        'Own Kaspersky endpoint updates through Kaspersky Security Center: deploy updates across the university\'s devices and follow up on any device that misses them.',
        'Administer Active Directory user accounts, security groups, permissions, and password resets, following access control and least-privilege practices.',
        'Triage, document, and resolve user incidents and service requests through Zoho ServiceDesk Plus, escalating when needed.',
        'Configure Cisco switches (VLANs, Port Security) and manage endpoints with ManageEngine Desktop Central and ADManager Plus.'] },
      { t: 'IT Specialist', kind: '', org: 'NG University', when: 'Oct 2025 – Dec 2026', pts: [] },
      { t: 'Coding Instructor', kind: 'Part-time', org: 'iSchool', when: 'May 2026 – Jul 2026', pts: [
        'Delivered hands-on coding sessions and technical training to scholarship students, focusing on programming logic and foundational computer science concepts.'] },
    ],
    edu: [
      { t: 'Cybersecurity Diploma, SOC Specialization', org: 'Route Academy', when: 'Dec 2025 – Jul 2026', d: 'Introduction to Cybersecurity, Cybersecurity Essentials, Cybersecurity Attacks, and Incident Response (SIEM, threat hunting, incident handling).' },
      { t: 'B.Sc. Computer Science', org: 'Thebes Academy, Higher Institute for Computer Sciences', when: 'Sep 2020 – May 2024', d: '' },
    ],
    courses: [
      ['Security', ['SANS SEC450 (Blue Team Fundamentals)', 'CompTIA Security+', 'Fortinet FortiGate Firewall']],
      ['Networking & Systems', ['Cisco CCNA Routing & Switching', 'CompTIA Network+', 'CompTIA A+', 'Linux Admin I']],
    ],
    // the note on this site that backs each skill up: [course, note address]
    proof: {
      "SIEM (Splunk, Wazuh)": ["sec450", "siem-and-automation"],
      "Security Monitoring": ["sec450", "defensible-network-concepts"],
      "Alert Triage": ["sec450", "events-alerts-anomalies-and-incidents"],
      "Log Analysis": ["essentials", "core-log-types-and-web-server-logs"],
      "Incident Response": ["sec450", "incident-management-systems"],
      "Threat Intelligence": ["sec450", "threat-intelligence-platforms"],
      "Phishing Analysis": ["intro", "social-engineering-and-phishing"],
      "Vulnerability Assessment": ["essentials", "vulnerability-assessment-and-risk-scoring"],
      "MITRE ATT&CK": ["essentials", "mitre-att-and-ck-framework"],
      "Cyber Kill Chain": ["essentials", "cyber-kill-chain"],
      "Pyramid of Pain": ["essentials", "pyramid-of-pain"],
      "NIST Cybersecurity Framework": ["essentials", "nist-cybersecurity-framework-csf"],
      "Zero Trust": ["essentials", "zero-trust-model"],
      "Wireshark": ["sec450", "traffic-capture-and-analysis"],
      "TCP/IP": ["pre-security", "tcp-ip-model"],
      "OSI Model": ["pre-security", "osi-model-overview"],
      "ARP / DHCP / DNS / HTTP Analysis": ["sec450", "dns-analysis-and-attacks"],
      "IDS/IPS": ["intro", "ids-vs-ips"],
      "Firewalls (FortiGate)": ["essentials", "firewalls-and-network-placement"],
      "VLANs": ["intro", "vlans-and-network-segmentation"],
      "Port Security": ["essentials", "router-and-switch-attacks"],
      "DHCP Snooping": ["pre-security", "dhcp"],
      "Dynamic ARP Inspection": ["intro", "arp-and-arp-cache-poisoning"],
      "Active Directory": ["essentials", "active-directory-core-concepts"],
      "Kerberos & NTLM": ["essentials", "windows-authentication-hashes-lm-ntlm-and-ntlmv2"],
      "Windows Security Event Logs": ["sec450", "interpreting-important-events"],
      "Sysmon": ["sec450", "how-windows-logging-works"],
      "PowerShell Logging": ["sec450", "how-windows-logging-works"],
      "EDR Concepts": ["sec450", "endpoint-defense-in-depth"],
      "NTFS Permissions": ["pre-security", "windows-fundamentals-1-desktop-ntfs-file-system-and-user-accounts"],
      "Windows Hardening": ["intro", "os-hardening-and-patch-management"],
      "Linux (Ubuntu, Kali)": ["pre-security", "linux-overview"],
      "Bash": ["pre-security", "file-system-navigation"],
    },
    // what students and colleagues said, word for word, with their permission:
    // { quote: '...', name: '...', role: 'Cybersecurity Diploma student, Route Academy', url: 'https://www.linkedin.com/...' }
    // The section shows only once there is at least one.
    testimonials: [],
    certs: [
      { id: 'thm-soc-level-1', t: 'SOC Level 1', sub: 'Learning Path', by: 'TryHackMe', when: 'Jul 2026', meta: '65 hours', cred: 'THM-WVSXPXHGHY', url: 'https://tryhackme.com/certificate/THM-WVSXPXHGHY' },
      { id: 'thm-cyber-security-101', t: 'Cyber Security 101', sub: 'Learning Path', by: 'TryHackMe', when: 'Jun 2026', meta: '45 hours', cred: 'THM-3DOLGSALWQ', url: 'https://tryhackme.com/certificate/THM-3DOLGSALWQ' },
      { id: 'thm-pre-security', t: 'Pre Security', sub: 'Learning Path', by: 'TryHackMe', when: 'May 2026', meta: '19 hours', cred: 'THM-IUBGPUWF9W', url: 'https://tryhackme.com/certificate/THM-IUBGPUWF9W' },
      { id: 'anthropic-claude-101', t: 'Claude 101', sub: 'Certificate of Completion', by: 'Anthropic', when: '', meta: '', cred: '', url: 'https://verify.skilljar.com/c/rjnazd22nb47' },
    ],
  };
  let whoTimer = 0;
  let whoScroll = null;
  function renderWhoami() {
    document.title = `${ME.name} (${ME.legal}) | ${ME.role}`;
    const total = DATA.tracks.reduce((a, t) => a + t.count, 0);
    const issuers = [...new Set(ME.certs.map((c) => c.by))];
    const sec = (id, icon, title, sub, body, cls = '') => `
      <section class="who-sec ${cls}" id="${id}" aria-labelledby="${id}-h">
        <div class="who-head reveal"><span class="panel-ico">${ic(icon)}</span><div><h2 id="${id}-h">${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div></div>
        ${body}
      </section>`;
    const photo = `<span class="avatar xl"><img src="${PHOTO}" alt="${ME.name}" onerror="this.parentElement.classList.add('fallback');this.remove()"><span class="avatar-fb" aria-hidden="true">BY</span></span>`;
    main.innerHTML = `
    <div class="page who" dir="ltr" lang="en">
${trail([], '<code>whoami</code>')}

      <header class="who-hero reveal">
        <div class="profile-bg" aria-hidden="true"></div>
        <div class="who-id">
          <p class="who-open"><i></i>Open to SOC Analyst roles</p>
          <div class="who-top">
            <span class="who-ph">${photo}<i class="who-ring" aria-hidden="true"></i></span>
            <div class="who-name">
              <h1 aria-label="${esc(ME.name)}" dir="ltr">${[...ME.name].map((ch, k) => `<span aria-hidden="true" style="--i:${k}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('')}</h1>
              <p class="who-legal">${esc(ME.legal)}</p>
              <p class="who-role"><span dir="ltr">${ME.role}</span><span>${ic('pin')}${ME.place}</span></p>
            </div>
          </div>
          <p class="who-sum">${esc(ME.summary)}</p>
          <div class="actions">
            <a class="btn primary" href="${ME.cv}" download target="_blank" rel="noopener">${ic('download')}Download CV</a>
            <a class="btn who-li" href="${ME.linkedin}" target="_blank" rel="noopener" aria-label="LinkedIn">${ic('linkedin')}<span>LinkedIn</span></a>
            <a class="btn icon-only" href="${ME.github}" target="_blank" rel="noopener" aria-label="GitHub" title="GitHub">${ic('github')}</a>
            <a class="btn icon-only" href="mailto:${ME.email}" aria-label="Send an email" title="Send an email">${ic('mail')}</a>
          </div>
        </div>
        <div class="term" role="img" aria-label="Terminal: whoami prints bn_yasser, a SOC Analyst in Cairo, Egypt">
          <div class="term-bar"><i></i><i></i><i></i><span>bnyasser@blue-team: ~</span></div>
          <div class="term-body" id="term" aria-hidden="true"></div>
        </div>
      </header>

      <nav class="who-nav reveal" aria-label="Sections of this page">
        ${[['about', 'About'], ['skills', 'Skills'], ['experience', 'Experience'], ['projects', 'Projects'], ['education', 'Education'], ['certifications', 'Certifications'], ...(ME.testimonials.length ? [['testimonials', 'Testimonials']] : []), ['contact', 'Contact']].map(([h, l]) => `<a href="#${h}">${l}</a>`).join('')}
      </nav>

      ${sec('about', 'user', 'About', '', `
        <div class="who-about">
          <div class="panel reveal who-bio">${ME.about.map((x) => `<p>${esc(x)}</p>`).join('')}
            <div class="who-nums">
              <div><b data-count="${DATA.tracks.length}">${DATA.tracks.length}</b><span>Courses</span></div>
              <div><b data-count="${LABS.labs.length}">${LABS.labs.length}</b><span>${LABS.labs.length === 1 ? 'Hands-on lab' : 'Hands-on labs'}</span></div>
              <div><b data-count="${ME.certs.length}">${ME.certs.length}</b><span>Certificates</span></div>
            </div>
          </div>
          <dl class="panel reveal who-facts" style="--d:1">${ME.facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
        </div>`)}

      ${sec('skills', 'shield', 'Skills', 'What I work with, grouped the way a SOC uses it. Highlighted skills link to the note I wrote on them.', `
        <div class="who-skills">${ME.skills.map(([icon, name, list], i) => {
          const proofOf = (x) => { const pr = ME.proof[x]; const t = pr && trackBy(pr[0]); const path = t && BYSLUG.get(`${t.slug}|${pr[1]}`); return path ? { t, path, n: flatNotes(t).find((y) => y.path === path) } : null; };
          return `
          <div class="panel reveal skill${i === 0 ? ' wide' : ''}" style="--d:${i % 3}">
            <div class="skill-head"><span class="skill-ico">${ic(icon)}</span><h3>${esc(name)}</h3></div>
            <ul class="chips skill-chips">${list.map((x) => { const pf = proofOf(x); return pf ? `<li class="has-proof"><a href="${noteHref(pf.t, pf.path)}" title="Read my note: ${esc(nameOf(pf.n))}">${esc(x)}${ic('chev', 'i sp-go')}</a></li>` : `<li>${esc(x)}</li>`; }).join('')}</ul>
          </div>`; }).join('')}
        </div>`)}

      ${sec('experience', 'brief', 'Experience', 'Each organisation with the roles I held there, newest first.', `
        <ol class="tl xp">${(() => {
          const orgs = [];
          ME.jobs.forEach((j) => { const g = orgs.find((o) => o.org === j.org); if (g) g.roles.push(j); else orgs.push({ org: j.org, roles: [j] }); });
          return orgs.map((o, i) => {
            const first = o.roles[o.roles.length - 1], last = o.roles[0];
            const span = `${first.when.split('–')[0].trim()} – ${last.when.split('–').pop().trim()}`;
            const now = o.roles.some((r) => r.now);
            return `
          <li class="xp-org reveal${now ? ' now' : ''}" style="--d:${i}">
            <div class="panel">
              <header class="xp-head">
                <span class="xp-logo" aria-hidden="true">${esc(o.org.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span>
                <div><h3>${esc(o.org)}</h3><p>${esc(span)}${o.roles.length > 1 ? ` · ${`${o.roles.length} roles`}` : ''}</p></div>
                ${o.roles.length > 1 ? `<span class="xp-badge">${ic('award')}Promoted</span>` : ''}${now ? `<span class="xp-now">Current</span>` : ''}
              </header>
              <ol class="xp-roles">${o.roles.map((r) => `
                <li${r.now ? ' class="now"' : ''}>
                  <div class="tl-top"><h4>${esc(r.t)}${r.kind ? `<small>${r.kind}</small>` : ''}</h4><span class="tl-when">${r.when}</span></div>
                  ${r.pts.length ? `<ul>${r.pts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
                </li>`).join('')}
              </ol>
            </div>
          </li>`; }).join(''); })()}
        </ol>`)}

      ${sec('projects', 'diagram', 'Projects', 'The platform I built and run, laid out as a case study.', `
        <div class="who-cases">
          <article class="panel reveal case case-one">
            <header class="case-head"><p class="proj-kind">Personal project · 2026 – Present</p><h3>Free SOC Learning Platform <span class="case-url">bnyasser.com</span></h3></header>
            <dl class="case-grid">
              <div><dt>${ic('c_target')}Goal</dt><dd>${esc('A free SOC learning platform that takes aspiring analysts from zero to job-ready in one place: follow the roadmap, learn the concepts, practise on hands-on labs, and prepare for the interview, in Arabic with English terms or in English only.')}</dd></div>
              <div><dt>${ic('tools')}What I built</dt><dd>${esc('This site: a guided roadmap from zero to job-ready (four courses in order, a hands-on labs module, then interview practice) with a “Where should I start?” check and progress tracking; study notes in Arabic and English; SOC interview questions with model answers and a timed mock-interview mode; and step-by-step hands-on labs.')}</dd></div>
            </dl>
            <div class="case-side">
              <p class="case-sub">By the numbers</p>
              <div class="case-nums">
                <div><b>${DATA.tracks.length}</b><span>Courses</span></div>
                <div><b>${LABS.labs.length}</b><span>${LABS.labs.length === 1 ? 'Lab' : 'Labs'}</span></div>
                <div><b>2</b><span>Languages</span></div>
              </div>
              <p class="case-sub">Labs</p>
              <p class="case-note">${esc('I build every lab first in a home SOC lab on VMware (Kali Linux, Ubuntu, Windows 11) with isolated host-only networking, plus Cisco Packet Tracer. Each one follows Attack, Detect, Mitigate and ends with an incident report mapped to MITRE ATT&CK, then goes on the site as a step-by-step guide.')}</p>
              ${LABS.labs.map((l) => `<a class="case-lab case-lab-live" href="labs/${l.slug}/"><span class="cl-top"><b>${esc(l.title)}</b><span class="cl-live">On the site${ic('chev', 'i')}</span></span><p>${esc(l.summary || '')}</p></a>`).join('')}
              <div class="case-labs">
              ${[['Windows Security Monitoring', 'Investigated suspicious account creation and privileged group changes through Security Event IDs 4720, 4732 and 4726, and enforced least privilege with NTFS permissions.', ['4720', '4732', '4726']],
                ['Man-in-the-Middle Attacks', 'Simulated ARP spoofing and DHCP starvation / rogue DHCP, detected them in Wireshark, and mitigated with Dynamic ARP Inspection and DHCP Snooping.', ['T1557.002', 'T1557.003']],
                ['PCAP Investigation', 'Analyzed a MAC flooding capture, identified CAM table overflow indicators, and contained the attack with switch Port Security.', ['Port Security']],
                ['Network Traffic Analysis', 'Baselined ARP, ICMP, DHCP, DNS, HTTP and TCP traffic with Wireshark filters, and exposed cleartext credentials in HTTP versus HTTPS.', ['Wireshark']]]
                .map(([h, d, tags]) => `<div class="case-lab"><b>${esc(h)}</b><p>${esc(d)}</p><span class="case-tags">${tags.map((x) => `<code>${esc(x)}</code>`).join('')}</span></div>`).join('')}
              </div>
            </div>
            <footer class="case-foot"><ul class="chips sm">${['Wazuh', 'Splunk', 'Wireshark', 'VMware', 'MITRE ATT&CK', 'GitHub Actions', 'Technical Writing'].map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
              <span class="case-go"><a class="btn proj-go" href="?roadmap">${ic('route')}See the roadmap</a><a class="btn proj-go" href="?courses">${ic('layers')}Browse the courses</a>${LABS.labs.length ? `<a class="btn proj-go" href="labs/">${ic('flask')}See the labs</a>` : ''}</span></footer>
          </article>
        </div>`)}

      ${sec('education', 'cap', 'Education &amp; Courses', '', `
        <div class="who-edu">
          <div class="edu-col">${ME.edu.map((e, i) => `
            <div class="panel reveal edu" style="--d:${i}">
              <div class="tl-top"><h3>${esc(e.t)}</h3><span class="tl-when">${e.when}</span></div>
              <p class="tl-org">${esc(e.org)}</p>${e.d ? `<p class="edu-d">${esc(e.d)}</p>` : ''}
            </div>`).join('')}
          </div>
          <div class="panel reveal who-courses" style="--d:1">
            <h3>Courses completed</h3>
            <p class="cg-note">Training courses I completed. These are not certification exams.</p>
            ${ME.courses.map(([g, list]) => `<p class="cg">${esc(g)}</p><ul class="chips">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}
          </div>
        </div>`)}

      ${sec('certifications', 'award', 'Certifications', 'Select a certificate to view it full size.', `
        <div class="cert-tabs reveal" role="group" aria-label="Filter certificates by issuer">
          <button type="button" data-f="" aria-pressed="true">All<span>${ME.certs.length}</span></button>
          ${issuers.map((x) => `<button type="button" data-f="${esc(x)}" aria-pressed="false">${esc(x)}<span>${ME.certs.filter((c) => c.by === x).length}</span></button>`).join('')}
        </div>
        <ul class="certs">${ME.certs.map((c, i) => `
          <li class="reveal" style="--d:${i % 4}" data-by="${esc(c.by)}">
            <button type="button" class="cert" data-full="assets/certs/${c.id}.jpg" data-title="${esc(`${c.t}, ${c.by}`)}">
              <span class="cert-img"><img src="assets/certs/${c.id}-sm.jpg" alt="${esc(`${c.t} certificate from ${c.by}, awarded to Amr Yasser`)}" loading="lazy" width="720" height="${c.by === 'Anthropic' ? 556 : 510}"><span class="cert-zoom">${ic('zoom')}</span></span>
              <span class="cert-by">${esc(c.by)}</span>
              <strong>${esc(c.t)}</strong>
              <span class="cert-sub">${esc([c.sub, c.when, c.meta].filter(Boolean).join(' · '))}</span>
              ${c.cred ? `<span class="cert-id">ID ${c.cred}</span>` : ''}
            </button>
            ${c.url ? `<a class="cert-verify" href="${c.url}" target="_blank" rel="noopener">${ic('check')}Verify certificate<span class="sr-only"> for ${esc(c.t)}</span></a>` : ''}
          </li>`).join('')}
        </ul>
        <dialog class="lightbox" aria-label="Certificate"><button type="button" class="lb-close" aria-label="Close">${ic('close')}</button><img alt=""></dialog>`)}

      ${ME.testimonials.length ? sec('testimonials', 'quote', 'Testimonials', 'What students and colleagues say.', `
        <div class="who-quotes">${ME.testimonials.map((q, k) => `
          <figure class="panel reveal tq" style="--d:${Math.min(k, 4)}">
            <blockquote dir="auto">${esc(q.quote)}</blockquote>
            <figcaption>${q.url ? `<a href="${esc(q.url)}" target="_blank" rel="noopener"><b>${esc(q.name)}</b></a>` : `<b>${esc(q.name)}</b>`}${q.role ? `<span>${esc(q.role)}</span>` : ''}</figcaption>
          </figure>`).join('')}
        </div>`) : ''}

      ${sec('contact', 'mail', 'Contact', 'The fastest way to reach me is email or LinkedIn.', `
        <div class="who-contact">
          <a class="panel reveal ct" href="mailto:${ME.email}"><span class="panel-ico">${ic('mail')}</span><span><small>Email</small><b dir="ltr">${ME.email}</b></span></a>
          <a class="panel reveal ct" style="--d:1" href="${ME.linkedin}" target="_blank" rel="noopener"><span class="panel-ico">${ic('linkedin')}</span><span><small>LinkedIn</small><b>bn-yasser</b></span></a>
          <div class="panel reveal ct" style="--d:2"><span class="panel-ico">${ic('pin')}</span><span><small>Location</small><b>${ME.place}</b></span></div>
        </div>
        <div class="who-cta reveal">
          <p>Hiring for a SOC team, or have a question about the notes?</p>
          <div class="actions"><a class="btn primary" href="mailto:${ME.email}?subject=${encodeURIComponent('Hello Amr')}">${ic('mail')}Send a message</a><a class="btn" href="${ME.cv}" download target="_blank" rel="noopener">${ic('download')}Download CV</a><button class="btn" type="button" data-print>${ic('notes')}Print this page</button></div>
        </div>`)}
    </div>
    <div class="who-dock" role="region" aria-label="Quick contact" dir="ltr">
      <p><i></i>Open to SOC Analyst roles</p>
      <a class="btn primary" href="${ME.cv}" download target="_blank" rel="noopener">${ic('download')}CV</a>
      <a class="btn icon-only" href="mailto:${ME.email}" aria-label="Send an email">${ic('mail')}</a>
    </div>`;
    V.enhance(main);

    // on a phone the quick-contact dock appears only once the hero (which has the same buttons) is scrolled away
    const dock = main.querySelector('.who-dock'), hero = main.querySelector('.who-hero');
    if (dock && hero && 'IntersectionObserver' in window) {
      dock.classList.add('away');
      new IntersectionObserver(([e]) => { dock.classList.toggle('away', e.isIntersecting || e.boundingClientRect.top > 0); }).observe(hero);
    }

    // the terminal types its commands once, then stays
    clearTimeout(whoTimer);
    const term = document.getElementById('term');
    const lines = [['whoami', 'bn_yasser'], ['cat role.txt', 'SOC Analyst & Cybersecurity Instructor\nCairo, Egypt'], ['ls skills/', 'siem/  log-analysis/  incident-response/\nactive-directory/  network-security/'], ['cat status.txt', 'open to SOC Analyst roles']];
    const prompt = '<span class="t-p">bnyasser@blue-team</span><span class="t-c">:</span><span class="t-d">~</span><span class="t-c">$</span> ';
    const row = (cmd, out) => `<div class="t-row">${prompt}<span class="t-cmd">${esc(cmd)}</span></div>${out === null ? '' : `<div class="t-out">${esc(out)}</div>`}`;
    // then it keeps watching: a quiet tail of the alert log, the way a SOC screen never stops
    const feed = [['info', '4624', 'logon ok', 'jdoe @ WS-14'], ['warn', '4625', 'failed logon x6', 'admin @ DC-01'], ['alert', 'T1110', 'brute force', 'triaged, #1042'],
      ['info', 'dns', 'query ok', 'updates.microsoft.com'], ['alert', 'T1557', 'arp spoofing', '10.0.0.23, contained'], ['info', '4688', 'powershell.exe', 'reviewed'],
      ['warn', 'T1071', 'beaconing 60s', 'WS-07, escalated'], ['info', '4720', 'user created', 'approved change']];
    const fl = (f) => `<div class="t-log t-${f[0]}"><b>${f[0].toUpperCase()}</b><span class="t-id">${esc(f[1])}</span><span class="t-what">${esc(f[2])}</span><span class="t-who">${esc(f[3])}</span></div>`;
    const done = () => {
      term.innerHTML = `${lines.map(([c, o]) => row(c, o)).join('')}<div class="t-row">${prompt}<span class="t-cmd">tail -f alerts.log</span></div><div class="t-feed" aria-hidden="true">${feed.slice(0, 3).map(fl).join('')}</div>`;
      if (reduceMotion()) return;
      const box = term.querySelector('.t-feed');
      let n = 3;
      const more = () => {
        if (!box.isConnected) return;
        box.insertAdjacentHTML('beforeend', fl(feed[n % feed.length]));
        n++;
        const first = box.firstElementChild;
        first.classList.add('gone');
        setTimeout(() => first.remove(), 450);
        whoTimer = setTimeout(more, 2600);
      };
      whoTimer = setTimeout(more, 1800);
    };
    if (reduceMotion()) done();
    else {
      let li = 0, ci = 0;
      const step = () => {
        if (!term.isConnected) return;
        if (li >= lines.length) return done();
        const [cmd] = lines[li];
        term.innerHTML = `${lines.slice(0, li).map(([c, o]) => row(c, o)).join('')}<div class="t-row">${prompt}<span class="t-cmd">${esc(cmd.slice(0, ci))}</span><span class="t-caret"></span></div>`;
        if (ci < cmd.length) { ci++; whoTimer = setTimeout(step, 55 + Math.random() * 60); }
        else { li++; ci = 0; whoTimer = setTimeout(step, 420); }
      };
      whoTimer = setTimeout(step, 500);
    }

    // certificates: filter by issuer, open full size
    const tabs = [...main.querySelectorAll('.cert-tabs button')];
    tabs.forEach((b) => b.addEventListener('click', () => {
      tabs.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      main.querySelectorAll('.certs > li').forEach((li) => { li.hidden = !!b.dataset.f && li.dataset.by !== b.dataset.f; });
    }));
    const lb = main.querySelector('.lightbox'), lbImg = lb.querySelector('img');
    main.querySelectorAll('.cert').forEach((c) => c.addEventListener('click', () => {
      lbImg.src = c.dataset.full; lbImg.alt = `${c.dataset.title} certificate`;
      if (lb.showModal) lb.showModal(); else window.open(c.dataset.full, '_blank', 'noopener');
    }));
    lb.addEventListener('click', (e) => { if (e.target !== lbImg) lb.close(); });

    // the section links light up as their section comes on screen
    const links = [...main.querySelectorAll('.who-nav a')];
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => es.forEach((e) => {
        if (!e.isIntersecting) return;
        links.forEach((a) => {
          const on = a.getAttribute('href') === `#${e.target.id}`;
          a.classList.toggle('on', on);
          if (on) { const nav = a.parentElement; nav.scrollTo({ left: a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2, behavior: 'smooth' }); }
        });
      }), { rootMargin: '-30% 0px -60% 0px' });
      main.querySelectorAll('.who-sec').forEach((x) => io.observe(x));
    }
    // a little life on the page: chips arrive one after another, the timeline fills as you read it,
    // and panels catch a soft light under the pointer
    main.querySelectorAll('.who .chips').forEach((ul) => [...ul.children].forEach((li, k) => li.style.setProperty('--ci', k)));
    main.querySelectorAll('.who .panel ul:not(.chips)').forEach((ul) => [...ul.children].forEach((li, k) => li.style.setProperty('--ci', k)));
    const tl = main.querySelector('.tl');
    if (whoScroll) removeEventListener('scroll', whoScroll);
    whoScroll = null;
    if (tl && !reduceMotion()) {
      let tick = 0;
      const fill = () => {
        tick = 0;
        if (!tl.isConnected) { removeEventListener('scroll', whoScroll); return; }
        const r = tl.getBoundingClientRect(), mid = innerHeight * 0.6;
        tl.style.setProperty('--tl', Math.min(1, Math.max(0, (mid - r.top) / r.height)).toFixed(3));
        tl.querySelectorAll(':scope > li').forEach((li) => li.classList.toggle('lit', li.getBoundingClientRect().top + 24 < mid));
      };
      whoScroll = () => { if (!tick) tick = requestAnimationFrame(fill); };
      addEventListener('scroll', whoScroll, { passive: true });
      fill();
    } else if (tl) { tl.style.setProperty('--tl', 1); tl.querySelectorAll(':scope > li').forEach((li) => li.classList.add('lit')); }
    if (matchMedia('(hover: hover)').matches && !reduceMotion()) {
      main.querySelector('.who').addEventListener('pointermove', (e) => {
        const p = e.target.closest && e.target.closest('.panel');
        if (!p) return;
        const r = p.getBoundingClientRect();
        p.style.setProperty('--mx', `${e.clientX - r.left}px`); p.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    }
    // print: load the lazy certificate thumbnails first so the paper copy is complete
    main.querySelector('[data-print]')?.addEventListener('click', () => {
      const imgs = [...main.querySelectorAll('img[loading="lazy"]')];
      imgs.forEach((im) => { im.loading = 'eager'; });
      Promise.race([Promise.all(imgs.map((im) => (im.complete ? 0 : new Promise((r) => { im.onload = im.onerror = r; })))), new Promise((r) => setTimeout(r, 3000))]).then(() => print());
    });
    if (location.hash) setTimeout(() => scrollToHash(location.hash), 80); else scrollTo(0, 0);
  }

  // Home hero: interactive diagram of the three goals around the job-ready target
  const HX = [
    { href: '?courses', icon: 'layers', t: 'Learn', goal: 'Understand how networks, systems and attacks work, so every alert you see makes sense.', go: 'Open the courses' },
    { href: 'labs/', icon: 'flask', t: 'Practice', goal: 'Turn knowledge into skill: build your own SOC lab, then detect and investigate real attacks in a SIEM.', go: 'Open the labs' },
    { href: '?interview', icon: 'qa', t: 'Interview', goal: 'Explain what you know clearly and confidently, the way SOC interviewers expect.', go: 'Open the interview questions' },
  ];
  function hxDiagram() {
    const cx = 210, cy = 160, R = 120, r = 34;
    const at = (deg, rad = R) => [cx + rad * Math.cos(deg * Math.PI / 180), cy + rad * Math.sin(deg * Math.PI / 180)];
    const ang = [-150, -30, 90];
    const f = (n) => n.toFixed(1);
    const arc = (a1, a2) => { const [x1, y1] = at(a1); const [x2, y2] = at(a2); return `M${f(x1)} ${f(y1)} A${R} ${R} 0 0 1 ${f(x2)} ${f(y2)}`; };
    const ring = ang.map((a, k) => `<path class="hx-ring" d="${arc(a + 24, (k < 2 ? ang[k + 1] : ang[0] + 360) - 26)}" marker-end="url(#hx-arrow)"/>`).join('');
    const nodes = HX.map((n, k) => {
      const [x, y] = at(ang[k]);
      const [sx, sy] = at(ang[k], R - r - 2);
      const [ex, ey] = at(ang[k], 46);
      const [lx, ly] = at(ang[k], R + r + 16);
      const anchor = k === 0 ? 'end' : k === 1 ? 'start' : 'middle';
      return `<path class="hx-spoke" data-k="${k}" d="M${f(sx)} ${f(sy)} L${f(ex)} ${f(ey)}"/>
        <a class="hx-node" data-k="${k}" href="${n.href}" aria-label="${n.t}: ${n.goal}">
          <circle class="hx-halo" cx="${f(x)}" cy="${f(y)}" r="${r + 8}"/>
          <circle class="hx-dot" cx="${f(x)}" cy="${f(y)}" r="${r}"/>
          <g class="hx-ico" transform="translate(${f(x - 13)} ${f(y - 13)}) scale(1.0833)">${I[n.icon]}</g>
          <text class="hx-lbl" x="${f(lx)}" y="${f(k === 2 ? ly + 6 : ly + 5)}" text-anchor="${anchor}">${n.t}</text>
        </a>`;
    }).join('');
    return `<aside class="hx-card hx-dia" aria-label="How the platform works" data-active="0">
            <p class="hx-card-h">How it works</p>
            <div class="hx-body">
            <svg class="hx-svg" viewBox="0 22 420 330" role="group" aria-label="Learn, practice and prepare for the interview to become a job-ready SOC analyst">
              <defs><marker id="hx-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1 L8 5 L1 9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>
              ${ring}${nodes}
              <g class="hx-core"><circle cx="${cx}" cy="${cy}" r="44"/><g class="hx-ico" transform="translate(${cx - 11} ${cy - 30}) scale(.9167)">${I.shield}<path d="m9 12 2 2 4-4"/></g>
                <text class="hx-core-lbl" x="${cx}" y="${cy + 10}" text-anchor="middle">JOB&#8209;READY</text><text class="hx-core-sub" x="${cx}" y="${cy + 25}" text-anchor="middle">SOC Analyst</text></g>
            </svg>
            <div class="hx-info" aria-live="polite">${hxInfo(0)}</div>
            </div>
          </aside>`;
  }
  const hxInfo = (k) => { const n = HX[k]; return `<p class="hx-info-h"><em>0${k + 1}</em>${n.t}</p><p class="hx-info-g">${n.goal}</p><a class="hx-info-go" href="${n.href}">${n.go}${ic('chev', 'i hx-go')}</a>`; };
  function hxBind(root) {
    const card = root.querySelector('.hx-dia');
    if (!card) return;
    const info = card.querySelector('.hx-info');
    let cur = 0, timer = null;
    const set = (k) => { if (k === cur) return; cur = k; card.dataset.active = k; info.innerHTML = hxInfo(k); };
    const stop = () => { clearInterval(timer); timer = null; };
    card.querySelectorAll('.hx-node').forEach((a) => {
      const k = +a.dataset.k;
      a.addEventListener('mouseenter', () => { stop(); set(k); });
      a.addEventListener('focus', () => { stop(); set(k); });
    });
    card.addEventListener('pointerdown', stop);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(() => { if (!document.body.contains(card)) return stop(); set((cur + 1) % HX.length); }, 4000);
  }

  function renderHome() {
    setTitle('');
    const total = DATA.tracks.reduce((a, t) => a + t.count, 0);
    const readTotal = DATA.tracks.reduce((a, t) => a + readCount(t), 0);
    const picks = pickList();
    const last = store.get('last', null);
    const lastT = last && trackBy(last.t);
    const lastN = lastT && flatNotes(lastT).find((n) => n.path === last.n);
    // a reader with no note yet starts at the first note of their starting point (Roadmap), or of the path
    const startT = trackBy(startCourse()) || DATA.tracks[0];
    const next = lastN ? { t: lastT, n: lastN } : { t: startT, n: flatNotes(startT)[0] };

    main.innerHTML = `
    <div class="page home3">
      <section class="welcome profile reveal" id="about">
        <div class="profile-bg" aria-hidden="true"><span class="beam"></span><span class="beam b2"></span></div>
        <div class="welcome-me hero-x">
          <div class="hx-main">
            <p class="hx-eyebrow">${ic('shield')}Free SOC learning platform</p>
            <h1>Become a job&#8209;ready <span class="hx-accent">SOC Analyst</span></h1>
            <p class="hx-lead">Everything you need to land your first SOC role, in one structured path, from your first networking lesson to your first interview.</p>
            <div class="actions">
              <a class="btn primary" href="?roadmap">${ic('route')}Start the roadmap</a>
              <a class="btn btn-who" href="whoami/" title="About the author">${ic('term')}<code>whoami</code></a>
            </div>
          </div>
          ${hxDiagram()}
        </div>
      </section>

      <section class="stat-row three" aria-label="What the site holds">
        <a class="stat stat-big reveal" href="?courses"><span class="stat-ico">${ic('layers')}</span><span><small>Courses</small><b data-count="${DATA.tracks.length}">${DATA.tracks.length}</b><em>${total} notes, from networking basics to SANS SEC450</em></span><span class="stat-go">${ic('chev')}</span></a>
        ${LABS.labs.length ? `<a class="stat stat-big reveal" style="--d:1" href="labs/"><span class="stat-ico">${ic('flask')}</span><span><small>Hands-on labs</small><b data-count="${LABS.labs.length}">${LABS.labs.length}</b><em>Step by step on your own virtual machines</em></span><span class="stat-go">${ic('chev')}</span></a>` : ''}
        <a class="stat stat-big reveal" style="--d:2" href="?interview"><span class="stat-ico">${ic('qa')}</span><span><small>Interview questions</small><b class="iv-total">&nbsp;</b><em>With model answers and a mock interview mode</em></span><span class="stat-go">${ic('chev')}</span></a>
      </section>

      <section class="duo">
        <div class="panel reveal continue">
          <div class="panel-head"><span class="panel-ico">${ic('book')}</span><div><h2>${lastN ? 'Continue where you stopped' : 'Where to begin'}</h2><p>${lastN ? 'Your last note in this browser' : startCourse() ? 'The first note of your starting point' : 'The first note on the path'}</p></div>${lastN ? '' : `<a class="panel-link" href="?roadmap#start">${startCourse() ? 'Change' : 'Not sure? Find your level'}${ic('chev')}</a>`}</div>
          <a class="continue-card" data-c="${next.t.slug}" href="${noteHref(next.t, next.n.path)}">
            <span class="cc-art">${V.courseArt(next.t.slug)}</span>
            <span class="cc-text"><small>${esc(next.t.name)} / ${esc(next.n.section)}</small><b>${esc(nameOf(next.n))}</b></span>
            <span class="cc-go">${ic('chev')}</span>
          </a>
          ${(() => { const all = flatNotes(next.t); const k = all.findIndex((x) => x.path === next.n.path); const up = all.slice(k + 1, k + 4); return up.length ? `
          <p class="up-h">Up next in ${esc(next.t.name)}</p>
          <ol class="up-next" data-c="${next.t.slug}">${up.map((u, j) => `<li><a href="${noteHref(next.t, u.path)}"${isRead(next.t, u.path) ? ' class="read"' : ''}><span class="idx">${String(k + j + 2).padStart(2, '0')}</span><span class="c-title">${esc(nameOf(u))}</span></a></li>`).join('')}</ol>` : ''; })()}
        </div>
        <div class="panel reveal path-panel" style="--d:1">
          ${(() => {
            const tr = DATA.tracks, nLabs = LABS.labs.length, labsDone = labsFinished();
            const pct = pathPct();
            const si = Math.max(0, tr.findIndex((t) => t.slug === startCourse()));
            const cur = tr.findIndex((t, i) => i >= si && readCount(t) < t.count);
            const mods = pathMods();
            const where = cur >= 0 ? `Module ${cur + 1} of ${mods}: <b>${esc(tr[cur].name)}</b>`
              : nLabs && labsDone < nLabs ? `Module ${tr.length + 1} of ${mods}: <b>Hands-on Labs</b>` : `Module ${mods} of ${mods}: <b>Interview practice</b>`;
            return `
          <div class="panel-head"><span class="panel-ico">${ic('route')}</span><div><h2>Your path</h2><p>SOC Analyst Roadmap</p></div><a class="panel-link" href="?roadmap">Roadmap${ic('chev')}</a></div>
          <div class="pp-top">
            <div class="rp-ring pp-ring" style="--p:${pct}"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/><circle cx="60" cy="60" r="52" class="fg" pathLength="100"/></svg><span><b>${pct}%</b><small>complete</small></span></div>
            <div class="pp-where"><small>You are at</small><p>${where}</p></div>
          </div>
          <ul class="rp-counts pp-counts">
            <li><span>Notes read</span><b>${readTotal}<small> / ${total}</small></b></li>
            ${nLabs ? `<li><span>Labs completed</span><b>${labsDone}<small> / ${nLabs}</small></b></li>` : ''}
            <li><span>Interview questions practised</span><b id="ivh-n">${ivSeen.size}</b><i id="ivh-bar" hidden></i></li>
          </ul>
          <div class="pp-go"><a class="btn primary" href="?roadmap">${ic('route')}Open the roadmap</a><a class="btn" href="?interview&amp;mock">${ic('qa')}Mock interview</a></div>
          <p class="fine">Saved in this browser only. <a href="?roadmap#backup">Back it up</a> to keep it or move it to another device.</p>`;
          })()}
        </div>
      </section>


      <section class="block" aria-labelledby="picks-h">
        <div class="section-head reveal"><div><h2 id="picks-h">Essential reading</h2><p>Eight notes every SOC analyst should know, from all four courses.</p></div><a class="panel-link" href="?courses">All ${total} notes${ic('chev')}</a></div>
        <div class="picks">${picks.map((p, k) => `
          <a class="pick tilt reveal" style="--d:${k % 4}" data-c="${p.t}" href="${noteHref(p.track, p.n)}">
            <span class="pick-ico">${V.icon(p.icon)}</span>
            <span class="pick-course">${esc(p.track.name)}</span>
            <strong>${esc(nameOf(p.note))}</strong>
            <span class="pick-hook">${esc(p.hook)}</span>
          </a>`).join('')}
        </div>
      </section>

      ${(() => { const fresh = DATA.tracks.flatMap((t) => flatNotes(t).map((n) => ({ t, n }))).filter((x) => x.n.added).sort((a, b) => b.n.added.localeCompare(a.n.added) || nameOf(a.n).localeCompare(nameOf(b.n))).slice(0, 4); return fresh.length ? `
      <section class="block" aria-labelledby="fresh-h">
        <div class="section-head reveal"><div><h2 id="fresh-h">Latest notes</h2><p>The newest additions to the courses.</p></div><a class="panel-link" href="?new">What's new${ic('chev')}</a></div>
        <ul class="wn-list fresh">${fresh.map(({ t, n }, k) => `
          <li class="reveal" style="--d:${k}"><a class="wn-row" data-c="${t.slug}" href="${noteHref(t, n.path)}">
            <time datetime="${n.added}">${fmtDate(n.added)}</time>
            <span class="wn-text"><b dir="auto">${esc(nameOf(n))}</b><small>${esc(t.name)} · ${esc(n.section)}</small></span>
            ${ic('chev', 'i wn-go')}
          </a></li>`).join('')}
        </ul>
      </section>` : ''; })()}

      ${LABS.labs.length ? `
      <section class="block home-labs" aria-labelledby="labs-h">
        <div class="section-head reveal"><div><h2 id="labs-h">Latest labs</h2><p>The newest additions to the labs.</p></div><a class="panel-link" href="labs/">${LABS.labs.length > 1 ? `All ${LABS.labs.length} labs` : 'All labs'}${ic('chev')}</a></div>
        <div class="labs-list">${[...LABS.labs].sort((a, b) => (b.added || '').localeCompare(a.added || '')).slice(0, 2).map((l, k) => labCard(l, k, true)).join('')}</div>
      </section>` : ''}

      ${STARS.length ? `
      <section class="block" id="stars" aria-labelledby="stars-h">
        <div class="section-head reveal"><h2 id="stars-h">Your stars</h2><a class="panel-link" href="?starred">All ${STARS.length} starred${ic('chev')}</a></div>
        ${starList(STARS.slice(0, 6))}
      </section>` : ''}

    </div>`;
    V.enhance(main);
    hxBind(main);
    // the practice card's total comes from the questions file, fetched after the page is drawn
    const ivFill = (n) => { main.querySelectorAll('.iv-total').forEach((x) => { x.textContent = n; }); const el = main.querySelector('#ivh-n'); if (!el) return; const d = IV.questions.filter((q) => ivSeen.has(q.id)).length; el.innerHTML = `${d}<small> / ${n}</small>`; main.querySelector('#ivh-bar').style.setProperty('--w', `${Math.round((d / n) * 100)}%`); };
    if (IV) ivFill(IV.questions.length);
    else loadIvCore().then(() => ivFill(IV.questions.length)).catch(() => {});
    if (location.hash) setTimeout(() => scrollToHash(location.hash), 50); else scrollTo(0, 0);
  }

  /* ---------- search (top bar, every page) ---------- */
  let ivSearchLoad = null;
  (function wireSearch() {
    const input = document.getElementById('q');
    const list = document.getElementById('results');
    let hits = [], sel = -1;
    // every searched word highlighted in one pass, so a short word ("a") never matches inside an earlier <mark>
    const mark = (text, words) => {
      const ws = words.filter(Boolean).sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      if (!ws.length) return esc(text);
      const re = new RegExp(`(${ws.join('|')})`, 'ig');
      return String(text).split(re).map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
    };
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      if (!q || !DATA) { list.hidden = true; input.setAttribute('aria-expanded', 'false'); return; }
      const words = q.split(/\s+/);
      if (!HEADS.size) loadHeads()?.then(() => { if (HEADS.size && document.activeElement === input && input.value.trim()) draw(); });
      // a note matches when every word is in its title, course, section or one of its headings;
      // title matches come first, and a heading match links straight to that section
      hits = INDEX.map((x) => {
        const hs = headsOf(x.track, x.note.path);
        const all = `${x.hay} ${hs.join(' ').toLowerCase()}`;
        if (!words.every((w) => all.includes(w))) return null;
        const inTitle = words.every((w) => x.hay.includes(w));
        let head = -1, best = 0;
        if (!inTitle) hs.forEach((h, i) => { const l = h.toLowerCase(), c = words.filter((w) => l.includes(w)).length; if (c > best) { best = c; head = i; } });
        let href = noteHref(x.track, x.note.path);
        if (head >= 0) { const s = slugger(); const ids = hs.map((h) => s(h)); href += `#${encodeURIComponent(ids[head])}`; }
        const score = (x.note.title.toLowerCase().includes(q) ? 4 : 0) + (inTitle ? 2 : 0) + (head >= 0 && hs[head].toLowerCase().includes(q) ? 1 : 0);
        return { ...x, hs, head, href, score };
      }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 8);
      // labs: a lab matches on its title, summary, tools, category or one of its task titles; a task match opens that task
      const labHits = LABS.labs.map((l) => {
        const cat = (LABS.categories.find((c) => c.id === l.category) || {}).name || '';
        const hay = [l.title, l.summary, cat, ...(l.tools || []), 'lab'].join(' ').toLowerCase();
        const steps = l.steps || [];
        const all = `${hay} ${steps.join(' ').toLowerCase()}`;
        if (!words.every((w) => all.includes(w))) return null;
        let step = -1;
        if (!words.every((w) => hay.includes(w))) { let best = 0; steps.forEach((t, i) => { const c = words.filter((w) => t.toLowerCase().includes(w)).length; if (c > best) { best = c; step = i; } }); }
        return { lab: l, cat, step, href: `labs/${l.slug}/${step >= 0 ? `#task-${step + 1}` : ''}`, score: l.title.toLowerCase().includes(q) ? 5 : 3 };
      }).filter(Boolean);
      if (labHits.length) hits = [...labHits.filter((h) => h.score >= 5), ...hits.filter((h) => h.score >= 4), ...labHits.filter((h) => h.score < 5), ...hits.filter((h) => h.score < 4)].slice(0, 8);
      // interview questions whose question matches, in the language on screen (loaded on the first search)
      if (IV && IV.has[ivLang()]) {
        const qh = IV.questions.filter((x) => { const L = x[ivLang()]; if (!L) return false; const t = L.q.toLowerCase(); return words.every((w) => t.includes(w)); }).slice(0, 4);
        hits = hits.concat(qh.map((x) => ({ iq: x, href: `?interview&q=${encodeURIComponent(x.id)}` })));
      } else if (q.length > 1 && !ivSearchLoad) {
        ivSearchLoad = loadInterview().then(() => { if (document.activeElement === input && input.value.trim()) draw(); }).catch(() => { ivSearchLoad = null; });
      }
      sel = hits.length ? 0 : -1;
      list.innerHTML = hits.length
        ? hits.map((h, i) => h.lab ? `<li role="none"><a href="${h.href}" tabindex="-1" role="option" id="r${i}" aria-selected="${i === sel}">
            <span class="r-title"><span class="r-iq r-lab">${ic('flask')}</span><span>${mark(h.lab.title, words)}</span></span>
            ${h.step >= 0 ? `<span class="r-head">Task ${h.step + 1}: ${mark(h.lab.steps[h.step], words)}</span>` : ''}
            <small>Lab · ${esc(h.cat)} · ${esc(h.lab.difficulty)}</small></a></li>` : h.iq ? `<li role="none"${i && !hits[i - 1].iq ? ' class="r-first-iq"' : ''}><a href="${h.href}" tabindex="-1" role="option" id="r${i}" aria-selected="${i === sel}">
            <span class="r-title"><span class="r-iq">${ic('qa')}</span><span${ivLang() === 'ar' ? ' dir="rtl" lang="ar"' : ''}>${mark(h.iq[ivLang()].q.replace(/`/g, ''), words)}</span></span>
            <small>Interview question · ${esc((IV.topics.find((x) => x.id === h.iq.topic) || {}).en || '')} · ${esc(h.iq.level)}</small></a></li>` : `<li role="none"><a href="${h.href}" tabindex="-1" role="option" id="r${i}" aria-selected="${i === sel}">
            <span class="r-title"><span>${mark(h.note.title, words)}</span>${starMark(h.track, h.note.path)}${isRead(h.track, h.note.path) ? `<span class="r-read">${ic('check')}</span>` : ''}</span>
            ${h.head >= 0 ? `<span class="r-head">${mark(h.hs[h.head], words)}</span>` : ''}
            <small>${esc(h.track.name)} / ${esc(h.note.section)}</small></a></li>`).join('')
        : `<li class="none">Nothing matches "${esc(input.value.trim())}". Try a shorter word, like "DNS" or "hash".</li>`;
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      input.setAttribute('aria-activedescendant', sel >= 0 ? 'r0' : '');
    };
    const move = (d) => {
      if (!hits.length) return;
      sel = (sel + d + hits.length) % hits.length;
      list.querySelectorAll('[role="option"]').forEach((o, i) => o.setAttribute('aria-selected', i === sel));
      input.setAttribute('aria-activedescendant', `r${sel}`);
    };
    input.addEventListener('input', draw);
    input.addEventListener('focus', draw);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
      else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); list.hidden = true; input.blur(); go(hits[sel].href); }
      else if (e.key === 'Escape') { input.value = ''; draw(); input.blur(); }
    });
    list.addEventListener('click', () => { list.hidden = true; input.value = ''; });
    document.addEventListener('click', (e) => { if (!e.target.closest('.top-search')) list.hidden = true; });
    document.addEventListener('keydown', (e) => {
      const typing = /input|textarea/i.test(document.activeElement.tagName) || document.activeElement.isContentEditable;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); input.focus(); input.select(); return; }
      if (e.key === '/' && document.activeElement !== input && !typing) { e.preventDefault(); input.focus(); }
      // ← and → open the previous and next note, when nothing else on the page is using the keys
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && qp().get('n')) {
        const busy = document.activeElement && document.activeElement !== document.body && document.activeElement.closest('figure, .diagram, .table, pre, [role="dialog"], .lightbox, input, select');
        if (busy || document.querySelector('.lightbox:not([hidden]), dialog[open]')) return;
        const a = main.querySelector(e.key === 'ArrowLeft' ? '.tr-pager a:not(.nx)' : '.tr-pager a.nx');
        if (a) { e.preventDefault(); go(a.getAttribute('href')); }
      }
    });
  })();

  /* ---------- course page ---------- */
  const TOPIC_ICONS = [
    [/crypt|encrypt|hash|pki|certif/i, 'lock'], [/attack|exploit|threat|enemy|malware/i, 'bug'],
    [/web|http|owasp|dns/i, 'globe'], [/firewall|ids|ips/i, 'shield'], [/network|protocol|tcp|osi|traffic/i, 'net'],
    [/operating|linux|windows|host|endpoint|os\b/i, 'monitor'], [/log|event|siem|forensic|file/i, 'log'],
    [/framework|mitre|kill|defen|control|security/i, 'shield'],
  ];
  const topicIcon = (name) => (TOPIC_ICONS.find(([re]) => re.test(name)) || [0, 'layers'])[1];
  const SHOW = 6;
  // a course with only a couple of big folders is split one level deeper, so each topic stays readable
  function topicsOf(t) {
    if (t.sections.length >= 4 || t.sections.every((s) => s.notes.length <= 12)) return t.sections.map((s) => ({ name: s.name, notes: s.notes.map((n) => ({ ...n, tagSub: n.sub })) }));
    const out = [];
    t.sections.forEach((s) => {
      const groups = new Map();
      s.notes.forEach((n) => {
        const k = n.sub[0] || s.name;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push({ ...n, tagSub: n.sub.slice(1) });
      });
      groups.forEach((notes, name) => out.push({ name, notes }));
    });
    return out;
  }

  function renderTrack(t) {
    setTitle(t.name);
    const d = readCount(t);
    const pct = Math.round((d / t.count) * 100);
    const topics = topicsOf(t);
    main.innerHTML = `
    <div class="page course-page" data-c="${t.slug}">
${trail([{ href: '?courses', label: 'Courses' }], esc(t.name))}
      <header class="course-hero reveal">
        <div class="ch-text">
          <h1>${esc(t.name)}</h1>
          <p class="ar" dir="rtl" lang="ar">${esc(t.ar)}</p>
          <p class="blurb">${esc(t.blurb)}</p>
          <div class="ch-stats">
            <div><b data-count="${t.count}">${t.count}</b><span>Notes</span></div>
            <div><b data-count="${topics.length}">${topics.length}</b><span>Topics</span></div>
          </div>
          ${(() => {
            const i = DATA.tracks.indexOf(t), prev = DATA.tracks[i - 1], nxt = DATA.tracks[i + 1];
            const crumb = (x) => `<a href="?t=${x.slug}" data-c="${x.slug}"><span class="cg-num">${DATA.tracks.indexOf(x) + 1}</span>${esc(x.name)}</a>`;
            return `<dl class="ch-glance">
            <div data-level-box hidden><dt>${ic('gauge')}Level</dt><dd data-level="${t.slug}"></dd></div>
            <div><dt>${ic('book')}Before this course</dt><dd>${prev ? crumb(prev) : 'None, the path starts here'}</dd></div>
            <div><dt>${ic('chev', 'i cg-next')}After this course</dt><dd>${nxt ? crumb(nxt) : LABS.labs.length ? '<a href="?roadmap#step-labs">Hands-on Labs</a>' : '<a href="?interview">Interview practice</a>'}</dd></div>
            <div><dt>${ic('route')}On the roadmap</dt><dd><a href="?roadmap#step-${i + 1}">Module ${i + 1} of ${pathMods()}</a></dd></div>
          </dl>`;
          })()}
          ${(() => {
            const flat = flatNotes(t), last = store.get('last', null);
            const lastN = last && last.t === t.slug && flat.find((x) => x.path === last.n);
            const nextN = (lastN && !isRead(t, lastN.path) && lastN) || flat.find((x) => !isRead(t, x.path)) || flat[0];
            const [label, verb] = d === 0 && !lastN ? ['Start with', 'Start the course'] : d === t.count ? ['You finished every note. Start again with', 'Read again'] : ['Continue with', 'Continue'];
            return `<div class="ch-go">
            <div class="ring" style="--p:${pct}"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"/><circle cx="20" cy="20" r="16" class="fg"/></svg><span><b>${pct}%</b><small>${d}/${t.count} read</small></span></div>
            <div class="ch-next"><small>${label}</small><b dir="auto">${esc(nameOf(nextN))}</b></div>
            <a class="btn primary" href="${noteHref(t, nextN.path)}">${verb}${ic('chev', 'i go-r')}</a>
          </div>`;
          })()}
          ${t.status ? `<div class="ch-links"><span class="status">${esc(t.status)}</span></div>` : ''}
        </div>
        ${V.courseMap(t.slug, topics.map((s) => ({ name: s.name, count: s.notes.length })))}
      </header>

      <div class="topic-bar">
        <nav class="topic-chips" aria-label="Topics in this course">
          ${topics.map((s, i) => `<a href="#topic-${i}">${ic(topicIcon(s.name))}<span>${esc(s.name)}</span><small>${s.notes.length}</small></a>`).join('')}
        </nav>
        <label class="topic-filter">${ic('search')}<input type="search" id="tfilter" placeholder="Filter ${t.count} notes" autocomplete="off" spellcheck="false" aria-label="Filter the notes in this course"></label>
      </div>
      <p class="filter-empty" id="tempty" hidden>No note in this course matches that. Try the search at the top for all courses.</p>

      <div class="topics">
        ${topics.map((s, i) => {
          const done = s.notes.filter((n) => isRead(t, n.path)).length;
          return `
          <section class="topic reveal" id="topic-${i}" style="--d:${i % 2}">
            <header class="topic-head">
              <span class="topic-ico">${ic(topicIcon(s.name))}</span>
              <div class="topic-title"><h2>${esc(s.name)}</h2><p>${plural(s.notes.length, 'note')}</p></div>
              <div class="topic-prog"><span>${done}/${s.notes.length}</span><span class="pbar thin"><i style="--w:${Math.round((done / s.notes.length) * 100)}%"></i></span></div>
            </header>
            <ol class="topic-list">${s.notes.map((n, k) => `
              <li${k >= SHOW ? ' class="more" hidden' : ''}><a href="${noteHref(t, n.path)}" class="${isRead(t, n.path) ? 'read' : ''}" data-hay="${esc([n.title, ...n.sub, s.name].join(' ').toLowerCase())}">
                <span class="idx">${isRead(t, n.path) ? ic('check', 'tick') : String(k + 1).padStart(2, '0')}</span>
                <span class="c-title">${n.tagSub.length ? `<span class="tag">${esc(n.tagSub.join(' / '))}</span>` : ''}${esc(n.title)}${starMark(t, n.path)}</span>
                <span class="go" aria-hidden="true">${ic('chev')}</span>
              </a></li>`).join('')}
            </ol>
            ${s.notes.length > SHOW ? `<button class="topic-more" type="button" aria-expanded="false">Show ${s.notes.length - SHOW} more</button>` : ''}
          </section>`;
        }).join('')}
      </div>
    </div>`;
    V.enhance(main);
    V.mapFx(main);
    fillLevels(main);
    if (location.hash) setTimeout(() => scrollToHash(location.hash), 60); else scrollTo(0, 0);

    // the map and the cards light each other up
    const pair = (i, on) => {
      main.querySelector(`#topic-${i}`)?.classList.toggle('hot', on);
      main.querySelectorAll(`.cmap [data-t="${i}"]`).forEach((el) => el.classList.toggle('hot', on));
    };
    main.querySelectorAll('.cmap [data-t]').forEach((el) => {
      el.addEventListener('pointerenter', () => pair(el.dataset.t, true));
      el.addEventListener('pointerleave', () => pair(el.dataset.t, false));
      el.addEventListener('focus', () => pair(el.dataset.t, true));
      el.addEventListener('blur', () => pair(el.dataset.t, false));
    });
    main.querySelectorAll('.topic').forEach((sec, i) => {
      sec.addEventListener('pointerenter', () => pair(i, true));
      sec.addEventListener('pointerleave', () => pair(i, false));
    });

    main.querySelectorAll('.topic-more').forEach((btn) => btn.addEventListener('click', () => {
      const open = btn.getAttribute('aria-expanded') !== 'true';
      btn.closest('.topic').querySelectorAll('li.more').forEach((li) => { li.hidden = !open; });
      btn.setAttribute('aria-expanded', String(open));
      btn.textContent = open ? 'Show less' : `Show ${btn.closest('.topic').querySelectorAll('li.more').length} more`;
    }));
    const f = document.getElementById('tfilter');
    f.addEventListener('input', () => {
      const q = f.value.trim().toLowerCase();
      let any = false;
      main.querySelectorAll('.topic').forEach((sec) => {
        let hits = 0;
        sec.querySelectorAll('li').forEach((li) => {
          const ok = !q || li.firstElementChild.dataset.hay.includes(q);
          li.hidden = q ? !ok : li.classList.contains('more') && sec.querySelector('.topic-more')?.getAttribute('aria-expanded') !== 'true';
          if (ok) hits += 1;
        });
        sec.hidden = !!q && !hits;
        sec.classList.toggle('filtering', !!q);
        if (hits) any = true;
      });
      document.getElementById('tempty').hidden = any;
    });
  }

  /* ---------- note page ---------- */
  function slugger() {
    const seen = new Map();
    return (text) => {
      const s = text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
      const c = seen.get(s);
      seen.set(s, c === undefined ? 0 : c + 1);
      return c === undefined ? s : `${s}-${c + 1}`;
    };
  }

  /* ---------- the lesson card: every note opens the same way ---------- */
  // goal, level, prerequisites and what you can do by the end. The note's own info table and
  // "Learning Objectives" section are used when it has them, otherwise data/lessons.json.
  let LESSONS = {};
  let lessonsP = null;
  const loadLessons = () => lessonsP || (lessonsP = fetch('data/lessons.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).then((d) => { LESSONS = d || {}; }).catch(() => {}));
  // note titles named in a prerequisite become links to those notes. A title is matched however it is
  // written: "&" or "and", with or without the commas ("Router & Switch Attacks" = "Router and Switch Attacks")
  let TITLES = null;
  const titlePattern = (k) => k.split(/\s+/).map((w, i, all) => (w === '&' || /^and$/i.test(w) ? '(?:&|and)'
    : `${w.replace(/,$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${i < all.length - 1 ? ',?' : ''}`)).join('\\s+');
  function linkTitles(html, t) {
    if (!TITLES) {
      const by = new Map();
      // an "Overview" note goes by its folder's name ("OSI Model", "Transport Layer")
      DATA.tracks.forEach((tr) => flatNotes(tr).forEach((n) => {
        const k = (/^overview$/i.test(n.title.trim()) && n.path.includes('/') ? n.path.split('/').slice(-2, -1)[0] : n.title).trim();
        const nk = k.toLowerCase().replace(/\s*&\s*/g, ' and ').replace(/,/g, '').replace(/\s+/g, ' ');
        if (!by.has(nk)) by.set(nk, { k, list: [] });
        by.get(nk).list.push({ tr, n });
      }));
      // short names count only when they are acronyms ("HMAC", "DMZ"), so a plain word never turns into a link
      TITLES = [...by.values()].filter(({ k }) => k.length > 4 || /^[A-Z][A-Z0-9]{2,}$/.test(k))
        .map(({ k, list }) => ({ k, list, re: k.length > 4
          ? new RegExp(`(?<![\\w&])${titlePattern(k)}(?![\\w&])`)
          // an acronym links only as a whole item of the list ("HMAC"), never inside "TCP/IP" or "how DNS works"
          : new RegExp(`(?<=^|,\\s*)${titlePattern(k)}(?=\\s*(?:,|$))`) }));
    }
    // a title used in two courses ("Understanding DNS") means the one in this note's own course
    const pick = (list) => list.find((x) => x.tr === t) || (list.length === 1 ? list[0] : null);
    const box = document.createElement('div'); box.innerHTML = html;
    const tw = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), nodes = [];
    while (tw.nextNode()) if (!tw.currentNode.parentElement.closest('a')) nodes.push(tw.currentNode);
    nodes.forEach((nd) => {
      let txt = nd.nodeValue; const parts = [];
      for (;;) {
        let best = null;
        for (const e of TITLES) {
          const m = e.re.exec(txt);
          if (!m) continue;
          const v = pick(e.list);
          if (!v) continue;
          if (!best || m.index < best.i || (m.index === best.i && m[0].length > best.s.length)) best = { i: m.index, s: m[0], v };
        }
        if (!best) break;
        parts.push(document.createTextNode(txt.slice(0, best.i)));
        const a = document.createElement('a'); a.href = noteHref(best.v.tr, best.v.n.path); a.textContent = best.s; parts.push(a);
        txt = txt.slice(best.i + best.s.length);
      }
      if (!parts.length) return;
      parts.push(document.createTextNode(txt));
      nd.replaceWith(...parts);
    });
    return box.innerHTML;
  }
  function lessonCard(box, t, path) {
    const top = () => [...box.children].slice(0, 6);
    let level = '', prereq = '', goal = '', objs = null, jx = null;
    const tb = top().find((e) => e.tagName === 'TABLE');
    if (tb) {
      const hs = [...tb.querySelectorAll('th')].map((x) => x.textContent.trim().toLowerCase());
      const row = tb.querySelector('tbody tr');
      if (row && (hs.includes('level') || hs.includes('prerequisites'))) {
        const cell = (k) => (hs.indexOf(k) >= 0 && row.children[hs.indexOf(k)] ? row.children[hs.indexOf(k)].innerHTML.trim() : '');
        level = cell('level'); prereq = cell('prerequisites');
        tb.remove();
      }
    }
    let bq = top().find((e) => e.tagName === 'BLOCKQUOTE');
    if (bq && bq.children.length === 1 && bq.firstElementChild.tagName === 'BLOCKQUOTE') { const inner = bq.firstElementChild; bq.replaceWith(inner); bq = inner; }
    const p0 = bq && bq.firstElementChild, st = p0 && p0.firstChild;
    const LBL = /^[\s:：]*(الهدف من الـ ?Section( ده)?|goal of this section)?[\s:：]*/i;
    // a goal written as a plain paragraph ("الهدف من الـ Section ده: ...") counts too
    const gp = !goal && !(st && st.nodeName === 'STRONG') && top().find((e) => e.tagName === 'P' && /^\s*(الهدف من الـ ?Section|goal of this section)/i.test(e.textContent));
    if (gp) {
      if (gp.firstChild && gp.firstChild.nodeType === 3) gp.firstChild.nodeValue = gp.firstChild.nodeValue.replace(LBL, '');
      goal = `<p>${gp.innerHTML.trim()}</p>`;
      gp.remove();
    } else if (st && st.nodeName === 'STRONG' && /^\s*((the\s+)?goal|objective|الهدف)/i.test(st.textContent)) {
      st.remove();
      while (p0.firstChild && (p0.firstChild.nodeName === 'BR' || (p0.firstChild.nodeType === 3 && !p0.firstChild.nodeValue.replace(LBL, '')))) p0.firstChild.remove();
      if (p0.firstChild && p0.firstChild.nodeType === 3) p0.firstChild.nodeValue = p0.firstChild.nodeValue.replace(LBL, '');
      if (!p0.textContent.trim()) p0.remove();
      goal = bq.innerHTML.trim();
      bq.remove();
    }
    const lo = [...box.querySelectorAll('h2, h3')].find((h) => /^(learning objectives|أهداف التعلم)/i.test(h.textContent.trim()));
    if (lo) {
      jx = lo.dataset.j; objs = [];
      const stop = lo.tagName === 'H2' ? /^H[12]$/ : /^H[123]$/;
      let nx = lo.nextElementSibling;
      while (nx && !stop.test(nx.tagName)) {
        if (/^(UL|OL)$/.test(nx.tagName)) objs.push(...[...nx.children].map((li) => li.innerHTML.trim()));
        const k = nx; nx = nx.nextElementSibling; k.remove();
      }
      lo.remove();
    }
    const L = LESSONS[`${t.slug}|${path}`] || {};
    if (!level && L.level) level = esc(L.level);
    if (!prereq && L.prereq) prereq = esc(L.prereq);
    if (L.objectives) objs = L.objectives.map((x) => esc(x).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>'));
    if (!goal && !level && !prereq && !(objs && objs.length)) return;
    while (box.firstElementChild && box.firstElementChild.tagName === 'HR') box.firstElementChild.remove();
    // a second big title at the top of the note repeats the page title, so it goes too
    const jxs = jx != null ? [jx] : [];
    if (box.firstElementChild && box.firstElementChild.tagName === 'H1') {
      const h = box.firstElementChild;
      if (h.dataset.j != null) jxs.push(h.dataset.j);
      h.remove();
      while (box.firstElementChild && box.firstElementChild.tagName === 'HR') box.firstElementChild.remove();
    }
    const ar = /[\u0600-\u06FF]/.test(goal);
    const lv = level.replace(/<[^>]+>/g, '').trim();
    const none = /^none\b/i.test(prereq.replace(/<[^>]+>/g, '').trim());
    const card = document.createElement('section');
    card.className = 'lesson';
    if (jxs.length) card.dataset.jx = jxs.join(' ');
    card.innerHTML = `
      ${goal ? `<div class="ls-goal" dir="${ar ? 'rtl' : 'ltr'}"${ar ? ' lang="ar"' : ''}>
        <p class="ls-label">${ic('c_target')}<span>${ar ? 'الهدف من الـ Section ده' : 'Goal of this section'}</span></p>
        <div class="ls-text">${goal}</div>
      </div>` : ''}
      ${level || prereq ? `<dl class="ls-facts" dir="ltr">
        ${level ? `<div class="ls-lv"><dt>Level</dt><dd><span class="ls-level ${/begin/i.test(lv) ? 'lv-b' : /adv/i.test(lv) ? 'lv-a' : 'lv-i'}"><i></i><i></i><i></i>${esc(lv)}</span></dd></div>` : ''}
        ${prereq ? `<div class="ls-pre"><dt>Prerequisites</dt><dd>${none ? 'None. You can start with this note.' : linkTitles(prereq, t)}</dd></div>` : ''}
      </dl>` : ''}
      ${objs && objs.length ? `<div class="ls-obj" dir="ltr">
        <p class="ls-label">${ic('check')}<span>By the end of this note, you will be able to</span></p>
        <ul>${objs.map((x) => `<li>${x}</li>`).join('')}</ul>
      </div>` : ''}`;
    box.prepend(card);
  }

  function prepare(html, t, path) {
    const box = document.createElement('div');
    box.innerHTML = html;
    const slug = slugger();
    const dirBase = path.includes('/') ? path.slice(0, path.lastIndexOf('/') + 1) : '';
    // data-j is the heading's place among the note's headings (its table of contents aside): the same number
    // in the Arabic and the English version, which is how a starred section is found in either
    let hj = 0;
    box.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((h) => {
      h.id = slug(h.textContent);
      if (!/^(table of contents|contents|الفهرس|المحتويات|فهرس المحتويات)$/i.test(h.textContent.trim())) h.dataset.j = hj++;
    });
    box.querySelectorAll('h2,h3').forEach((h) => {
      if (/^(table of contents|contents|الفهرس|المحتويات|فهرس المحتويات)$/i.test(h.textContent.trim())) {
        let next = h.nextElementSibling;
        while (next && /^(UL|OL|P|HR)$/.test(next.tagName) && (next.tagName !== 'P' || next.querySelector('a[href^="#"]'))) {
          const kill = next; next = next.nextElementSibling; kill.remove();
          if (kill.tagName === 'UL' || kill.tagName === 'OL') break;
        }
        h.remove();
      }
    });
    lessonCard(box, t, path);
    // headings lose the number typed into the note; sub-headings that were numbered get a small
    // index of their own, counted in order under their section, so the two can never disagree
    {
      const run = { H3: 0, H4: 0 };
      box.querySelectorAll('h2, h3, h4').forEach((h) => {
        if (h.tagName === 'H2') { run.H3 = 0; run.H4 = 0; } else if (h.tagName === 'H3') run.H4 = 0;
        const tn = h.firstChild;
        if (!tn || tn.nodeType !== 3 || !HNUM.test(tn.nodeValue)) return;
        tn.nodeValue = tn.nodeValue.replace(HNUM, '');
        if (h.tagName !== 'H2') { run[h.tagName] += 1; h.dataset.n = run[h.tagName]; h.classList.add('hn'); }
      });
    }
    // a first section named exactly like the note would print the title twice; it reads as the overview
    {
      const n = flatNotes(t).find((x) => x.path === path), h = box.querySelector('h2');
      const norm = (x) => String(x).toLowerCase().replace(/[\u2010-\u2015-]/g, '-').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
      if (n && h && h.firstChild && h.firstChild.nodeType === 3 && h.childNodes.length === 1 && norm(h.textContent) === norm(n.title) && !/^overview$/i.test(n.title.trim())) h.firstChild.nodeValue = 'Overview';
    }
    // a table written only in English reads left to right, even inside an Arabic note
    box.querySelectorAll('table').forEach((tb) => { if (!/[\u0600-\u06FF]/.test(tb.textContent)) tb.setAttribute('dir', 'ltr'); });
    box.querySelectorAll('table').forEach((tb) => { const w = document.createElement('div'); w.className = 'table'; w.tabIndex = 0; tb.replaceWith(w); w.appendChild(tb); });
    // a "**bold**" the Markdown parser left as text (it does that next to Arabic punctuation)
    {
      const tw = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), todo = [];
      while (tw.nextNode()) { const nd = tw.currentNode; if (/\*\*[^*\n]+\*\*/.test(nd.nodeValue) && !nd.parentElement.closest('pre, code')) todo.push(nd); }
      todo.forEach((nd) => {
        const f = document.createDocumentFragment();
        nd.nodeValue.split(/\*\*([^*\n]+)\*\*/).forEach((part, k) => {
          if (!part) return;
          if (k % 2) { const b = document.createElement('strong'); b.textContent = part; f.appendChild(b); } else f.appendChild(document.createTextNode(part));
        });
        nd.replaceWith(f);
      });
    }
    // callouts: GitHub's [!NOTE] kind, and any quote that opens with a bold label ("Goal of this section:")
    const KIND = { NOTE: ['Note', 'c_info'], TIP: ['Tip', 'c_bulb'], IMPORTANT: ['Important', 'c_flag'], WARNING: ['Warning', 'c_alert'], CAUTION: ['Caution', 'c_alert'] };
    const callout = (bq, kind, label, icon) => {
      bq.classList.add('callout', kind);
      const tt = document.createElement('p'); tt.className = 'callout-title';
      tt.innerHTML = `${ic(icon)}<span dir="auto">${esc(label)}</span>`;
      bq.prepend(tt);
    };
    box.querySelectorAll('blockquote').forEach((bq) => {
      const p = bq.querySelector('p');
      if (!p) return;
      const m = p.innerHTML.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(<br>)?\s*/i);
      if (m) {
        const kind = m[1].toUpperCase();
        p.innerHTML = p.innerHTML.slice(m[0].length);
        if (!p.textContent.trim()) p.remove();
        callout(bq, kind.toLowerCase(), KIND[kind][0], KIND[kind][1]);
        return;
      }
      const st = p.firstChild;
      if (!st || st.nodeName !== 'STRONG' || p !== bq.firstElementChild) return;
      const raw = st.textContent.trim(), nx = st.nextSibling;
      const after = nx ? (nx.nodeType === 3 ? nx.nodeValue : nx.nodeName === 'BR' ? '\n' : 'x') : '\n';
      if (raw.length > 44 || !(/[:：]$/.test(raw) || /^\s*[:：]/.test(after) || /^\s*\n/.test(after))) return;
      const label = raw.replace(/\s*[:：]$/, '');
      const [kind, icon] = /^(the\s+)?goal|objective|الهدف/i.test(label) ? ['goal', 'c_target']
        : /warning|caution|danger|تحذير|خطر|انتبه/i.test(label) ? ['warning', 'c_alert']
        : /\btip\b|نصيحة|نصيحه/i.test(label) ? ['tip', 'c_bulb']
        : /^note|ملحوظة|ملحوظه|ملاحظة/i.test(label) ? ['note', 'c_info']
        : /important|مهم/i.test(label) ? ['important', 'c_flag']
        : /mitre/i.test(label) ? ['mitre', 'shield'] : ['key', 'c_key'];
      st.remove();
      while (p.firstChild && (p.firstChild.nodeName === 'BR' || (p.firstChild.nodeType === 3 && !p.firstChild.nodeValue.replace(/^[\s:：]+/, '')))) p.firstChild.remove();
      if (p.firstChild && p.firstChild.nodeType === 3) p.firstChild.nodeValue = p.firstChild.nodeValue.replace(/^[\s:：]+/, '');
      if (!p.textContent.trim()) p.remove();
      callout(bq, kind, label, icon);
    });
    // an analogy gets its own card: the heading and everything under it, up to the next heading
    box.querySelectorAll('h3, h4').forEach((h) => {
      if (!/^(ال)?تشبيه|analogy\s*$|^analogy/i.test(h.textContent.trim())) return;
      const card = document.createElement('aside'); card.className = 'analogy';
      h.before(card);
      let nx = h.nextSibling; card.appendChild(h);
      while (nx && !(nx.nodeType === 1 && /^(H[1-6]|HR)$/.test(nx.tagName))) { const mv = nx; nx = nx.nextSibling; card.appendChild(mv); }
      h.insertAdjacentHTML('afterbegin', ic('c_bulb'));
    });
    box.querySelectorAll('pre > code.language-mermaid').forEach((code) => {
      const fig = document.createElement('figure');
      fig.className = 'diagram'; fig.setAttribute('dir', 'ltr');
      const src = document.createElement('pre');
      src.className = 'mermaid'; src.textContent = dgSource(code.textContent);
      fig.dataset.h = h36(src.textContent);
      fig.id = `diagram-${box.querySelectorAll('figure.diagram').length + 1}`;
      fig.appendChild(src);
      code.parentElement.replaceWith(fig);
    });
    box.querySelectorAll('pre').forEach((pre) => {
      pre.setAttribute('dir', 'ltr');
      if (pre.classList.contains('mermaid') || pre.closest('figure')) return;
      const code = pre.querySelector('code'), lang = code && (code.className.match(/language-([\w+#-]+)/) || [])[1];
      const w = document.createElement('div'); w.className = 'code'; w.setAttribute('dir', 'ltr');
      w.innerHTML = `<div class="code-head"><span>${esc(lang || 'code')}</span><button class="code-copy" type="button" data-copy>${ic('c_copy')}<span>Copy</span></button></div>`;
      pre.replaceWith(w); w.appendChild(pre);
    });
    box.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') || '';
      if (src && !/^(https?:|data:)/i.test(src)) {
        img.src = `${RAW}/${DATA.owner}/${t.repo}/${refOf(t)}/${enc(new URL(src, 'https://x/' + dirBase).pathname.slice(1).split('/').map(decodeURIComponent).join('/'))}`;
      }
      img.loading = 'lazy';
    });
    box.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href');
      if (/^https?:/i.test(href)) { a.target = '_blank'; a.rel = 'noopener'; return; }
      // "#..." stays on the page, and "?t=..." is already a site link (the lesson card makes those)
      if (href.startsWith('#') || href.startsWith('?')) return;
      if (/\.md(#.*)?$/i.test(href)) {
        const [file, hash] = href.split('#');
        const resolved = decodeURIComponent(new URL(file, 'https://x/' + enc(dirBase)).pathname.slice(1));
        a.setAttribute('href', noteHref(t, resolved) + (hash ? '#' + hash : ''));
      }
    });
    const first = box.firstElementChild;
    if (first && first.tagName === 'H1') first.remove();
    return box;
  }

  function noteDir(box) {
    const clone = box.cloneNode(true);
    clone.querySelectorAll('pre, code').forEach((c) => c.remove());
    const txt = clone.textContent;
    const ar = (txt.match(/[\u0600-\u06FF]/g) || []).length;
    const lat = (txt.match(/[A-Za-z]/g) || []).length;
    return ar > lat * 0.35 ? 'rtl' : 'ltr';
  }

  function tocFrom(box) {
    const hs = [...box.querySelectorAll('h2, h3')];
    if (hs.length < 3) return '<div></div>';
    // sections are numbered like in the note; a section's sub-headings show while you are reading it
    const groups = []; let k = 0;
    hs.forEach((h) => {
      if (h.tagName === 'H2') groups.push({ h, num: String(++k).padStart(2, '0'), subs: [] });
      else if (groups.length) groups[groups.length - 1].subs.push(h);
      else groups.push({ h, num: '', subs: [] });
    });
    const link = (h, cls, num) => `<a class="${cls}" href="#${encodeURIComponent(h.id)}">${num ? `<span class="tn">${num}</span>` : ''}<span class="tt">${esc(h.textContent.trim())}</span></a>`;
    return `
      <aside class="toc toc2" aria-label="On this page">
        <div class="toc-head"><button class="toc-toggle" type="button" data-toc-toggle aria-expanded="${!document.body.classList.contains('toc-off')}" aria-label="Hide or show On this page" title="${document.body.classList.contains('toc-off') ? 'Show' : 'Hide'} On this page">${ic('c_list')}</button><h2>On this page</h2><b class="toc-pct">0%</b></div>
        <ol dir="${box.getAttribute('dir') || 'ltr'}">${groups.map((g) => `<li class="tg">${link(g.h, 'l2', g.num)}${g.subs.length ? `<ol class="ts">${g.subs.map((x) => `<li>${link(x, 'l3')}</li>`).join('')}</ol>` : ''}</li>`).join('')}</ol>
      </aside>`;
  }

  // returns { text, en }: en is true when the English version was found and is the text
  async function fetchNote(t, path) {
    const k = `${LANG}:${t.repo}@${refOf(t)}/${path}`;
    if (noteCache.has(k)) return noteCache.get(k);
    // a file pushed a moment ago can be missing from GitHub's file servers for a short while,
    // so a miss is tried again on the branch, and the note itself once more after a pause
    const get = async (p, tries) => {
      for (const [ref, wait] of tries) {
        if (wait) await new Promise((ok) => setTimeout(ok, wait));
        const r = await fetch(`${RAW}/${DATA.owner}/${t.repo}/${ref}/${p}`).catch(() => null);
        if (r && r.ok) return r;
      }
      return null;
    };
    if (LANG === 'en') {
      const r = await get(`.site/en/${h36(`${t.slug}|${path}`)}.md`, [[refOf(t), 0], [DATA.branch, 0]]);
      if (r) { const got = { text: await r.text(), en: true }; noteCache.set(k, got); return got; }
    }
    const res = await get(enc(path), [[refOf(t), 0], [DATA.branch, 0], [refOf(t), 2500]]);
    if (!res) throw new Error('not found');
    const got = { text: await res.text(), en: false };
    noteCache.set(k, got);
    return got;
  }

  // a note with no English version yet says so on its EN button, before anyone presses it
  function markNoEn(t, path, got) {
    const set = (missing) => main.querySelectorAll('.tr-note .lang button[data-lang="en"]').forEach((b) => {
      b.classList.toggle('no-en', missing);
      b.title = missing ? 'This note has no English version yet' : 'Every note in English only';
    });
    if (got && got.en) return set(false);
    Promise.resolve(loadHeads()).then(() => { const e = HEADS.get(key(t, path)); if (e && !Array.isArray(e)) set(!(e.en && e.en.length)); });
  }
  let readWatch = null;
  let trailWatch = null, pinWatch = null;
  async function renderNote(t, path) {
    const all = flatNotes(t);
    const i = all.findIndex((n) => n.path === path);
    // a note the index doesn't know yet (pushed a moment ago) still gets a readable name, never its file name
    const n = all[i] || { title: pretty(path.split('/').pop()), sub: [], section: '', words: 0 };
    setTitle(nameOf(n));
    store.set('last', { t: t.slug, n: path });
    const gh = `https://github.com/${DATA.owner}/${t.repo}/blob/${DATA.branch}/${enc(path)}`;
    const read = isRead(t, path);
    const tops = topicsOf(t);
    const topIdx = tops.findIndex((x) => x.notes.some((m) => m.path === path));

    main.innerHTML = `
    <div class="reader3">
      <article class="note" data-c="${t.slug}">
        ${trail([courseCrumb(t), ...(topIdx >= 0 ? [{ href: `?t=${t.slug}#topic-${topIdx}`, label: tops[topIdx].name }] : [])], `<span dir="auto">${esc(nameOf(n))}</span>`, `<span class="tr-tools">
        <span class="tr-pager">
          ${i > 0 ? `<a href="${noteHref(t, all[i - 1].path)}" aria-label="Previous note: ${esc(nameOf(all[i - 1]))}" title="Previous: ${esc(nameOf(all[i - 1]))}">${ic('chev')}</a>` : `<span class="off">${ic('chev')}</span>`}
          <b>${i + 1} / ${all.length}</b>
          ${i >= 0 && i < all.length - 1 ? `<a class="nx" href="${noteHref(t, all[i + 1].path)}" aria-label="Next note: ${esc(nameOf(all[i + 1]))}" title="Next: ${esc(nameOf(all[i + 1]))}">${ic('chev')}</a>` : `<span class="off nx">${ic('chev')}</span>`}
        </span>${langSwitch('Notes language', true)}</span>`, 'tr-note')}
        <header class="note-head" dir="ltr">
          ${(() => {
            const tops = topicsOf(t);
            let ti = tops.findIndex((x) => x.notes.some((m) => m.path === path)); if (ti < 0) ti = 0;
            const k = Math.max(0, tops[ti].notes.findIndex((m) => m.path === path));
            return V.noteMap(t.slug, tops.map((x) => ({ name: x.name, count: x.notes.length })), ti, k, (j) => `?t=${t.slug}#topic-${j}`);
          })()}
          <h1 dir="auto">${esc(nameOf(n))}</h1>
          <div class="meta">
            <span id="read-chip" class="read-chip done"${read ? '' : ' hidden'}>Read</span>
            ${starBtn({ kind: 'note', t: t.slug, n: path, title: nameOf(n) }, 'star-note', true)}
            <span>Note ${i + 1} of ${all.length}</span>
            ${n.updated ? `<span class="upd" title="Last changed on ${fmtDate(n.updated)}">Updated <time datetime="${n.updated}">${fmtDate(n.updated)}</time></span>` : ''}
          </div>
        </header>
        <div class="prose" id="prose"><div class="skeleton" role="status" aria-label="Loading the note"><i></i><i></i><i></i><i></i></div></div>
        <nav class="pager" aria-label="Previous and next note">
          ${i > 0 ? `<a class="prev" href="${noteHref(t, all[i - 1].path)}"><small>Previous</small>${esc(nameOf(all[i - 1]))}</a>` : '<span></span>'}
          ${i >= 0 && i < all.length - 1 ? `<a class="next" href="${noteHref(t, all[i + 1].path)}"><small>Next</small>${esc(nameOf(all[i + 1]))}</a>` : ''}
        </nav>
        <div class="note-end" dir="ltr">
          <button class="btn mark-read" id="mark-read" type="button" aria-pressed="${read}">${ic('check')}<span>${read ? 'Mark as unread' : 'Mark as read'}</span></button>
          <span class="note-end-hint">Your progress is saved in this browser only. <a href="?roadmap#backup">Back it up</a></span>
        </div>
        ${(() => {
          // more from the same topic: what comes after this note first, then what came before it
          const top = topIdx >= 0 ? tops[topIdx] : null;
          if (!top) return '';
          const k = top.notes.findIndex((m) => m.path === path);
          const rel = [...top.notes.slice(k + 1), ...top.notes.slice(0, Math.max(0, k))].filter((m) => !all[i + 1] || m.path !== all[i + 1].path).slice(0, 3);
          if (!rel.length) return '';
          return `<section class="related" aria-labelledby="rel-h" dir="ltr">
          <h2 id="rel-h">More in ${esc(top.name)}</h2>
          <div class="rel-grid">${rel.map((m) => `<a class="rel${isRead(t, m.path) ? ' read' : ''}" href="${noteHref(t, m.path)}"><span class="rel-ico">${isRead(t, m.path) ? ic('check') : ic('notes')}</span><b dir="auto">${esc(nameOf(m))}</b><small>${isRead(t, m.path) ? 'Read' : esc(top.name)}</small></a>`).join('')}</div>
        </section>`;
        })()}
      </article>
      <div id="toc-slot"></div>
    </div>`;
    V.enhance(main);
    if (!location.hash) scrollTo(0, 0);
    main.querySelector('#mark-read').addEventListener('click', () => { const on = !isRead(t, path); if (readWatch) readWatch.disconnect(); markRead(t, path, on); });
    // once the title has scrolled away, the bar that stays on top shows it
    if (trailWatch) trailWatch.disconnect();
    if (pinWatch) pinWatch.disconnect();
    {
      const b = main.querySelector('.tr-note');
      if (b && 'IntersectionObserver' in window) {
        const sent = document.createElement('i'); sent.className = 'tr-sent'; sent.setAttribute('aria-hidden', 'true'); b.before(sent);
        const off = Math.ceil(parseFloat(getComputedStyle(b).top) || 0) + 1;
        pinWatch = new IntersectionObserver(([e]) => b.classList.toggle('pinned', !e.isIntersecting && e.boundingClientRect.top < off + 8), { rootMargin: `-${off}px 0px 0px 0px` });
        pinWatch.observe(sent);
      }
    }
    const bar = main.querySelector('.tr-note'), h1 = main.querySelector('.note-head h1');
    if ('IntersectionObserver' in window && bar && h1) {
      trailWatch = new IntersectionObserver(([e]) => bar.classList.toggle('stuck', e.intersectionRatio < 1 && e.boundingClientRect.top < 160), { rootMargin: '-150px 0px 0px 0px', threshold: [0, 1] });
      trailWatch.observe(h1);
    }

    const prose = document.getElementById('prose');
    try {
      const [got] = await Promise.all([fetchNote(t, path), loadLessons()]);
      if (qp().get('n') !== path) return;
      if (i < 0) {
        const v = topicOf(got.text);
        if (v) { n.title = v; setTitle(v); main.querySelectorAll('.note-head h1, .tr-note span[dir="auto"]').forEach((el) => { el.textContent = v; }); }
      }
      const html = DOMPurify.sanitize(marked.parse(got.text, { gfm: true, headerIds: false, mangle: false }));
      const box = prepare(html, t, path);
      markNoEn(t, path, got);
      if (LANG === 'en' && !got.en) box.insertAdjacentHTML('afterbegin', '<p class="en-missing">This note isn\'t translated yet, so it is shown in the original Arabic with English terms.</p>');
      const dir = noteDir(box);
      prose.setAttribute('dir', dir);
      prose.setAttribute('lang', dir === 'rtl' ? 'ar' : 'en');
      prose.replaceChildren(...box.childNodes);
      main.querySelector('article.note').setAttribute('dir', dir);
      prose.querySelectorAll(':scope > h2, :scope > h3, :scope > .table, :scope > .diagram, :scope > blockquote, :scope > pre, :scope > ul, :scope > ol').forEach((el) => el.classList.add('reveal'));
      V.reveal(prose);
      // a line that has Arabic in it reads right to left, whatever word it starts with
      if (dir === 'rtl') prose.querySelectorAll('p, li, h2, h3, h4, td, th').forEach((el) => { if (!el.closest('.diagram') && /[\u0600-\u06FF]/.test(el.textContent)) el.classList.add('rtl-line'); });
      document.getElementById('toc-slot').outerHTML = tocFrom(prose);
      { const tc = main.querySelector('.toc'); if (tc) tc.dataset.c = t.slug; }
      readProgress();
      spy();
      // a star on every section, and one waiting for each diagram's toolbar
      const noteLang = got.en ? 'en' : 'mix';
      let lastH = null, dn = 0;
      prose.querySelectorAll('h2, h3, h4, figure.diagram').forEach((el) => {
        if (el.tagName === 'FIGURE') {
          dn += 1;
          const title = lastH ? lastH.dataset.t : nameOf(n);
          el.dataset.starE = JSON.stringify({ kind: 'dg', t: t.slug, n: path, d: dn, h: lastH ? +lastH.dataset.j : -1, title, lang: noteLang });
          return;
        }
        if (el.dataset.j === undefined) return;
        el.dataset.t = el.textContent.trim();
        lastH = el;
        el.insertAdjacentHTML('beforeend', starBtn({ kind: 'sec', t: t.slug, n: path, j: +el.dataset.j, h: +el.dataset.j, title: el.dataset.t, lang: noteLang }, 'star-h'));
        el.insertAdjacentHTML('beforeend', `<button type="button" class="h-link" data-hlink="${el.dataset.j}" aria-label="Copy a link to this section" title="Copy a link to this section">${ic('link')}</button>`);
      });
      drawDiagrams(prose, t, path);
      // "#~s12" is section 12 of this note in whichever language is showing
      const sm = /^#~s(\d+)$/.exec(location.hash);
      if (sm) {
        const h = prose.querySelector(`[data-j="${sm[1]}"]`) || prose.querySelector(`.lesson[data-jx~="${sm[1]}"]`);
        if (h) { if (!h.id) h.id = 'lesson'; history.replaceState({}, '', `${location.pathname}${location.search}#${encodeURIComponent(h.id)}`); }
      }
      if (location.hash) settleHash(location.hash);
      // the note counts as read once its last part has been on screen
      if (readWatch) readWatch.disconnect();
      const pager = main.querySelector('.pager');
      if ('IntersectionObserver' in window && pager) {
        readWatch = new IntersectionObserver((en) => { if (en.some((x) => x.isIntersecting)) { markRead(t, path); readWatch.disconnect(); } });
        setTimeout(() => readWatch && readWatch.observe(pager), 1500);
      }
    } catch (err) {
      prose.innerHTML = `<div class="state"><h1>This note didn't load</h1>
        <p>The note couldn't be fetched. Check your connection and reload the page.</p></div>`;
    }
  }

  /* ---------- diagrams ---------- */
  // Diagrams are drawn ahead of time on GitHub (tools/prerender.mjs) and saved as SVG, one file per note and theme.
  // Anything not found there (a note edited since the last build) is drawn here with the exact same settings.
  const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@11.16.1/dist/mermaid.min.js';
  const ELK_URL = 'https://cdn.jsdelivr.net/npm/@mermaid-js/layout-elk@0.2.3/dist/mermaid-layout-elk.esm.min.mjs';
  const h36 = (str) => { let h = 0; for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; return h.toString(36); };
  const dgSource = (txt) => txt.replace(/\r\n?/g, '\n').trim();
  const isDark = () => {
    const th = document.documentElement.getAttribute('data-theme');
    return th ? th === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  };
  const FONT = '"IBM Plex Sans", "IBM Plex Sans Arabic", system-ui, sans-serif';
  const SCALE = {
    light: ['#e8eefc', '#e3f4ee', '#f3ecfd', '#fdf0e4', '#e6f4f8', '#fbe9ee', '#eef3e3', '#f1edf8', '#e8f0f6', '#fbf3df', '#ecf1f8', '#f5ece6'],
    dark: ['#22325a', '#1d3d35', '#33285a', '#4a3320', '#1c3a46', '#4a2433', '#2f3d22', '#352d4a', '#22364a', '#4a3e1e', '#28334a', '#45302a'],
  };
  const THEME = {
    light: {
      background: 'transparent', fontFamily: FONT, fontSize: '15px',
      primaryColor: '#ffffff', primaryBorderColor: '#c3cee2', primaryTextColor: '#18212f',
      secondaryColor: '#eef2fa', secondaryBorderColor: '#c3cee2', secondaryTextColor: '#18212f',
      tertiaryColor: '#f5f7fc', tertiaryBorderColor: '#d5ddea', tertiaryTextColor: '#18212f',
      mainBkg: '#ffffff', nodeBorder: '#c3cee2', nodeTextColor: '#18212f', textColor: '#18212f', titleColor: '#18212f',
      lineColor: '#7d8aa3', clusterBkg: '#f4f7fc', clusterBorder: '#d3dceb', edgeLabelBackground: '#ffffff',
      noteBkgColor: '#fff7e0', noteBorderColor: '#e9c86b', noteTextColor: '#3d3218',
      actorBkg: '#ffffff', actorBorder: '#c3cee2', actorTextColor: '#18212f', actorLineColor: '#b3bfd4',
      signalColor: '#5f6c84', signalTextColor: '#18212f', labelBoxBkgColor: '#ffffff', labelBoxBorderColor: '#c3cee2',
      labelTextColor: '#18212f', loopTextColor: '#18212f', activationBkgColor: '#eef2fa', activationBorderColor: '#9fb0cc',
      sequenceNumberColor: '#ffffff',
    },
    dark: {
      background: 'transparent', fontFamily: FONT, fontSize: '15px', darkMode: true,
      primaryColor: '#1b2638', primaryBorderColor: '#3a4b68', primaryTextColor: '#e6ecf5',
      secondaryColor: '#222e44', secondaryBorderColor: '#3a4b68', secondaryTextColor: '#e6ecf5',
      tertiaryColor: '#151e2c', tertiaryBorderColor: '#2f3d55', tertiaryTextColor: '#e6ecf5',
      mainBkg: '#1b2638', nodeBorder: '#3a4b68', nodeTextColor: '#e6ecf5', textColor: '#e6ecf5', titleColor: '#e6ecf5',
      lineColor: '#7f8fab', clusterBkg: '#131b28', clusterBorder: '#2f3d55', edgeLabelBackground: '#131b28',
      noteBkgColor: '#2c2614', noteBorderColor: '#7a6327', noteTextColor: '#f3e6c0',
      actorBkg: '#1b2638', actorBorder: '#3a4b68', actorTextColor: '#e6ecf5', actorLineColor: '#3f5070',
      signalColor: '#a3b1c9', signalTextColor: '#e6ecf5', labelBoxBkgColor: '#1b2638', labelBoxBorderColor: '#3a4b68',
      labelTextColor: '#e6ecf5', loopTextColor: '#e6ecf5', activationBkgColor: '#222e44', activationBorderColor: '#4b5f82',
      sequenceNumberColor: '#0e1520',
    },
  };
  ['light', 'dark'].forEach((m) => SCALE[m].forEach((c, i) => {
    THEME[m][`cScale${i}`] = c;
    THEME[m][`cScaleLabel${i}`] = m === 'dark' ? '#e6ecf5' : '#18212f';
  }));
  const mmConfig = (mode) => ({
    startOnLoad: false, securityLevel: 'strict', theme: 'base', themeVariables: THEME[mode],
    fontFamily: FONT,
    flowchart: { htmlLabels: true, useMaxWidth: true, curve: 'basis', padding: 14, nodeSpacing: 46, rankSpacing: 58, diagramPadding: 12 },
    sequence: { useMaxWidth: true, mirrorActors: false, actorMargin: 64, boxMargin: 10, messageFontSize: 14, noteFontSize: 14, actorFontSize: 15 },
    mindmap: { useMaxWidth: true, padding: 14 },
  });

  let mermaidReady = null;
  function loadMermaid() {
    if (!mermaidReady) {
      mermaidReady = new Promise((resolve, reject) => {
        const sc = document.createElement('script');
        sc.src = MERMAID_URL;
        // switch off the library's own auto-run straight away, before the page 'load' event can trigger it
        sc.onload = () => { try { window.mermaid.initialize({ startOnLoad: false }); } catch (e) { /* */ } resolve(window.mermaid); };
        sc.onerror = () => { mermaidReady = null; reject(new Error('mermaid')); };
        document.head.appendChild(sc);
      }).then(async (mm) => {
        try { const elk = await import(ELK_URL); mm.registerLayoutLoaders(elk.default); mm.__elk = true; } catch (e) { mm.__elk = false; }
        return mm;
      });
    }
    return mermaidReady;
  }
  let mmMode = '';
  const FONT_FACES = ['400 15px "IBM Plex Sans"', '500 15px "IBM Plex Sans"', '600 15px "IBM Plex Sans"', '400 15px "IBM Plex Sans Arabic"', '500 15px "IBM Plex Sans Arabic"'];
  async function readyMermaid() {
    // labels are measured while drawing, so the real fonts must be in place first
    try { if (document.fonts) await Promise.all(FONT_FACES.map((f) => document.fonts.load(f))); } catch (e) { /* fonts blocked */ }
    const mm = await loadMermaid();
    const mode = isDark() ? 'dark' : 'light';
    if (mode !== mmMode) {
      mm.initialize(mmConfig(mode));
      mmMode = mode;
    }
    return mm;
  }
  // Flowcharts are laid out twice, with the classic engine and with ELK, and the one that fits the reading column
  // better (narrower, so less zooming out) is kept. ELK must be clearly narrower to win; otherwise classic stays.
  const LR = /^(\s*(?:flowchart|graph)\s+)(LR|RL)\b/im;
  const FLOW = /^\s*(?:flowchart|graph)\b/im;
  let renderSeq = 0;
  const vbWidth = (svg) => { const m = svg.match(/viewBox="[\d.\-]+ [\d.\-]+ ([\d.]+) /); return m ? Number(m[1]) : Infinity; };
  async function mmRender(mm, src) {
    const id = () => `mmd-${(renderSeq += 1).toString(36)}-${Date.now().toString(36)}`;
    const classic = (await mm.render(id(), src)).svg;
    if (!mm.__elk || !FLOW.test(src) || /^\s*---/.test(src)) return classic;
    try {
      const elk = (await mm.render(id(), `---\nconfig:\n  layout: elk\n---\n${src}`)).svg;
      const pick = vbWidth(elk) < vbWidth(classic) * 0.85;
      if (pick && window.__harvest) window.__elkPicks = (window.__elkPicks || 0) + 1;
      return pick ? elk : classic;
    } catch (e) {
      document.querySelectorAll('body > [id^="dmmd-"]').forEach((x) => x.remove());
      return classic;
    }
  }
  async function drawLive(mm, src, width) {
    let svg = await mmRender(mm, src);
    // a long left-to-right chain is unreadable when squeezed; draw it top-to-bottom instead
    if (LR.test(src) && vbWidth(svg) > Math.max(width - 36, 600) * 1.3) svg = await mmRender(mm, src.replace(LR, '$1TB'));
    return svg;
  }

  const svgCache = new Map();
  const preCache = new Map();
  function prerendered(t, path) {
    const key = `${isDark() ? 'd' : 'l'}/${h36(`${t.slug}|${path}`)}`;
    if (window.__harvest) return Promise.resolve({});
    if (!preCache.has(key)) {
      // each course repo draws its own diagrams on every push (.site/diagrams in that repo); the
      // site's own copy covers anything older. Both are keyed by the diagram's source, so they merge.
      const get = (url) => fetch(url).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      preCache.set(key, Promise.all([get(`diagrams/${key}.json`), get(`${RAW}/${DATA.owner}/${t.repo}/${refOf(t)}/.site/diagrams/${key}.json`)])
        .then(([site, course]) => ({ ...site, ...course })));
    }
    return preCache.get(key);
  }
  function place(fig, svg) {
    const n = fig.querySelector('pre.mermaid');
    if (!n || !n.isConnected) return;
    n.innerHTML = svg;
    n.setAttribute('data-processed', 'true');
    fig.classList.remove('pending');
    V.diagram(fig);
    const tools = fig.querySelector('.dg-tools');
    if (tools && fig.dataset.starE && !tools.querySelector('.star')) {
      try { tools.insertAdjacentHTML('afterbegin', starBtn(JSON.parse(fig.dataset.starE), 'star-dg')); } catch (e) { /* no star for this one */ }
    }
  }
  async function drawDiagrams(root, t, path) {
    const figs = [...root.querySelectorAll('.diagram')].filter((f) => f.querySelector('pre.mermaid'));
    if (!figs.length) return;
    const token = (drawDiagrams.token = (drawDiagrams.token || 0) + 1);
    figs.forEach((f) => f.classList.add('pending'));
    const mode = isDark() ? 'd' : 'l';
    // 1. ready-made SVGs from the last build
    const pre = await prerendered(t, path);
    if (token !== drawDiagrams.token) return;
    const left = [];
    figs.forEach((f) => { const svg = pre[f.dataset.h] || svgCache.get(`${mode}|${f.dataset.h}`); if (svg) place(f, svg); else left.push(f); });
    if (!left.length) return;
    // 2. the rest are drawn here, closest to the screen first
    let mm;
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      mm = await readyMermaid();
    } catch (e) {
      left.forEach((f) => { f.classList.remove('pending'); f.classList.add('as-code'); });
      return;
    }
    const mid = scrollY + innerHeight / 2;
    left.sort((x, y) => Math.abs(x.getBoundingClientRect().top + scrollY - mid) - Math.abs(y.getBoundingClientRect().top + scrollY - mid));
    for (const f of left) {
      if (token !== drawDiagrams.token || !f.isConnected) return;
      try {
        const src = f.querySelector('pre.mermaid').textContent;
        const svg = await drawLive(mm, src, f.clientWidth);
        svgCache.set(`${mode}|${f.dataset.h}`, svg);
        if (window.__harvest) window.__harvest.push({ h: f.dataset.h, svg });
        place(f, svg);
      } catch (e) {
        f.classList.remove('pending'); f.classList.add('as-code');
        if (window.__harvest) window.__harvest.push({ h: f.dataset.h, error: String(e && e.message || e) });
      }
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  // how far down the note the reader is, shown in "On this page"
  function readProgress() {
    const pct = document.querySelector('.toc-pct');
    if (!pct) return;
    const max = document.documentElement.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    pct.textContent = `${Math.round(p * 100)}%`;
  }
  addEventListener('scroll', readProgress, { passive: true });
  addEventListener('resize', readProgress);
  // a section's link: "#~s<n>" opens the same section in either language
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-hlink]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const url = `${location.origin}${location.pathname}#~s${b.dataset.hlink}`;
    const h = b.closest('h2, h3, h4');
    if (h && h.id) history.replaceState(history.state, '', `${location.pathname}${location.search}#${encodeURIComponent(h.id)}`);
    const done = () => { b.classList.add('done'); b.title = 'Link copied'; setTimeout(() => { b.classList.remove('done'); b.title = 'Copy a link to this section'; }, 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done).catch(done); else done();
  }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-copy]');
    if (!b || !navigator.clipboard) return;
    navigator.clipboard.writeText(b.closest('.code').querySelector('pre').textContent.replace(/\n+$/, '')).then(() => {
      b.classList.add('done'); b.querySelector('span').textContent = 'Copied';
      setTimeout(() => { b.classList.remove('done'); b.querySelector('span').textContent = 'Copy'; }, 1600);
    }).catch(() => {});
  });

  // which heading the reader is under: the last one that has passed the bar on top
  let spyOn = null, spyTick = 0;
  function spy() {
    if (spyOn) { removeEventListener('scroll', spyOn); spyOn = null; }
    const links = [...document.querySelectorAll('.toc a')];
    if (!links.length) return;
    const byId = new Map(links.map((a) => [decodeURIComponent(a.getAttribute('href').slice(1)), a]));
    const heads = [...document.querySelectorAll('.prose h2, .prose h3')].filter((h) => byId.has(h.id));
    let cur = null;
    const pick = () => {
      spyTick = 0;
      let h = null;
      for (const x of heads) { if (x.getBoundingClientRect().top <= 150) h = x; else break; }
      const a = h ? byId.get(h.id) : null;
      if (a === cur) return;
      cur = a;
      links.forEach((l) => l.classList.remove('on'));
      const g = a && a.closest('.tg');
      document.querySelectorAll('.toc .tg.open').forEach((x) => { if (x !== g) x.classList.remove('open'); });
      if (!a) return;
      if (g) g.classList.add('open');
      a.classList.add('on');
      const box = a.closest('.toc'), r = a.getBoundingClientRect(), br = box.getBoundingClientRect();
      if (r.top < br.top + 50 || r.bottom > br.bottom - 20) box.scrollTop += r.top - br.top - br.height / 2;
    };
    spyOn = () => { if (!spyTick) spyTick = requestAnimationFrame(pick); };
    addEventListener('scroll', spyOn, { passive: true });
    pick();
  }

  function renderMissing() {
    setTitle('Not found');
    main.innerHTML = `<div class="page">${trail([], 'Not found')}<div class="state"><p class="state-code">404</p><h1>This page isn't here</h1>
      <p>The link may be from an older version of the site, or the note was renamed. Search for it with the box above, or <a href="?courses">browse all ${DATA.tracks.length} courses</a>.</p>
      <div class="actions"><a class="btn primary" href="./">${ic('home')}Go to the dashboard</a><a class="btn" href="?courses">${ic('layers')}Browse the courses</a></div></div></div>`;
  }

  /* ---------- the notes index ---------- */
  // data/manifest.json lists every note. .github/workflows/diagrams.yml rebuilds it within about ten minutes
  // of a push to a course repo, so the site never calls GitHub's API (which allows a visitor's network
  // only 60 calls an hour).
  const SMALL = new Set(['and', 'of', 'the', 'a', 'vs', 'to', 'in', 'for', 'on']);
  const UPPER = { vpn: 'VPN', dlp: 'DLP', siem: 'SIEM', mdm: 'MDM', raid: 'RAID', lockbit: 'LockBit', ssh: 'SSH', dns: 'DNS' };
  function pretty(name, isFile = true) {
    if (isFile && name.toLowerCase().endsWith('.md')) name = name.slice(0, -3);
    // folders and files are numbered in study order ("03 - Cryptography/02 - Hashing.md"); the number is for sorting only
    name = name.trim().replace(/^\d+\s*-\s*/, '');
    if (name.includes(' ')) return name;
    return name.replace(/-/g, ' ').split(/\s+/).filter(Boolean)
      .map((w, i) => UPPER[w.toLowerCase()] || (i && SMALL.has(w.toLowerCase()) ? w : w.slice(0, 1).toUpperCase() + w.slice(1)))
      .join(' ');
  }
  // the Topic cell of the info table at the top of a note (tools/manifest.py reads it the same way)
  function topicOf(md) {
    const ls = String(md).replace(/^\ufeff/, '').split('\n').slice(0, 12);
    const i = ls.findIndex((l) => l.trim().startsWith('|'));
    if (i < 0 || i + 2 >= ls.length) return '';
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const hs = cells(ls[i]).map((c) => c.toLowerCase()), vs = cells(ls[i + 2]);
    return hs.includes('topic') && vs.length === hs.length ? vs[hs.indexOf('topic')].replace(/[*_`]/g, '').trim() : '';
  }

  /* ---------- boot ---------- */
  document.querySelectorAll('[data-year]').forEach((e) => { e.textContent = String(new Date().getFullYear()); });
  const movedP = fetch('data/moved.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const labsP = fetch('labs/index.json').then((r) => (r.ok ? r.json() : null)).then((d) => (d && Array.isArray(d.labs) ? d : null)).catch(() => null);
  const wuP = fetch('data/writeups.json').then((r) => (r.ok ? r.json() : null)).then((d) => (d && Array.isArray(d.writeups) ? d.writeups : [])).catch(() => []);
  const metaP = fetch('diagrams/meta.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  fetch('data/manifest.json')
    .then((r) => r.json())
    .then(async (d) => {
      DATA = d;
      MOVED = await movedP;
      migrateMoved();
      // the number of diagrams on the site, which the workflow counts when it draws them
      const m = await metaP;
      if (m && m.diagrams > 0) DIAGRAMS = m.diagrams;
      LABS = (await labsP) || LABS;
      WRITEUPS = (await wuP).filter((w) => w && w.slug && w.title).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
      buildIndex();
      route();
    })
    .catch((e) => {
      console.error('bnyasser.com:', e);
      main.innerHTML = `<div class="page"><div class="state"><h1>The notes index didn't load</h1>
        <p>Check your connection and reload the page.</p></div></div>`;
    });
})();
