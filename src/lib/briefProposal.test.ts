import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_EDITABLE_BRIEF_CHARS,
  buildBriefCommandHint,
  canUndoBrief,
  diffBriefs,
  extractBriefBlock,
  isBriefProposalStale,
  pushBriefUndo,
  splitBriefProposal,
  type BriefBase,
} from './briefProposal.ts';
import { getBriefProposalStrings } from './briefProposalI18n.ts';
import { parseEmotionTaggedReply, type FreeAiReply } from './freeAi.ts';

const own: BriefBase = { mode: 'image', prompt: 'Poster tông xanh lạnh', promptTouched: true };
const following: BriefBase = { mode: 'image', prompt: 'Live conversation:\n- You: hi', promptTouched: false };
const reply = (raw: string): FreeAiReply => ({ ...parseEmotionTaggedReply(raw), engine: 'pollinations' });
const split = (raw: string, base: BriefBase | null = own) => splitBriefProposal(reply(raw), base, 'vi');

test('a complete block becomes a proposal and leaves only the spoken words', () => {
  const out = split('[happy] Mình đổi sang tông ấm nhé! [[BRIEF]]Poster tông cam ấm\nChữ đậm[[/BRIEF]]');
  assert.equal(out.reply.text, 'Mình đổi sang tông ấm nhé!');
  assert.equal(out.reply.expression, 'smile');
  assert.equal(out.brief, 'Poster tông cam ấm\nChữ đậm');
});

test('bent markers, bold and code fences are still understood', () => {
  for (const raw of [
    'Ok nhé. [[ brief ]]Poster tông cam ấm[[ /brief ]]',
    'Ok nhé. [BRIEF]Poster tông cam ấm[/BRIEF]',
    'Ok nhé. **[[BRIEF]]** Poster tông cam ấm **[[/BRIEF]]**',
    'Ok nhé. ```\n[[BRIEF]]\nPoster tông cam ấm\n[[/BRIEF]]\n```',
    'Ok nhé. [[BRIEF]]"Poster tông cam ấm"[[END BRIEF]]',
    'Ok nhé. <BRIEF>Poster tông cam ấm</BRIEF>',
  ]) {
    const out = split(raw);
    assert.equal(out.reply.text, 'Ok nhé.', raw);
    assert.equal(out.brief, 'Poster tông cam ấm', raw);
  }
});

test('broken blocks never reach the spoken text and propose nothing', () => {
  for (const raw of [
    'Ok nhé. [[BRIEF]]Poster SECRET tông cam',
    'Ok nhé. [[BRIEF]]Poster SECRET [[/BRI',
    'Ok nhé. [[BRI',
    'Ok nhé. [BRIEF',
    'Ok nhé. [[',
    'Ok nhé. [[BREIF]]Poster SECRET[[/BRIEF]]',
    'Ok nhé. [[BRIEF Poster SECRET',
    'Ok nhé. [BRIEF Poster SECRET',
    'Ok nhé. [[BRIEF]]Poster SECRET[/BRIEF và nữa',
    'Ok nhé. [[TÓM TẮT]] SECRET [[/TÓM TẮT]]',
  ]) {
    const out = split(raw);
    assert.equal(out.reply.text, 'Ok nhé.', raw);
    assert.equal(out.brief, null, raw);
  }
  const closeOnly = split('Poster SECRET [[/BRIEF]] Bạn thấy sao?');
  assert.equal(closeOnly.reply.text, 'Bạn thấy sao?');
  assert.equal(closeOnly.brief, null);
});

test('an unclosed block does not swallow the complete one after it', () => {
  const out = split('A. [[BRIEF]]SECRET [[BRIEF]]Poster tông cam ấm[[/BRIEF]]');
  assert.equal(out.brief, 'Poster tông cam ấm');
  assert.equal(out.reply.text.includes('SECRET'), false);
});

test('a reply that is only a block gets a sentence to say', () => {
  const vi = getBriefProposalStrings('vi');
  assert.equal(split('[[BRIEF]]Poster tông cam ấm[[/BRIEF]]').reply.text, vi.spokenReady);
  assert.equal(split('[happy] [[BRIEF]]Poster tông cam').reply.text, vi.spokenFailed);
  const tagLast = split('[[BRIEF]]Poster tông cam ấm[[/BRIEF]] [happy] Xong bản nháp!');
  assert.equal(tagLast.reply.text, 'Xong bản nháp!');
  assert.equal(tagLast.reply.expression, 'smile');
});

test('ordinary replies pass through untouched', () => {
  const plain = reply('[happy] Brief này ổn rồi, giữ [phần 1] nhé.');
  const out = splitBriefProposal(plain, own, 'vi');
  assert.equal(out.reply, plain);
  assert.equal(out.brief, null);
});

test('echoed instructions, unchanged briefs and stray text are not proposals', () => {
  assert.equal(split('Ok. [[BRIEF]]the complete rewritten brief, keeping everything[[/BRIEF]]').brief, null);
  assert.equal(split('Ok. [[BRIEF]]Poster tông xanh lạnh[[/BRIEF]]').brief, null);
  assert.equal(split('Ok. [[BRIEF]]...[[/BRIEF]]').brief, null);
  assert.equal(split('Ok. [[BRIEF]]Poster tông cam ấm[[/BRIEF]]', null).brief, null);
});

test('the hint is short, never sends a brief that mirrors the chat, and carries long briefs whole', () => {
  assert.equal(buildBriefCommandHint(null), '');
  assert.ok(buildBriefCommandHint(own, `Brief: ${own.prompt}`).length < 340);
  assert.equal(buildBriefCommandHint(following).includes('Live conversation'), false);
  assert.match(buildBriefCommandHint(following), /based on this conversation/);

  const long = `${'a'.repeat(600)}TAIL`;
  assert.ok(buildBriefCommandHint({ ...own, prompt: long }, `Brief: ${long.slice(0, 200)} […] TAIL`).endsWith(long));
  const huge = { ...own, prompt: 'a'.repeat(MAX_EDITABLE_BRIEF_CHARS + 1) };
  assert.equal(buildBriefCommandHint(huge).includes('[[BRIEF]]'), false);
  assert.equal(split('Ok. [[BRIEF]]Poster tông cam ấm[[/BRIEF]]', huge).brief, null);
});

test('a proposal goes stale when its brief changes, not when the chat moves on', () => {
  assert.equal(isBriefProposalStale(own, { ...own }), false);
  assert.equal(isBriefProposalStale(own, { ...own, prompt: 'khác' }), true);
  assert.equal(isBriefProposalStale(own, { ...own, mode: 'video' }), true);
  assert.equal(isBriefProposalStale(own, { ...own, promptTouched: false }), true);
  assert.equal(isBriefProposalStale(following, { ...following, prompt: 'longer chat' }), false);
  assert.equal(isBriefProposalStale(following, { ...following, promptTouched: true }), true);
});

test('undo walks back through applied proposals and stops at a manual edit', () => {
  const first = pushBriefUndo([], { ...following, refinedPrompt: 'R' }, 'A');
  const atA = { mode: 'image' as const, prompt: 'A', promptTouched: true };
  assert.equal(canUndoBrief(first, atA), true);
  assert.deepEqual(first[0].before, { prompt: following.prompt, promptTouched: false, refinedPrompt: 'R' });
  const second = pushBriefUndo(first, { ...atA, refinedPrompt: null }, 'B');
  assert.equal(second.length, 2);
  assert.equal(canUndoBrief(second, { ...atA, prompt: 'B edited' }), false);
  assert.equal(pushBriefUndo(second, { ...atA, prompt: 'B edited', refinedPrompt: null }, 'C').length, 1);
});

test('the comparison marks only the words that change', () => {
  const diff = diffBriefs('Poster tông xanh lạnh, chữ to', 'Poster tông cam ấm, chữ to');
  assert.deepEqual(diff.before.filter((p) => p.changed).map((p) => p.text), ['xanh lạnh']);
  assert.deepEqual(diff.after.filter((p) => p.changed).map((p) => p.text), ['cam ấm']);
  assert.equal(diff.after.map((p) => p.text).join(''), 'Poster tông cam ấm, chữ to');
  const unrelated = diffBriefs('Cuộc trò chuyện dài về nhiều chuyện khác nhau', 'Poster tông cam ấm');
  assert.deepEqual(unrelated.after, [{ text: 'Poster tông cam ấm', changed: false }]);
});

test('extraction reports whether a block was attempted', () => {
  assert.equal(extractBriefBlock('Chào bạn').attempted, false);
  assert.equal(extractBriefBlock('Chào [[BRIEF]]').attempted, true);
});
