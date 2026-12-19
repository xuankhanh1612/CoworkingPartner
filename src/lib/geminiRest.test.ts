/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GEMINI_TEXT_MODELS,
  GeminiRestError,
  generateGeminiText,
  verifyGeminiApiKey,
} from './geminiRest.ts';
import { freeAiChatReply } from './freeAi.ts';
import { USER_API_KEY_STORAGE_KEY } from './userApiKey.ts';

const KEY = 'AIzaSyD-1234567890abcdefghijklmnopqrstuv';

type FetchCall = { url: string; init: RequestInit };

function mockFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>): FetchCall[] {
  const calls: FetchCall[] = [];
  (globalThis as Record<string, unknown>).fetch = async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init: init ?? {} });
    return handler(url, init ?? {});
  };
  return calls;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('generateGeminiText calls the REST endpoint with the user key header', async () => {
  const calls = mockFetch(() =>
    jsonResponse({ candidates: [{ content: { parts: [{ text: ' [happy] Looks sharp!' }] } }] }),
  );
  const text = await generateGeminiText({ apiKey: KEY, prompt: 'Hi', system: 'Be Miko' });
  assert.equal(text, '[happy] Looks sharp!');
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, new RegExp(`/models/${GEMINI_TEXT_MODELS[0]}:generateContent$`));
  assert.equal((calls[0].init.headers as Record<string, string>)['x-goog-api-key'], KEY);
  const body = JSON.parse(String(calls[0].init.body));
  assert.equal(body.systemInstruction.parts[0].text, 'Be Miko');
});

test('generateGeminiText falls through on 404 and flags invalid keys', async () => {
  let call = 0;
  mockFetch(() => {
    call += 1;
    if (call === 1) return jsonResponse({ error: { message: 'model not found' } }, 404);
    return jsonResponse({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] });
  });
  assert.equal(await generateGeminiText({ apiKey: KEY, prompt: 'Hi' }), 'ok');
  assert.equal(call, 2);

  mockFetch(() => jsonResponse({ error: { message: 'API key not valid. Please pass a valid API key.' } }, 400));
  await assert.rejects(
    () => generateGeminiText({ apiKey: KEY, prompt: 'Hi' }),
    (err: unknown) => err instanceof GeminiRestError && err.invalidKey === true,
  );

  mockFetch(() => jsonResponse({ candidates: [{ content: { parts: [{ text: '   ' }] } }] }));
  await assert.rejects(() => generateGeminiText({ apiKey: KEY, prompt: 'Hi' }), /returned nothing/);
});

test('verifyGeminiApiKey distinguishes invalid keys from offline failures', async () => {
  mockFetch(() => jsonResponse({ candidates: [{ content: { parts: [{ text: 'pong' }] } }] }));
  assert.deepEqual(await verifyGeminiApiKey(` ${KEY} `), { ok: true });

  mockFetch(() => jsonResponse({ error: { message: 'API key not valid' } }, 400));
  assert.deepEqual(await verifyGeminiApiKey(KEY), { ok: false, reason: 'invalid' });

  (globalThis as Record<string, unknown>).fetch = async () => {
    throw new TypeError('Failed to fetch');
  };
  assert.deepEqual(await verifyGeminiApiKey(KEY), { ok: false, reason: 'unreachable' });

  assert.deepEqual(await verifyGeminiApiKey('   '), { ok: false, reason: 'invalid' });
});

test('freeAiChatReply stays keyless by default, uses the saved key, and falls back on quota', async () => {
  delete (globalThis as Record<string, unknown>).window;

  // Keyless default: Pollinations endpoint only.
  const keylessCalls = mockFetch(() => new Response('[happy] Hello from free AI', { status: 200 }));
  const keyless = await freeAiChatReply({
    system: 'sys',
    history: [],
    input: 'hi',
    language: 'en',
  });
  assert.equal(keyless.engine, 'pollinations');
  assert.match(keylessCalls[0].url, /text\.pollinations\.ai/);

  // Saved key: Gemini REST answers with the smarter engine.
  const store = new Map<string, string>([[USER_API_KEY_STORAGE_KEY, KEY]]);
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  };
  const smartCalls = mockFetch(() =>
    jsonResponse({ candidates: [{ content: { parts: [{ text: '[happy] Smart answer' }] } }] }),
  );
  const smart = await freeAiChatReply({
    system: 'sys',
    history: [],
    input: 'hi',
    language: 'en',
  });
  assert.equal(smart.engine, 'gemini-key');
  assert.equal(smart.text, 'Smart answer');
  assert.match(smartCalls[0].url, /generativelanguage\.googleapis\.com/);

  // Quota/429: falls back to keyless Pollinations without failing.
  let quotaCall = 0;
  mockFetch(() => {
    quotaCall += 1;
    if (quotaCall === 1) return jsonResponse({ error: { message: 'Resource has been exhausted (quota)' } }, 429);
    return new Response('[neutral] Fallback reply', { status: 200 });
  });
  const fallback = await freeAiChatReply({
    system: 'sys',
    history: [],
    input: 'hi',
    language: 'en',
  });
  assert.equal(fallback.engine, 'pollinations');
  assert.equal(fallback.text, 'Fallback reply');

  // Invalid key: surfaces a dedicated error instead of silently hiding it.
  mockFetch(() => jsonResponse({ error: { message: 'API key not valid.' } }, 400));
  await assert.rejects(
    () => freeAiChatReply({ system: 'sys', history: [], input: 'hi', language: 'en' }),
    /GEMINI_KEY_INVALID/,
  );
});
