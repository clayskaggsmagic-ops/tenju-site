/* Node self-tests for the pure logic in app.js (SM-2 scheduler, Markdown parser,
   sentence splitter). Run: node build/selftest.cjs  — exits non-zero on failure. */
const assert = require('assert');
const path = require('path');
const { MD, SRS, slugify, splitSentences } = require(path.join(__dirname, '..', 'app.js'));

let passed = 0;
const ok = (name, fn) => { try { fn(); passed++; console.log('  ✓', name); }
  catch (e) { console.error('  ✗', name, '\n     ', e.message); process.exitCode = 1; } };

console.log('SM-2 scheduler');
ok('fresh card is new, not due', () => {
  const c = SRS.freshCard();
  assert.strictEqual(SRS.isNew(c), true, 'fresh card should be new (intro=null)');
});
ok('first Good review schedules ~1 day and marks introduced', () => {
  let c = SRS.freshCard();
  c = SRS.schedule(c, 2);            // Good
  assert.strictEqual(c.reps, 1);
  assert.ok(c.interval >= 1);
  assert.ok(c.intro !== null, 'should record intro date');
});
ok('Easy grows interval faster than Good', () => {
  let g = SRS.schedule(SRS.freshCard(), 2);
  let e = SRS.schedule(SRS.freshCard(), 3);
  assert.ok(e.interval >= g.interval);
});
ok('Again resets reps and lowers ease', () => {
  let c = SRS.freshCard();
  c = SRS.schedule(c, 2); c = SRS.schedule(c, 2);
  const easeBefore = c.ease;
  c = SRS.schedule(c, 0);
  assert.strictEqual(c.reps, 0);
  assert.strictEqual(c.lapses, 1);
  assert.ok(c.ease <= easeBefore);
});
ok('intervals never explode beyond cap', () => {
  let c = SRS.freshCard();
  for (let i = 0; i < 40; i++) c = SRS.schedule(c, 3);
  assert.ok(c.interval <= 730, 'interval capped at ~2 years, got ' + c.interval);
});
ok('overdue card (sporadic use) is still due, not broken', () => {
  let c = SRS.schedule(SRS.freshCard(), 2);
  c.due = '2000-01-01';              // simulate long absence
  assert.strictEqual(SRS.isDue(c), true);
});

console.log('Markdown front-matter');
ok('splits YAML front-matter and parses list + scalars', () => {
  const src = '---\nid: ch99\nnum: 99\ntitle: "Hello, World"\nobjectives:\n  - "First thing"\n  - "Second thing"\nsummary: A short summary.\n---\n# Body\nA paragraph.';
  const { meta, body } = MD.splitFrontMatter(src);
  assert.strictEqual(meta.id, 'ch99');
  assert.strictEqual(meta.title, 'Hello, World');
  assert.deepStrictEqual(meta.objectives, ['First thing', 'Second thing']);
  assert.ok(body.startsWith('# Body'));
});

console.log('Markdown rendering');
ok('headings, bold, italic, code, lists, blockquote, code fence', () => {
  const html = MD.render([
    '## A heading', '',
    'Some **bold** and *italic* and `code`.', '',
    '- one', '- two', '',
    '> a quote', '',
    '```', 'rm -rf /  # not executed, just shown', '```',
  ].join('\n'));
  assert.ok(html.includes('<h2'), 'h2');
  assert.ok(html.includes('<strong>bold</strong>'), 'bold');
  assert.ok(html.includes('<em>italic</em>'), 'italic');
  assert.ok(html.includes('<code>code</code>'), 'inline code');
  assert.ok(html.includes('<ul><li>one</li><li>two</li></ul>'), 'list');
  assert.ok(html.includes('<blockquote>'), 'blockquote');
  assert.ok(html.includes('<pre><code>'), 'code fence');
});
ok('escapes HTML to prevent injection from content', () => {
  const html = MD.render('A paragraph with <script>alert(1)</script> in it.');
  assert.ok(!html.includes('<script>'), 'script tag must be escaped');
  assert.ok(html.includes('&lt;script&gt;'), 'should show escaped');
});
ok('slugify produces stable ids', () => {
  assert.strictEqual(slugify('The OSI & TCP/IP Models!'), 'the-osi-tcp-ip-models');
});

console.log('Sentence splitter (narration)');
ok('splits prose into sentences', () => {
  const s = splitSentences('This is one. Is this two? Yes! And a trailing clause');
  assert.ok(s.length >= 3, 'expected >=3 sentences, got ' + s.length);
});

console.log(`\n${passed} checks passed.`);
if (process.exitCode) console.error('SELF-TEST FAILED'); else console.log('SELF-TEST OK');
