import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanTranscript, cleanTranscriptText } from './transcriptClean.ts';

const check = (language: string, cases: Array<[string, string]>) => {
  for (const [input, expected] of cases) {
    assert.equal(cleanTranscriptText(input, language).text, expected, `${language}: ${input}`);
  }
};

test('removes hesitation sounds and tidies what surrounds them', () => {
  check('vi', [
    ['Ờ, tôi nghĩ là được', 'Tôi nghĩ là được'],
    ['tôi ờm muốn đổi màu', 'tôi muốn đổi màu'],
    ['tôi, ờ, muốn đổi màu', 'tôi, muốn đổi màu'],
    ['Đẹp rồi. Ừm, còn chữ thì sao?', 'Đẹp rồi. Còn chữ thì sao?'],
    ['để xem ờm.', 'để xem.'],
    ['để xem, ờ', 'để xem'],
    ['um tôi nghĩ uh vậy', 'tôi nghĩ vậy'],
    ['ờ ờ ờm', ''],
  ]);
  check('en', [
    ['Um, I think uh this works', 'I think this works'],
    ['so um the title', 'so the title'],
  ]);
  check('ja', [
    ['えーと、今日はロゴです', '今日はロゴです'],
    ['今日は、えーっと、雨です。', '今日は、雨です。'],
    ['それでえっと次に', 'それで次に'],
    ['あのー、質問です', '質問です'],
    ['そうです、えーと。', 'そうです。'],
  ]);
});

test('keeps real words that only look like hesitation', () => {
  check('vi', [
    ['ừ đúng rồi', 'ừ đúng rồi'],
    ['nói ậm ờ mãi', 'nói ậm ờ mãi'],
    ['cây cối um tùm', 'cây cối um tùm'],
    ['Um tùm quá', 'Um tùm quá'],
  ]);
  check('en', [
    ['uh huh', 'uh huh'],
    ['uh-huh, right', 'uh-huh, right'],
    ['the word "um" is short', 'the word "um" is short'],
  ]);
  check('de', [['Wir treffen uns um 5 Uhr', 'Wir treffen uns um 5 Uhr']]);
  check('pt', [['Um, dois, três', 'Um, dois, três']]);
  check('ja', [
    ['考えと行動', '考えと行動'],
    ['ええと思います', 'ええと思います'],
    ['あのうちの犬', 'あのうちの犬'],
    ['えーと言った', 'えーと言った'],
  ]);
});

test('collapses stutters', () => {
  check('vi', [
    ['nó, nó, nó, nó rất đẹp', 'nó rất đẹp'],
    ['nó, nó nó, nó rất đẹp', 'nó rất đẹp'],
    ['Nó nó nó rất đẹp', 'Nó rất đẹp'],
    ['tôi, tôi muốn', 'tôi muốn'],
    ['cái này nó... nó hơi to', 'cái này nó hơi to'],
    ['nó ờ nó hơi to', 'nó hơi to'],
    ['Là, là, là vậy.', 'Là vậy.'],
  ]);
  check('en', [['I, I think the the the title', 'I think the title']]);
  check('ja', [['これ、これ、これ', 'これ']]);
});

test('keeps meaningful repetition', () => {
  for (const text of [
    'màu xanh xanh',
    'luôn luôn đúng',
    'từ từ thôi',
    'người người, nhà nhà',
    'năm năm nữa',
    'số tám tám tám',
    'số chín không không không',
    'mã 1, 1, 2',
    'ha ha ha vui quá',
    'rất, rất đẹp',
    'Không. Không. Không.',
    'xa xa,  gần gần',
  ]) {
    assert.deepEqual(cleanTranscriptText(text, 'vi'), { text, removedWords: 0 });
  }
  check('vi', [
    ['từ từ, từ từ thôi', 'từ từ thôi'],
    ['từ từ từ thôi', 'từ từ thôi'],
    ['luôn luôn luôn đúng', 'luôn luôn đúng'],
  ]);
  check('ja', [['いろいろ、もしもし', 'いろいろ、もしもし']]);
  check('en', [['she had had enough', 'she had had enough']]);
});

test('cleanTranscript drops emptied lines, keeps untouched entries and is idempotent', () => {
  const lines = [
    { id: 1, speaker: 'you' as const, text: 'ờ, ờm', timestampSec: 1 },
    { id: 2, speaker: 'gemini' as const, text: 'Chào bạn!', timestampSec: 2 },
    { id: 3, speaker: 'you' as const, text: 'nó, nó, nó đẹp', timestampSec: 4 },
  ];
  const result = cleanTranscript(lines, 'vi');
  assert.deepEqual(result.entries.map((e) => [e.id, e.text]), [[2, 'Chào bạn!'], [3, 'nó đẹp']]);
  assert.equal(result.entries[0], lines[1]);
  assert.deepEqual(
    [result.removedWords, result.changedLines, result.removedLines],
    [4, 1, 1],
  );
  assert.equal(cleanTranscript(result.entries, 'vi').removedWords, 0);
  assert.equal(lines[2].text, 'nó, nó, nó đẹp');
});
