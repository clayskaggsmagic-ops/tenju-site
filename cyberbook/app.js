/* ===========================================================================
   The Ground Up — single-page learning app
   Vanilla JS, no build step, no backend. All state in localStorage so it is
   resilient to sporadic use and needs zero maintenance.
   =========================================================================== */
'use strict';

/* ---------------------------------------------------------------------------
   0. Tiny helpers
   ------------------------------------------------------------------------- */
const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k === 'text') n.textContent = v;
    else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(n.dataset, v);
    else if (v !== null && v !== undefined) n.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid == null) continue;
    n.appendChild(typeof kid === 'string' ? document.createTextNode(kid) : kid);
  }
  return n;
};
const todayStr = () => new Date().toISOString().slice(0, 10);
const dayDiff  = (a, b) => Math.round((new Date(a) - new Date(b)) / 86400000);
const clamp    = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const escapeHtml = s => s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------------------------------------------------------------------------
   1. Persistent store (localStorage-backed, versioned, defensive)
   ------------------------------------------------------------------------- */
const Store = {
  K: {
    srs:      'cyberbook.srs.v1',       // { cardId: schedule }
    progress: 'cyberbook.progress.v1',  // chapter read state, last position
    quiz:     'cyberbook.quiz.v1',      // quiz attempts & scores
    settings: 'cyberbook.settings.v1',  // player + ui preferences
    audio:    'cyberbook.audio.v1',     // per-chapter narration position
  },
  _cache: {},
  get(key, fallback) {
    if (this._cache[key] !== undefined) return this._cache[key];
    try {
      const raw = localStorage.getItem(key);
      this._cache[key] = raw ? JSON.parse(raw) : structuredClone(fallback);
    } catch (e) {
      console.warn('Store.get failed, using fallback', key, e);
      this._cache[key] = structuredClone(fallback);
    }
    return this._cache[key];
  },
  set(key, val) {
    this._cache[key] = val;
    try { localStorage.setItem(key, JSON.stringify(val)); }
    catch (e) { console.warn('Store.set failed', key, e); toast('Could not save — storage may be full.'); }
  },
  srs()      { return this.get(this.K.srs, {}); },
  progress() { return this.get(this.K.progress, { chapters: {}, lastChapter: null }); },
  quiz()     { return this.get(this.K.quiz, {}); },
  settings() { return this.get(this.K.settings, DEFAULT_SETTINGS); },
  audio()    { return this.get(this.K.audio, {}); },
  saveSrs(v)      { this.set(this.K.srs, v); },
  saveProgress(v) { this.set(this.K.progress, v); },
  saveQuiz(v)     { this.set(this.K.quiz, v); },
  saveSettings(v) { this.set(this.K.settings, v); },
  saveAudio(v)    { this.set(this.K.audio, v); },
};

const DEFAULT_SETTINGS = {
  rate: 1.0,
  voiceURI: null,
  dailyNewLimit: 20,     // new cards introduced per day (anti-overwhelm; 0 = unlimited)
  reviewScope: 'reached',// 'reached' = only chapters you've opened; 'all' = whole book
  fontSize: 19,
  autoMarkRead: true,
};

/* ---------------------------------------------------------------------------
   2. SM-2 spaced-repetition scheduler
   Resilient by design: scheduling is anchored to absolute due-dates, so if you
   disappear for a month, cards simply become overdue and resurface — nothing
   "breaks" or resets. New cards are gated by a daily limit to avoid overwhelm.
   ------------------------------------------------------------------------- */
const SRS = {
  freshCard() {
    return { reps: 0, lapses: 0, ease: 2.5, interval: 0, due: todayStr(), last: null, intro: null };
  },
  // grade: 0 again, 1 hard, 2 good, 3 easy
  schedule(card, grade) {
    const c = { ...card };
    c.last = todayStr();
    if (c.intro == null) c.intro = todayStr();
    if (grade === 0) {                       // Again — lapse, relearn soon
      c.lapses += 1;
      c.reps = 0;
      c.ease = Math.max(1.3, c.ease - 0.2);
      c.interval = 0;                        // due again today (relearn)
      c.due = todayStr();
      return c;
    }
    c.reps += 1;
    if (grade === 1) c.ease = Math.max(1.3, c.ease - 0.15); // Hard
    if (grade === 3) c.ease = c.ease + 0.15;                // Easy
    let interval;
    if (c.reps === 1) interval = grade === 1 ? 1 : grade === 3 ? 4 : 1;
    else if (c.reps === 2) interval = grade === 1 ? 3 : grade === 3 ? 10 : 6;
    else interval = Math.round(c.interval * c.ease * (grade === 1 ? 0.8 : grade === 3 ? 1.3 : 1));
    interval = clamp(interval, 1, 365 * 2);
    c.interval = interval;
    const d = new Date(); d.setDate(d.getDate() + interval);
    c.due = d.toISOString().slice(0, 10);
    return c;
  },
  isDue(card)   { return !card || card.intro == null ? false : card.due <= todayStr(); },
  isNew(card)   { return !card || card.intro == null; },
  introducedToday(srs) {
    const t = todayStr();
    return Object.values(srs).filter(c => c.intro === t).length;
  },
};

/* ---------------------------------------------------------------------------
   3. Minimal, safe Markdown -> HTML (handles what our chapters use)
   ------------------------------------------------------------------------- */
const MD = {
  // Split YAML front-matter from body. Returns { meta, body }.
  splitFrontMatter(src) {
    const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
    if (!m) return { meta: {}, body: src };
    return { meta: MD.parseYaml(m[1]), body: src.slice(m[0].length) };
  },
  parseYaml(y) {
    const meta = {}; let curKey = null;
    for (const line of y.split('\n')) {
      if (/^\s*-\s+/.test(line) && curKey) {
        (meta[curKey] = Array.isArray(meta[curKey]) ? meta[curKey] : []).push(
          line.replace(/^\s*-\s+/, '').replace(/^["']|["']$/g, '').trim());
      } else {
        const mm = line.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
        if (mm) {
          curKey = mm[1];
          const val = mm[2].trim();
          meta[curKey] = val === '' ? [] : val.replace(/^["']|["']$/g, '');
        }
      }
    }
    return meta;
  },
  inline(s) {
    s = escapeHtml(s);
    s = s.replace(/`([^`]+)`/g, (_, c) => `<code>${c}</code>`);
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, t, u) =>
      `<a href="${escapeHtml(u)}" target="_blank" rel="noopener">${t}</a>`);
    return s;
  },
  render(body) {
    const lines = body.split('\n');
    let html = '', i = 0;
    const flushList = (items, ordered) => {
      const tag = ordered ? 'ol' : 'ul';
      return `<${tag}>` + items.map(it => `<li>${MD.inline(it)}</li>`).join('') + `</${tag}>`;
    };
    while (i < lines.length) {
      let line = lines[i];
      if (/^```/.test(line)) {                       // fenced code block
        let code = ''; i++;
        while (i < lines.length && !/^```/.test(lines[i])) { code += lines[i] + '\n'; i++; }
        i++;
        html += `<pre><code>${escapeHtml(code.replace(/\n$/, ''))}</code></pre>`;
        continue;
      }
      let m;
      if ((m = line.match(/^(#{1,4})\s+(.*)$/))) {
        const lvl = m[1].length;
        html += `<h${lvl} id="${slugify(m[2])}">${MD.inline(m[2])}</h${lvl}>`;
        i++; continue;
      }
      if (/^\s*>\s?/.test(line)) {
        let quote = '';
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) { quote += lines[i].replace(/^\s*>\s?/, '') + ' '; i++; }
        html += `<blockquote>${MD.inline(quote.trim())}</blockquote>`;
        continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*+]\s+/, '')); i++; }
        html += flushList(items, false); continue;
      }
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+\.\s+/, '')); i++; }
        html += flushList(items, true); continue;
      }
      if (/^\s*---\s*$/.test(line)) { html += '<hr/>'; i++; continue; }
      if (/^\s*$/.test(line)) { i++; continue; }
      let para = '';
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^(#{1,4}\s|```|\s*[-*+]\s|\s*\d+\.\s|\s*>)/.test(lines[i])) {
        para += lines[i] + ' '; i++;
      }
      html += `<p>${MD.inline(para.trim())}</p>`;
    }
    return html;
  },
};
function slugify(s) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''); }

/* ---------------------------------------------------------------------------
   4. Data layer — load book.json and chapter/flashcard/quiz files on demand
   ------------------------------------------------------------------------- */
const Data = {
  book: null,
  chapters: [],          // flat list with part info attached
  _cache: { md: {}, cards: {}, quiz: {} },
  async loadBook() {
    if (this.book) return this.book;
    const res = await fetch('data/book.json');
    this.book = await res.json();
    this.chapters = [];
    for (const part of this.book.parts)
      for (const ch of part.chapters)
        this.chapters.push({ ...ch, partId: part.id, partTitle: part.title });
    return this.book;
  },
  chapterById(id) { return this.chapters.find(c => c.id === id); },
  chapterIndex(id) { return this.chapters.findIndex(c => c.id === id); },
  async loadChapterMd(id) {
    if (this._cache.md[id]) return this._cache.md[id];
    const ch = this.chapterById(id);
    try {
      const res = await fetch('data/' + ch.file);
      if (!res.ok) throw new Error('not found');
      const raw = await res.text();
      const parsed = MD.splitFrontMatter(raw);
      this._cache.md[id] = parsed;
      return parsed;
    } catch (e) {
      return { meta: {}, body: '', missing: true };
    }
  },
  async loadCards(id) {
    if (this._cache.cards[id]) return this._cache.cards[id];
    try {
      const res = await fetch(`data/flashcards/${id}.json`);
      if (!res.ok) throw new Error();
      const j = await res.json();
      this._cache.cards[id] = j.cards || [];
    } catch (e) { this._cache.cards[id] = []; }
    return this._cache.cards[id];
  },
  async loadQuiz(id) {
    if (this._cache.quiz[id]) return this._cache.quiz[id];
    try {
      const res = await fetch(`data/quizzes/${id}.json`);
      if (!res.ok) throw new Error();
      const j = await res.json();
      this._cache.quiz[id] = j.questions || [];
    } catch (e) { this._cache.quiz[id] = []; }
    return this._cache.quiz[id];
  },
  // load every deck's cards (used by Review + Decks)
  async loadAllCards() {
    const out = {};
    await Promise.all(this.chapters.map(async ch => { out[ch.id] = await this.loadCards(ch.id); }));
    return out;
  },
};

/* ---------------------------------------------------------------------------
   5. Router / views
   ------------------------------------------------------------------------- */
const Router = {
  current: 'home',
  go(view, arg) {
    this.current = view;
    $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
    $$('#topnav button').forEach(b => b.classList.toggle('active', b.dataset.nav === view));
    window.scrollTo(0, 0);
    const fn = Views[view];
    if (fn) fn(arg);
    location.hash = arg ? `${view}/${arg}` : view;
  },
  init() {
    document.addEventListener('click', e => {
      const nav = e.target.closest('[data-nav]');
      if (nav) { this.go(nav.dataset.nav); }
    });
    window.addEventListener('hashchange', () => this.fromHash());
    this.fromHash();
  },
  fromHash() {
    const [view, arg] = location.hash.replace(/^#/, '').split('/');
    if (view && Views[view]) this.go(view, arg || undefined);
    else this.go('home');
  },
};

/* ---------------------------------------------------------------------------
   6. Views
   ------------------------------------------------------------------------- */
const Views = {};

Views.home = async function () {
  await Data.loadBook();
  const allCards = await Data.loadAllCards();
  const srs = Store.srs();
  const prog = Store.progress();

  // stats
  const totalCh = Data.chapters.length;
  const readCh = Object.values(prog.chapters).filter(c => c.read).length;
  const allCardIds = [];
  for (const id in allCards) for (const c of allCards[id]) allCardIds.push(c.id);
  const totalCards = allCardIds.length;
  const seen = allCardIds.filter(id => srs[id] && srs[id].intro != null).length;
  const mature = allCardIds.filter(id => srs[id] && srs[id].interval >= 21).length;
  const due = Review.dueQueue(allCards).length;

  $('#statGrid').replaceChildren(
    stat(`${readCh}/${totalCh}`, 'chapters read'),
    stat(`${seen}`, 'cards learned'),
    stat(`${mature}`, 'cards mastered (3+ wks)'),
    stat(`${totalCards}`, 'cards in the course'),
  );
  $('#ctaDue').textContent = due;
  updateDueBadge(due);

  // resume card
  const last = prog.lastChapter && Data.chapterById(prog.lastChapter);
  const resume = $('#resumeSlot'); resume.innerHTML = '';
  if (last) {
    resume.appendChild(el('div', { class: 'resume-card' },
      el('div', { class: 'r-meta' },
        el('div', { class: 'r-kicker', text: 'Continue where you left off' }),
        el('div', { class: 'r-title', text: `${last.num}. ${last.title}` }),
        el('div', { class: 'page-sub', html: last.partTitle })),
      el('button', { class: 'btn', onclick: () => Router.go('reader', last.id) }, '▶ Resume')));
  } else {
    resume.appendChild(el('div', { class: 'resume-card' },
      el('div', { class: 'r-meta' },
        el('div', { class: 'r-kicker', text: 'Start here' }),
        el('div', { class: 'r-title', text: '1. What This Book Is, and How to Use It' })),
      el('button', { class: 'btn', onclick: () => Router.go('reader', 'ch01') }, '▶ Begin')));
  }

  const missing = Data.chapters.filter(c => !allCards[c.id] || allCards[c.id].length === 0).length;
  $('#homeNotice').innerHTML = missing
    ? `<div class="notice">${missing} chapter(s) are still being written / generated. They'll appear here automatically once their files exist.</div>` : '';
};
function stat(num, label) {
  return el('div', { class: 'stat-card' }, el('div', { class: 'stat-num', text: num }), el('div', { class: 'stat-label', text: label }));
}

Views.contents = async function () {
  await Data.loadBook();
  const prog = Store.progress();
  const allCards = await Data.loadAllCards();
  const wrap = $('#contentsList'); wrap.innerHTML = '';
  for (const part of Data.book.parts) {
    const block = el('div', { class: 'part-block' });
    block.appendChild(el('div', { class: 'part-head' },
      el('h3', { text: part.title }), el('p', { text: part.blurb || '' })));
    for (const ch of part.chapters) {
      const st = prog.chapters[ch.id] || {};
      const cardN = (allCards[ch.id] || []).length;
      const dotClass = st.read ? 'dot read' : (st.scrollPct > 3 ? 'dot started' : 'dot');
      block.appendChild(el('div', { class: 'chapter-row', onclick: () => Router.go('reader', ch.id) },
        el('div', { class: 'ch-num', text: ch.num }),
        el('div', { class: 'ch-title' },
          el('div', { class: 't', text: ch.title }),
          el('div', { class: 'sub', text: cardN ? `${cardN} flashcards` : 'content pending' })),
        el('div', { class: 'ch-status' },
          st.read ? el('span', { class: 'pill', text: 'read' }) : null,
          el('span', { class: dotClass }))));
    }
    wrap.appendChild(block);
  }
};

Views.reader = async function (id) {
  if (!id) { const p = Store.progress(); id = p.lastChapter || 'ch01'; }
  await Data.loadBook();
  const ch = Data.chapterById(id);
  if (!ch) { Router.go('contents'); return; }
  const body = $('#readerBody');
  body.innerHTML = '<div class="loading">Loading chapter…</div>';
  Router.current = 'reader';
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-reader'));

  const { meta, body: md, missing } = await Data.loadChapterMd(id);
  if (missing) {
    body.innerHTML = `<div class="notice">This chapter hasn't been generated yet. It is being written by the build process and will appear here once <span class="kbd">data/${ch.file}</span> exists.</div>`;
  } else {
    let head = '';
    const objectives = Array.isArray(meta.objectives) ? meta.objectives : [];
    if (objectives.length || meta.summary) {
      head = `<div class="frontmatter-card">${meta.summary ? `<p style="margin:0 0 ${objectives.length ? '12px' : '0'}">${MD.inline(meta.summary)}</p>` : ''}` +
        (objectives.length ? `<div class="obj-title">By the end you can</div><ul>${objectives.map(o => `<li>${MD.inline(o)}</li>`).join('')}</ul>` : '') + `</div>`;
    }
    body.innerHTML = head + MD.render(md);
    wrapSentencesForNarration(body);
  }

  // nav
  const idx = Data.chapterIndex(id);
  const prev = Data.chapters[idx - 1], next = Data.chapters[idx + 1];
  $('#readerNav').replaceChildren(
    navLink(prev, 'prev'), navLink(next, 'next'));

  // listen + mark read wiring
  $('#listenBtn').onclick = () => Narrator.start(id);
  $('#markReadBtn').onclick = () => { markRead(id, true); toast('Marked as read ✓'); };

  // progress tracking
  recordVisit(id);
  attachScrollTracking(id);
  window.scrollTo(0, 0);
  location.hash = `reader/${id}`;
};
function navLink(ch, dir) {
  if (!ch) return el('a', { class: 'disabled ' + dir }, el('span', { class: 'rn-kicker', text: dir === 'next' ? 'End of book' : 'Start of book' }));
  return el('a', { class: dir, href: `#reader/${ch.id}`, onclick: e => { e.preventDefault(); Router.go('reader', ch.id); } },
    el('div', { class: 'rn-kicker', text: dir === 'next' ? 'Next →' : '← Previous' }),
    el('div', { class: 'rn-title', text: `${ch.num}. ${ch.title}` }));
}

/* ---- reader progress tracking ---- */
function recordVisit(id) {
  const p = Store.progress();
  p.lastChapter = id;
  p.chapters[id] = p.chapters[id] || { read: false, scrollPct: 0 };
  p.chapters[id].lastVisited = Date.now();
  Store.saveProgress(p);
}
function markRead(id, val) {
  const p = Store.progress();
  p.chapters[id] = p.chapters[id] || { scrollPct: 0 };
  p.chapters[id].read = val;
  Store.saveProgress(p);
  updateDueBadgeAsync();
}
let _scrollHandler = null;
function attachScrollTracking(id) {
  if (_scrollHandler) window.removeEventListener('scroll', _scrollHandler);
  _scrollHandler = () => {
    const h = document.documentElement;
    const pct = clamp(Math.round((h.scrollTop / (h.scrollHeight - h.clientHeight || 1)) * 100), 0, 100);
    $('#readingProgress').style.width = pct + '%';
    const p = Store.progress();
    if (!p.chapters[id]) p.chapters[id] = { read: false };
    p.chapters[id].scrollPct = Math.max(p.chapters[id].scrollPct || 0, pct);
    if (pct >= 92 && Store.settings().autoMarkRead && !p.chapters[id].read) {
      p.chapters[id].read = true; toast('Chapter complete ✓'); updateDueBadgeAsync();
    }
    Store.saveProgress(p);
  };
  window.addEventListener('scroll', _scrollHandler, { passive: true });
  $('#readingProgress').style.width = '0%';
}

/* ---------------------------------------------------------------------------
   7. Narrator — Web Speech API with speed control + sentence highlighting
   ------------------------------------------------------------------------- */
const Narrator = {
  chapterId: null,
  sentences: [],     // [{ idx, text, node }]
  pos: 0,
  speaking: false,
  voices: [],
  init() {
    if (!('speechSynthesis' in window)) { $('#listenBtn') && ($('#listenBtn').style.display = 'none'); return; }
    const load = () => {
      this.voices = speechSynthesis.getVoices();
      const sel = $('#voiceSelect'); if (!sel) return;
      const saved = Store.settings().voiceURI;
      sel.innerHTML = '';
      this.voices.filter(v => /en/i.test(v.lang)).forEach(v => {
        const o = el('option', { value: v.voiceURI, text: `${v.name} (${v.lang})` });
        if (v.voiceURI === saved) o.selected = true;
        sel.appendChild(o);
      });
    };
    load();
    speechSynthesis.onvoiceschanged = load;
    const s = Store.settings();
    $('#rate').value = s.rate; $('#rateVal').innerHTML = s.rate.toFixed(2) + '&times;';
    $('#rate').addEventListener('input', e => {
      const r = parseFloat(e.target.value);
      $('#rateVal').innerHTML = r.toFixed(2) + '&times;';
      const st = Store.settings(); st.rate = r; Store.saveSettings(st);
      if (this.speaking) { this._restartCurrent(); }   // apply new rate immediately
    });
    $('#voiceSelect').addEventListener('change', e => {
      const st = Store.settings(); st.voiceURI = e.target.value; Store.saveSettings(st);
      if (this.speaking) this._restartCurrent();
    });
    $('#playPause').onclick = () => this.toggle();
    $('#stopAudio').onclick = () => this.stop();
    $('#prevSentence').onclick = () => this.jump(-1);
    $('#nextSentence').onclick = () => this.jump(1);
    $('#closePlayer').onclick = () => { this.stop(); $('#player').classList.remove('show'); };
    $('#playerProgress').onclick = e => {
      const r = e.currentTarget.getBoundingClientRect();
      const frac = (e.clientX - r.left) / r.width;
      this.pos = clamp(Math.floor(frac * this.sentences.length), 0, this.sentences.length - 1);
      if (this.speaking) this._restartCurrent(); else this._highlight();
    };
    // keyboard shortcuts when player open
    document.addEventListener('keydown', e => {
      if (!$('#player').classList.contains('show')) return;
      if (e.target.matches('input,textarea,select')) return;
      if (e.code === 'Space') { e.preventDefault(); this.toggle(); }
      if (e.code === 'ArrowLeft') this.jump(-1);
      if (e.code === 'ArrowRight') this.jump(1);
    });
  },
  async start(chapterId) {
    this.stop();
    this.chapterId = chapterId;
    const ch = Data.chapterById(chapterId);
    this.sentences = collectSentences($('#readerBody'));
    if (!this.sentences.length) { toast('Nothing to narrate yet.'); return; }
    const saved = Store.audio()[chapterId];
    this.pos = saved && saved.pos < this.sentences.length ? saved.pos : 0;
    $('#playerTitle').textContent = ch ? `${ch.num}. ${ch.title}` : 'Narrating';
    $('#player').classList.add('show');
    this.play();
  },
  play() {
    if (!this.sentences.length) return;
    this.speaking = true;
    $('#playPause').innerHTML = '&#10073;&#10073;';
    this._speakCurrent();
  },
  _speakCurrent() {
    if (this.pos >= this.sentences.length) { this.stop(); toast('Finished chapter 🎧'); return; }
    speechSynthesis.cancel();
    const s = this.sentences[this.pos];
    this._highlight();
    const u = new SpeechSynthesisUtterance(s.text);
    const set = Store.settings();
    u.rate = clamp(set.rate, 0.5, 10);     // engines vary; we allow up to 4 in UI
    const v = this.voices.find(v => v.voiceURI === set.voiceURI);
    if (v) u.voice = v;
    u.onend = () => {
      if (!this.speaking) return;
      this.pos++;
      this._savePos();
      this._updateProgress();
      this._speakCurrent();
    };
    u.onerror = () => { if (this.speaking) { this.pos++; this._speakCurrent(); } };
    speechSynthesis.speak(u);
    this._updateProgress();
  },
  _restartCurrent() { speechSynthesis.cancel(); if (this.speaking) this._speakCurrent(); },
  toggle() { this.speaking ? this.pause() : this.play(); },
  pause() {
    this.speaking = false; speechSynthesis.cancel();
    $('#playPause').innerHTML = '&#9654;';
  },
  stop() {
    this.speaking = false; speechSynthesis.cancel();
    $('#playPause').innerHTML = '&#9654;';
    this._clearHighlight();
  },
  jump(d) {
    this.pos = clamp(this.pos + d, 0, this.sentences.length - 1);
    this._savePos();
    if (this.speaking) this._restartCurrent(); else { this._highlight(); this._updateProgress(); }
  },
  _highlight() {
    this._clearHighlight();
    const s = this.sentences[this.pos]; if (!s || !s.node) return;
    s.node.classList.add('speaking');
    const r = s.node.getBoundingClientRect();
    if (r.top < 80 || r.bottom > window.innerHeight - 140)
      s.node.scrollIntoView({ block: 'center', behavior: 'smooth' });
  },
  _clearHighlight() { $$('.sentence.speaking').forEach(n => n.classList.remove('speaking')); },
  _updateProgress() {
    const frac = this.sentences.length ? (this.pos / this.sentences.length) : 0;
    $('#playerProgress').firstElementChild.style.width = (frac * 100) + '%';
  },
  _savePos() {
    const a = Store.audio(); a[this.chapterId] = { pos: this.pos, at: Date.now() }; Store.saveAudio(a);
  },
};

// Build narration sentence list from rendered reader, skipping code/pre.
function collectSentences(root) {
  const out = [];
  const blocks = $$('p, li, blockquote, h1, h2, h3', root).filter(n => !n.closest('pre'));
  blocks.forEach(block => {
    if (block.dataset.nonarrate) return;
    const spans = $$('.sentence', block);
    if (spans.length) spans.forEach(sp => out.push({ text: sp.textContent.trim(), node: sp }));
  });
  return out.map((s, i) => ({ ...s, idx: i })).filter(s => s.text.length > 1);
}

// Wrap each sentence in a span so we can highlight while narrating.
function wrapSentencesForNarration(root) {
  const blocks = $$('p, li, blockquote', root).filter(n => !n.closest('pre'));
  blocks.forEach(block => {
    if (block.querySelector('pre, code')) return; // leave code-bearing blocks alone
    const text = block.textContent;
    if (!text || text.length < 2) return;
    // only re-wrap pure-text blocks to avoid clobbering inline markup heavily
    if (block.children.length === 0) {
      const parts = splitSentences(text);
      block.innerHTML = parts.map(p => `<span class="sentence">${escapeHtml(p)}</span>`).join(' ');
    } else {
      // block has inline children (links/strong); wrap whole block as one sentence node
      const span = el('span', { class: 'sentence' });
      while (block.firstChild) span.appendChild(block.firstChild);
      block.appendChild(span);
    }
  });
  // headings as their own sentences
  $$('h1, h2, h3', root).forEach(h => {
    if (h.querySelector('.sentence')) return;
    const span = el('span', { class: 'sentence' });
    while (h.firstChild) span.appendChild(h.firstChild);
    h.appendChild(span);
  });
}
function splitSentences(text) {
  return text.replace(/\s+/g, ' ').trim()
    .match(/[^.!?]+[.!?]+(?:["')\]]+)?|\S[^.!?]*$/g) || [text];
}

/* ---------------------------------------------------------------------------
   8. Review (spaced repetition session across the whole book)
   ------------------------------------------------------------------------- */
const Review = {
  queue: [], idx: 0, allCards: {}, sessionCount: 0,
  // Which chapters count, given the "reached" vs "all" scope setting.
  reachedChapterIds() {
    const prog = Store.progress();
    return new Set(Object.entries(prog.chapters)
      .filter(([, v]) => v.read || (v.scrollPct || 0) > 10 || v.lastVisited)
      .map(([k]) => k));
  },
  inScope(chId) {
    if (Store.settings().reviewScope === 'all') return true;
    return this.reachedChapterIds().has(chId);
  },
  // Build the due queue: due (overdue first) + a capped number of new cards.
  dueQueue(allCards) {
    const srs = Store.srs();
    const due = [], fresh = [];
    for (const chId in allCards) {
      if (!this.inScope(chId)) continue;
      for (const card of allCards[chId]) {
        const sched = srs[card.id];
        if (SRS.isNew(sched)) fresh.push({ card, chId });
        else if (SRS.isDue(sched)) due.push({ card, chId, due: sched.due });
      }
    }
    due.sort((a, b) => a.due < b.due ? -1 : 1);
    const limit = Store.settings().dailyNewLimit;
    const introduced = SRS.introducedToday(srs);
    const room = limit === 0 ? fresh.length : Math.max(0, limit - introduced);
    return due.concat(fresh.slice(0, room));
  },
  async startSession(filterChId) {
    this.allCards = await Data.loadAllCards();
    let q = this.dueQueue(this.allCards);
    if (filterChId) q = q.filter(x => x.chId === filterChId);
    // shuffle lightly so order isn't always identical
    for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
    this.queue = q; this.idx = 0; this.sessionCount = 0;
    this.render();
  },
  render() {
    const stage = $('#reviewStage');
    if (this.idx >= this.queue.length) {
      stage.replaceChildren(el('div', { class: 'review-empty' },
        el('div', { class: 'big', text: this.sessionCount ? '✅' : '🌱' }),
        el('div', { class: 'page-title', text: this.sessionCount ? 'Session complete' : 'Nothing due right now' }),
        el('p', { class: 'page-sub', text: this.sessionCount
          ? `You reviewed ${this.sessionCount} card${this.sessionCount === 1 ? '' : 's'}. Come back anytime — overdue cards wait for you, they never expire.`
          : 'Read another chapter to unlock its cards, or widen your review scope in Settings.' }),
        el('button', { class: 'btn', onclick: () => Router.go('contents') }, 'Go read'),
      ));
      updateDueBadgeAsync();
      return;
    }
    const { card, chId } = this.queue[this.idx];
    const ch = Data.chapterById(chId);
    const flipped = { v: false };
    const back = el('div', { class: 'fc-back', style: 'display:none', html: MD.inline(card.back) });
    const divider = el('hr', { class: 'fc-divider', style: 'display:none' });
    const actions = el('div', { class: 'review-actions', style: 'display:none' },
      gradeBtn('Again', '<1m', 'grade-again', 0),
      gradeBtn('Hard', '', 'grade-hard', 1),
      gradeBtn('Good', '', 'grade-good', 2),
      gradeBtn('Easy', '', 'grade-easy', 3));
    const showBtn = el('button', { class: 'btn', style: 'width:100%;margin-top:18px', onclick: reveal }, 'Show answer  (space)');
    function reveal() {
      flipped.v = true;
      back.style.display = ''; divider.style.display = '';
      actions.style.display = 'flex'; showBtn.style.display = 'none';
    }
    function gradeBtn(k, sub, cls, grade) {
      return el('button', { class: 'btn ' + cls, onclick: () => Review.grade(grade) },
        el('span', { class: 'k', text: k }), sub ? el('span', { class: 'sub', text: sub }) : null);
    }
    stage.replaceChildren(
      el('div', { class: 'review-meta' },
        el('span', { text: `${this.idx + 1} / ${this.queue.length}` }),
        el('span', { text: ch ? `Ch ${ch.num}` : '' })),
      el('div', { class: 'flashcard' },
        el('div', { class: 'fc-tag', text: (card.tags || []).join(' · ') || (ch ? ch.title : '') }),
        el('div', { class: 'fc-front', html: MD.inline(card.front) }),
        divider, back, el('div', { class: 'fc-spacer' }), showBtn, actions));
    // space to reveal
    this._key = e => {
      if (e.target.matches('input,textarea')) return;
      if (e.code === 'Space') { e.preventDefault(); if (!flipped.v) reveal(); }
      if (flipped.v && ['Digit1','Digit2','Digit3','Digit4'].includes(e.code))
        Review.grade(parseInt(e.code.slice(-1)) - 1);
    };
    document.removeEventListener('keydown', this._keyPrev || (() => {}));
    document.addEventListener('keydown', this._key);
    this._keyPrev = this._key;
  },
  grade(g) {
    const { card } = this.queue[this.idx];
    const srs = Store.srs();
    const cur = srs[card.id] || SRS.freshCard();
    srs[card.id] = SRS.schedule(cur, g);
    Store.saveSrs(srs);
    this.sessionCount++;
    // "Again" => requeue near the end of this session
    if (g === 0) this.queue.push(this.queue[this.idx]);
    this.idx++;
    this.render();
  },
};

Views.review = function () {
  $('#reviewStage').innerHTML = '<div class="loading">Loading cards…</div>';
  Review.startSession();
};

Views.decks = async function () {
  await Data.loadBook();
  const allCards = await Data.loadAllCards();
  const srs = Store.srs();
  const wrap = $('#decksList'); wrap.innerHTML = '';
  for (const part of Data.book.parts) {
    wrap.appendChild(el('div', { class: 'section-label', text: part.title }));
    const grid = el('div', { class: 'deck-grid' });
    for (const ch of part.chapters) {
      const cards = allCards[ch.id] || [];
      if (!cards.length) continue;
      const seen = cards.filter(c => srs[c.id] && srs[c.id].intro != null).length;
      const due = cards.filter(c => srs[c.id] && SRS.isDue(srs[c.id])).length;
      const newN = cards.filter(c => SRS.isNew(srs[c.id])).length;
      const pct = Math.round((seen / cards.length) * 100);
      const card = el('div', { class: 'deck-card', onclick: () => { Router.go('review'); setTimeout(() => Review.startSession(ch.id), 30); } },
        el('h4', { text: `${ch.num}. ${ch.title}` }),
        el('div', { class: 'deck-stats' },
          el('span', { text: `${cards.length} cards` }),
          el('span', { style: due ? 'color:var(--accent)' : '', text: `${due} due` }),
          el('span', { text: `${newN} new` })),
        el('div', { class: 'mini-bar' }, el('div', { style: `width:${pct}%` })));
      grid.appendChild(card);
    }
    if (grid.children.length) wrap.appendChild(grid);
  }
  if (!wrap.children.length) wrap.innerHTML = '<div class="notice">Decks will appear as chapters are generated.</div>';
};

/* ---------------------------------------------------------------------------
   9. Quizzes
   ------------------------------------------------------------------------- */
Views.quizzes = async function (chId) {
  await Data.loadBook();
  const wrap = $('#quizzesList'); wrap.innerHTML = '';
  if (chId) { return Quiz.render(chId); }
  const quizState = Store.quiz();
  for (const part of Data.book.parts) {
    wrap.appendChild(el('div', { class: 'section-label', text: part.title }));
    const grid = el('div', { class: 'deck-grid' });
    for (const ch of part.chapters) {
      const st = quizState[ch.id];
      const card = el('div', { class: 'deck-card', onclick: () => Router.go('quizzes', ch.id) },
        el('h4', { text: `${ch.num}. ${ch.title}` }),
        el('div', { class: 'deck-stats' },
          el('span', { text: st ? `best ${st.bestPct}%` : 'not attempted' },),
          el('span', { text: st ? `${st.attempts} attempt(s)` : '' })));
      grid.appendChild(card);
    }
    grid.children.length && wrap.appendChild(grid);
  }
};

const Quiz = {
  async render(chId) {
    const wrap = $('#quizzesList'); wrap.innerHTML = '<div class="loading">Loading quiz…</div>';
    const ch = Data.chapterById(chId);
    const qs = await Data.loadQuiz(chId);
    wrap.innerHTML = '';
    wrap.appendChild(el('div', { style: 'display:flex;align-items:center;gap:12px;margin-bottom:18px' },
      el('button', { class: 'btn ghost small', onclick: () => Router.go('quizzes') }, '← All quizzes'),
      el('div', { class: 'page-sub', style: 'margin:0', text: ch ? `${ch.num}. ${ch.title}` : '' })));
    if (!qs.length) { wrap.appendChild(el('div', { class: 'notice', text: 'This quiz has not been generated yet.' })); return; }

    const resultSlot = el('div'); wrap.appendChild(resultSlot);
    const state = { answered: {}, mcqTotal: 0, mcqCorrect: 0 };
    qs.forEach((q, i) => wrap.appendChild(this.questionNode(q, i, state, resultSlot, chId, qs)));
    wrap.appendChild(el('button', { class: 'btn', style: 'margin-top:8px', onclick: () => this.finish(state, resultSlot, chId, qs) }, 'Finish & score'));
  },
  questionNode(q, i, state, resultSlot, chId, qs) {
    const node = el('div', { class: 'quiz-q' },
      el('div', { class: 'q-type', text: ({ mcq: 'Multiple choice', short: 'Written', lab: 'Hands-on lab' }[q.type] || q.type) }),
      el('div', { class: 'q-prompt', html: MD.inline(q.prompt) }));
    if (q.type === 'mcq') {
      state.mcqTotal++;
      const explain = el('div', { class: 'q-explain', style: 'display:none', html: MD.inline(q.explanation || '') });
      q.choices.forEach((choice, ci) => {
        const btn = el('button', { class: 'choice', html: MD.inline(choice) });
        btn.onclick = () => {
          if (state.answered[q.id]) return;
          state.answered[q.id] = true;
          const correct = ci === q.answer;
          if (correct) { btn.classList.add('correct'); state.mcqCorrect++; }
          else { btn.classList.add('wrong'); node.querySelectorAll('.choice')[q.answer].classList.add('correct'); }
          node.querySelectorAll('.choice').forEach(b => b.classList.add('disabled'));
          explain.style.display = '';
        };
        node.appendChild(btn);
      });
      node.appendChild(explain);
    } else {
      const ta = el('textarea', { placeholder: 'Type your answer, then reveal the model answer…' });
      const model = el('div', { class: 'q-explain', style: 'display:none' },
        el('div', { html: '<strong>Model answer:</strong> ' + MD.inline(q.answer || '') }),
        q.explanation ? el('div', { style: 'margin-top:8px', html: MD.inline(q.explanation) }) : null);
      const reveal = el('button', { class: 'btn subtle small', style: 'margin-top:10px', onclick: () => { model.style.display = ''; state.answered[q.id] = true; } }, 'Reveal model answer');
      node.appendChild(el('div', { class: 'q-self' }, ta));
      node.appendChild(reveal); node.appendChild(model);
    }
    return node;
  },
  finish(state, resultSlot, chId, qs) {
    const pct = state.mcqTotal ? Math.round((state.mcqCorrect / state.mcqTotal) * 100) : 0;
    const qstate = Store.quiz();
    const prev = qstate[chId];
    qstate[chId] = {
      bestPct: Math.max(pct, prev ? prev.bestPct : 0),
      lastPct: pct,
      attempts: (prev ? prev.attempts : 0) + 1,
      at: Date.now(),
    };
    Store.saveQuiz(qstate);
    resultSlot.replaceChildren(el('div', { class: 'quiz-result' },
      el('div', { class: 'score', text: state.mcqTotal ? pct + '%' : '✓' }),
      el('div', { class: 'page-sub', style: 'margin:6px 0 0',
        text: state.mcqTotal ? `${state.mcqCorrect} of ${state.mcqTotal} multiple-choice correct. Written/lab items are self-assessed above.`
                             : 'Written & lab exercises recorded. Compare yours to the model answers above.' })));
    resultSlot.scrollIntoView({ behavior: 'smooth', block: 'center' });
  },
};

/* ---------------------------------------------------------------------------
   10. Settings
   ------------------------------------------------------------------------- */
Views.settings = function () {
  const s = Store.settings();
  const body = $('#settingsBody'); body.innerHTML = '';
  const rows = [];

  rows.push(settingRow('Default narration speed',
    'Starting speed for the in-browser narrator. You can also drag the slider in the player. Apple Books has its own speed control for the offline file.',
    rangeControl(0.5, 4, 0.05, s.rate, v => { const st = Store.settings(); st.rate = v; Store.saveSettings(st); $('#rate').value = v; $('#rateVal').innerHTML = v.toFixed(2) + '&times;'; }, v => v.toFixed(2) + '×')));

  rows.push(settingRow('New cards per day',
    'How many never-seen flashcards to introduce per day, so a long gap never dumps hundreds of new cards on you at once. Set 0 for unlimited.',
    numberControl(s.dailyNewLimit, 0, 200, v => { const st = Store.settings(); st.dailyNewLimit = v; Store.saveSettings(st); updateDueBadgeAsync(); })));

  rows.push(settingRow('Review scope',
    '“Only chapters I’ve reached” keeps reviews tied to where you are in the book. “Whole book” quizzes you on everything.',
    selectControl([['reached', 'Only chapters I’ve reached'], ['all', 'Whole book']], s.reviewScope, v => { const st = Store.settings(); st.reviewScope = v; Store.saveSettings(st); updateDueBadgeAsync(); })));

  rows.push(settingRow('Auto-mark chapters read',
    'Mark a chapter as read once you scroll to the end of it.',
    toggleControl(s.autoMarkRead, v => { const st = Store.settings(); st.autoMarkRead = v; Store.saveSettings(st); })));

  rows.push(settingRow('Reading text size',
    'Font size for the reader, in pixels.',
    rangeControl(15, 26, 1, s.fontSize, v => { const st = Store.settings(); st.fontSize = v; Store.saveSettings(st); document.documentElement.style.setProperty('--reading-size', v + 'px'); }, v => v + 'px')));

  rows.forEach(r => body.appendChild(r));

  body.appendChild(el('div', { class: 'section-label', text: 'Your data' }));
  body.appendChild(el('p', { class: 'page-sub', text: 'Progress, schedules and scores live only in this browser. Back them up or move to another device here.' }));
  body.appendChild(el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap' },
    el('button', { class: 'btn subtle', onclick: exportData }, '⭳ Export my progress'),
    el('button', { class: 'btn subtle', onclick: importData }, '⭱ Import progress'),
    el('button', { class: 'btn ghost danger', onclick: resetData }, 'Reset everything')));
};
function settingRow(label, desc, control) {
  return el('div', { class: 'setting-row' },
    el('div', {}, el('div', { class: 's-label', text: label }), el('div', { class: 's-desc', text: desc })),
    control);
}
function rangeControl(min, max, step, val, onInput, fmt) {
  const out = el('span', { class: 'speed-val', html: fmt(val) });
  const r = el('input', { type: 'range', min, max, step, value: val,
    oninput: e => { const v = parseFloat(e.target.value); out.innerHTML = fmt(v); onInput(v); } });
  return el('div', { style: 'display:flex;align-items:center;gap:10px' }, r, out);
}
function numberControl(val, min, max, onChange) {
  return el('input', { type: 'number', value: val, min, max, onchange: e => onChange(clamp(parseInt(e.target.value) || 0, min, max)) });
}
function selectControl(opts, val, onChange) {
  const sel = el('select', { onchange: e => onChange(e.target.value) });
  opts.forEach(([v, label]) => { const o = el('option', { value: v, text: label }); if (v === val) o.selected = true; sel.appendChild(o); });
  return sel;
}
function toggleControl(val, onChange) {
  return selectControl([[true, 'On'], [false, 'Off']].map(([v, l]) => [String(v), l]), String(val), v => onChange(v === 'true'));
}
function exportData() {
  const dump = {};
  for (const k of Object.values(Store.K)) dump[k] = Store.get(k, null);
  const blob = new Blob([JSON.stringify({ app: 'the-ground-up', exported: new Date().toISOString(), data: dump }, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `ground-up-progress-${todayStr()}.json` });
  document.body.appendChild(a); a.click(); a.remove();
  toast('Progress exported');
}
function importData() {
  const inp = el('input', { type: 'file', accept: 'application/json' });
  inp.onchange = () => {
    const f = inp.files[0]; if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const data = parsed.data || parsed;
        for (const k of Object.values(Store.K)) if (data[k]) Store.set(k, data[k]);
        toast('Progress imported'); Router.go('home');
      } catch (e) { toast('Could not read that file.'); }
    };
    reader.readAsText(f);
  };
  inp.click();
}
function resetData() {
  if (!confirm('Erase all progress, schedules, quiz scores and settings on this device? This cannot be undone.')) return;
  for (const k of Object.values(Store.K)) localStorage.removeItem(k);
  Store._cache = {};
  toast('Everything reset'); Router.go('home');
}

/* ---------------------------------------------------------------------------
   11. Due badge + boot
   ------------------------------------------------------------------------- */
function updateDueBadge(n) {
  const b = $('#dueBadge');
  b.textContent = n; b.classList.toggle('zero', n === 0);
}
async function updateDueBadgeAsync() {
  if (!Data.book) return;
  const allCards = await Data.loadAllCards();
  updateDueBadge(Review.dueQueue(allCards).length);
}

async function boot() {
  // apply saved reading size early
  document.documentElement.style.setProperty('--reading-size', (Store.settings().fontSize || 19) + 'px');
  Narrator.init();
  Router.init();
  try { await Data.loadBook(); await updateDueBadgeAsync(); } catch (e) {
    $('#contentsList').innerHTML = '<div class="notice">Could not load <span class="kbd">data/book.json</span>. Make sure you are serving this folder over http (see README), not opening the file directly.</div>';
  }
}
if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', boot);

/* Exposed for Node-based self-tests (no effect in the browser). */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MD, SRS, slugify, splitSentences, DEFAULT_SETTINGS };
}
