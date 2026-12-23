import test from 'node:test';
import assert from 'node:assert/strict';
import { ECHO_GRACE_MS, removePartnerEcho, stripEcho } from './echoGuard.ts';

const VI = 'Bạn thích nền màu xanh rừng hay màu vàng nghệ cho trang này?';

test('the partner hearing itself is dropped, even partly misheard', () => {
  assert.equal(stripEcho('bạn thích nền màu xanh rừng hay màu vàng nghệ cho trang này', VI), '');
  assert.equal(stripEcho('màu xanh rừng hay màu', VI), '');
  assert.equal(stripEcho('bạn thích nền màu xanh dừng hay màu vàng nghệ', VI), '');
  assert.equal(stripEcho('bạn thích nền màu xanh dừng hai', VI), '', 'misheard tail');
  assert.equal(
    stripEcho('今日はどのデザインを見ていきましょうか', 'こんにちは！今日はどのデザインを見ていきましょうか？'),
    '',
  );
});

test('the user can interrupt, alone or on top of the echo', () => {
  assert.equal(stripEcho('khoan đã, đổi chủ đề đi', VI), 'khoan đã, đổi chủ đề đi');
  assert.equal(stripEcho('dừng lại', VI), 'dừng lại');
  assert.equal(
    stripEcho('bạn thích nền màu xanh rừng khoan đã mình muốn hỏi giá trước', VI),
    'khoan đã mình muốn hỏi giá trước',
  );
  assert.equal(stripEcho(`${VI} Màu xanh`, VI), 'Màu xanh', 'answer glued to the question');
  assert.equal(stripEcho('デザインではなくて料金の話がしたいです', '今日はどのデザインを見ますか？'),
    'デザインではなくて料金の話がしたいです');
});

test('only speech that overlaps the phrase counts as echo', () => {
  const line = { text: VI, startedAt: 1000, endedAt: 5000 };
  assert.equal(removePartnerEcho('màu xanh rừng', 4000, [line]), '');
  assert.equal(
    removePartnerEcho('màu xanh rừng', 5000 + ECHO_GRACE_MS + 1, [line]),
    'màu xanh rừng',
    'an answer after the question is kept',
  );
  assert.equal(removePartnerEcho('màu xanh rừng', 90_000, [{ ...line, endedAt: Infinity }]), '');
  assert.equal(removePartnerEcho('xin chào', 0, []), 'xin chào');
});
