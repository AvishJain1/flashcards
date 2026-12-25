import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readApkg, fieldText, fromCloze, unzip } from '../js/anki.js';

test('fields become plain text', () => {
  assert.deepEqual(fieldText('<div>Caf&eacute; &amp; <b>bar</b></div><div>a&nbsp;b<br>c &#233;&#x1F600;</div><img src="my%20cat.jpg">[sound:x.mp3]'), { text: 'Caf&eacute; & bar\na b\nc é😀', image: 'my cat.jpg' }); assert.equal(fieldText('1 &lt; 2 and x < y').text, '1 < 2 and x < y'); assert.equal(fieldText('<style>p{}</style>hi').text, 'hi');
  assert.equal(fromCloze('{{c1::Paris::city}} is in {{c2::France}}'), '{{Paris}} is in {{France}}');
});
test('reads a real .apkg, with long fields, several decks and a picture', async () => {
  const d = await readApkg(await readFile(new URL('./fixtures/sample.apkg', import.meta.url))); assert.deepEqual(d.decks.map((x) => [x.name, x.notes.length]).sort(), [['Travel: Words', 402], ['World', 2]]);
  const w = d.decks.find((x) => x.name === 'World').notes; assert.deepEqual(w.map((n) => n.type).sort(), ['basic', 'cloze']); assert.equal(w.find((n) => n.type === 'cloze').front, 'The capital of {{France}} is {{Paris}}'); assert.equal(w.find((n) => n.type === 'basic').images.front, 'flag.png'); assert.equal((await d.media['flag.png']())[1], 0x50);
  const t = d.decks.find((x) => x.name !== 'World').notes; assert.equal(t.filter((n) => n.type === 'both').length, 1); assert.ok(t.some((n) => n.back.length === 20000 && /^é+$/.test(n.back)), 'a field spread over many pages'); assert.ok(t.some((n) => n.front === 'word 399' && n.back === 'Wort 399')); assert.deepEqual(t.find((n) => n.front === 'word 7').tags, ['de', 'seven']);
});
test('other files are refused', async () => { assert.throws(() => unzip(new Uint8Array(50))); await assert.rejects(readApkg(new TextEncoder().encode('hello'))); });
