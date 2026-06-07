// Headless integration test for The Ground Up app, using jsdom.
// Boots the real index.html + app.js, shims fetch/speech, drives the views.
// Requires jsdom (npm install jsdom). Run from cyberbook/:  node build/integration.mjs
import { JSDOM } from 'jsdom';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
let failed = 0, passed = 0;
const ok = (name, cond) => { if (cond) { passed++; console.log('  ✓', name); }
  else { failed++; console.error('  ✗', name); } };
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

const html = readFileSync(resolve(APP, 'index.html'), 'utf8');
const appjs = readFileSync(resolve(APP, 'app.js'), 'utf8');

const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'dangerously' });
const { window } = dom;

// --- shims -----------------------------------------------------------------
window.structuredClone = structuredClone;
window.fetch = async (url) => {
  const clean = normalize(url.replace(/^\.?\//, ''));
  const path = resolve(APP, clean);
  if (!existsSync(path)) return { ok: false, status: 404, async json(){throw new Error('404')}, async text(){return ''} };
  const body = readFileSync(path, 'utf8');
  return { ok: true, status: 200, async json(){ return JSON.parse(body); }, async text(){ return body; } };
};
window.speechSynthesis = { getVoices: () => [], speak(){}, cancel(){}, set onvoiceschanged(_){}, get onvoiceschanged(){return null;} };
window.SpeechSynthesisUtterance = class { constructor(t){ this.text = t; } };
window.scrollTo = () => {};
window.confirm = () => true;
window.Element.prototype.scrollIntoView = function(){};

// --- run app.js inside the window realm, exposing internals for the test ---
window.eval(appjs + '\n;globalThis.__app={boot,Router,Views,Data,Store,Review,collectSentences};');
const A = window.__app || window.globalThis.__app;

(async () => {
  console.log('Boot');
  await A.boot();          // boot() returns a promise
  await settle();
  const doc = window.document;
  ok('home stats rendered', doc.querySelector('#statGrid').children.length >= 3);
  ok('due badge present', !!doc.querySelector('#dueBadge'));

  console.log('Contents view');
  A.Router.go('contents'); await settle();
  const rows = doc.querySelectorAll('#contentsList .chapter-row');
  ok('contents lists all 54 chapters', rows.length === 54);
  ok('contents shows part blocks', doc.querySelectorAll('#contentsList .part-block').length === 7);

  console.log('Reader view (ch01)');
  A.Router.go('reader', 'ch01'); await settle();
  const body = doc.querySelector('#readerBody');
  ok('reader rendered a heading', !!body.querySelector('h1, h2'));
  ok('reader wrapped sentences for narration', body.querySelectorAll('.sentence').length > 5);
  ok('reader nav has next link', /Next/.test(doc.querySelector('#readerNav').textContent));
  ok('visiting recorded lastChapter', JSON.parse(window.localStorage.getItem('cyberbook.progress.v1')).lastChapter === 'ch01');

  console.log('Narrator can build a sentence list');
  const nSent = A.collectSentences(doc.querySelector('#readerBody')).length;
  ok('collectSentences returns sentences', nSent > 5);

  console.log('Review view + grade a card');
  A.Router.go('review'); await settle();
  let card = doc.querySelector('#reviewStage .flashcard');
  ok('a flashcard is shown (cards are due/new)', !!card);
  if (card) {
    const front = card.querySelector('.fc-front').textContent.trim();
    ok('card has a non-empty front', front.length > 0);
    A.Review.grade(2); await settle();   // grade Good
    const srs = JSON.parse(window.localStorage.getItem('cyberbook.srs.v1'));
    const graded = Object.values(srs).filter(c => c.reps >= 1).length;
    ok('grading persisted an SM-2 schedule', graded >= 1);
  }

  console.log('Decks view');
  A.Router.go('decks'); await settle();
  ok('decks rendered cards', doc.querySelectorAll('#decksList .deck-card').length > 5);

  console.log('Quiz view (ch01) + answer an MCQ');
  A.Router.go('quizzes', 'ch01'); await settle();
  const qs = doc.querySelectorAll('#quizzesList .quiz-q');
  ok('quiz questions rendered', qs.length > 0);
  const mcq = [...qs].find(q => q.querySelector('.choice'));
  if (mcq) {
    const choices = mcq.querySelectorAll('.choice');
    choices[0].dispatchEvent(new window.Event('click'));
    await settle();
    ok('answering an MCQ reveals correct/explanation',
       !!mcq.querySelector('.correct') && mcq.querySelector('.q-explain').style.display !== 'none');
  }

  console.log('Settings view');
  A.Router.go('settings'); await settle();
  ok('settings rendered controls', doc.querySelectorAll('#settingsBody .setting-row').length >= 4);

  console.log(`\n${passed} passed, ${failed} failed.`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('TEST CRASHED:', e); process.exit(2); });
