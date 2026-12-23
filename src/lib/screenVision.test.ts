import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPartnerSystemPrompt, freeAiChatReply } from './freeAi.ts';
import { canSendScreen, screenPromptLine, withVisibleScreen } from './screenVision.ts';
import { getScreenVisionStrings } from './screenVisionI18n.ts';
import { getSessionTimelineStrings } from './sessionTimelineI18n.ts';
import { USER_API_KEY_STORAGE_KEY } from './userApiKey.ts';

const FRAME = { mimeType: 'image/jpeg', data: 'U0NSRUVOLUZSQU1F' };
const LANGS = ['vi', 'ja', 'en', 'fr'] as const;

interface Call {
  url: string;
  body: string;
}

function setup(key: string | null, gemini: () => Response): Call[] {
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (name: string) => (name === USER_API_KEY_STORAGE_KEY ? key : null),
      setItem: () => {},
      removeItem: () => {},
    },
  };
  const calls: Call[] = [];
  let pollinations = 0;
  (globalThis as Record<string, unknown>).fetch = async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, body: String(init?.body ?? '') });
    if (url.includes('googleapis.com')) return gemini();
    // First Pollinations call fails so its POST retry is checked as well.
    return pollinations++ === 0
      ? new Response('busy', { status: 500 })
      : new Response('[neutral] free reply');
  };
  return calls;
}

const KEY = 'AIzaSyD-1234567890abcdefghijklmnopqrstuv';
const ok = () =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '[happy] I see it' }] } }] }));
const fail = (status: number, message: string) => () =>
  new Response(JSON.stringify({ error: { message } }), { status });

const ask = (language: (typeof LANGS)[number], screenshot?: typeof FRAME) =>
  freeAiChatReply({
    system: buildPartnerSystemPrompt('design', language, true),
    history: [],
    input: 'what do you see',
    language,
    screenshot,
  });

test('prompts say Miko cannot see unless the frame is attached', () => {
  for (const code of LANGS) {
    const unseen = screenPromptLine(code, true);
    const prompt = buildPartnerSystemPrompt('design', code, true, 'Brief: Poster');
    assert.ok(prompt.includes(unseen));
    const seen = withVisibleScreen(prompt, code);
    assert.equal(seen.includes(unseen), false);
    assert.match(seen, /Poster/);
    assert.ok(buildPartnerSystemPrompt('design', code, false).includes(screenPromptLine(code, false)));
  }
  assert.match(screenPromptLine('en', true), /CANNOT see/);
  assert.match(screenPromptLine('vi', true), /KHÔNG nhìn thấy/);
  assert.match(screenPromptLine('ja', true), /見えません/);
});

test('with a key, Gemini gets the frame as inlineData and a truthful prompt', async () => {
  for (const code of LANGS) {
    const calls = setup(KEY, ok);
    assert.equal((await ask(code, FRAME)).engine, 'gemini-key');
    assert.equal(calls.length, 1);
    const body = JSON.parse(calls[0].body);
    assert.deepEqual(body.contents[0].parts[0], { inlineData: FRAME });
    assert.match(body.contents[0].parts[1].text, /what do you see/);
    assert.equal(body.systemInstruction.parts[0].text.includes(screenPromptLine(code, true)), false);
  }
  // Same key, no frame (switched off): text only, and Miko is told so.
  const calls = setup(KEY, ok);
  await ask('en');
  const body = JSON.parse(calls[0].body);
  assert.equal(body.contents[0].parts.length, 1);
  assert.match(body.systemInstruction.parts[0].text, /CANNOT see/);
});

test('the frame never reaches Pollinations, with or without a key', async () => {
  const cases: Array<[string | null, () => Response]> = [
    [null, ok],
    [KEY, fail(429, 'quota')],
    [KEY, fail(500, 'internal')],
    [KEY, fail(400, 'Unable to process input image')],
    [KEY, () => { throw new TypeError('Failed to fetch'); }],
  ];
  for (const [key, gemini] of cases) {
    for (const code of LANGS) {
      const calls = setup(key, gemini);
      assert.equal((await ask(code, FRAME)).engine, 'pollinations');
      const free = calls.filter((call) => !call.url.includes('googleapis.com'));
      assert.equal(free.length, 2, 'GET then POST');
      for (const call of free) {
        const sent = decodeURIComponent(call.url) + call.body;
        assert.equal(sent.includes(FRAME.data), false);
        assert.equal(/inlineData|image\/jpeg/.test(sent), false);
        assert.ok(sent.includes(screenPromptLine(code, true)), 'told it cannot see');
      }
      if (!key) assert.equal(calls.length, 2, 'no key: nothing goes to Google');
    }
  }
});

test('a really invalid key is still reported when a frame is attached', async () => {
  setup(KEY, fail(400, 'API key not valid. Please pass a valid API key.'));
  await assert.rejects(() => ask('en', FRAME), /GEMINI_KEY_INVALID/);
});

test('sending needs a key, a shared screen and the switch', () => {
  const all = { hasKey: true, hasScreen: true, enabled: true };
  assert.equal(canSendScreen(all), true);
  for (const name of Object.keys(all)) assert.equal(canSendScreen({ ...all, [name]: false }), false);
});

test('new interface text exists in vi, ja and en, others use en', () => {
  for (const get of [getScreenVisionStrings, getSessionTimelineStrings]) {
    const en = get('en') as unknown as Record<string, unknown>;
    assert.equal(get('fr'), get('en'));
    for (const code of ['vi', 'ja'] as const) {
      const other = get(code) as unknown as Record<string, unknown>;
      for (const name of Object.keys(en)) {
        assert.ok(other[name], `${code}.${name}`);
        if (typeof en[name] === 'string') assert.notEqual(other[name], en[name]);
      }
    }
  }
});
