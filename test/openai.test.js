import test from 'node:test';
import assert from 'node:assert/strict';
import { createOpenAIClient, toContent, toToolChoice, reasoningFor, baseUrl, sumberDariOutput } from '../src/openai.js';
import { TOOL_SOAL, TOOL_TOLAK, generateSoal, toApiError, DEFAULT_MODELS, MODEL_PRESETS, defaultProvider } from '../src/soalService.js';

const reply = (json, { status = 200, headers = {} } = {}) => ({ ok: status < 400, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => json });
const TEKS = 'الْمِيَاهُ الَّتِي يَجُوزُ بِهَا التَّطْهِيرُ سَبْعُ مِيَاهٍ: مَاءُ السَّمَاءِ، وَمَاءُ الْبَحْرِ، وَمَاءُ النَّهْرِ';
const soal = { stimulus: 's', pertanyaan: 'q?', pilihan_a: 'a', pilihan_b: 'b', pilihan_c: 'c', pilihan_d: 'd', pilihan_e: 'e', kunci_jawaban: 'C', pembahasan: 'p', indikator_kisi_kisi: 'Peserta didik dapat x' };
const panggil = (name, args) => ({ type: 'function_call', name, call_id: 'call_1', arguments: JSON.stringify(args) });
const ARGS = { model: 'gpt-6.2-sol', max_tokens: 10, system: '', tools: [TOOL_TOLAK], messages: [{ role: 'user', content: 'x' }] };

test('create: permintaan Responses API memakai kunci di header Bearer, tool_choice required, store false; function_call dipetakan', async () => {
  let seen;
  const c = createOpenAIClient({ apiKey: 'sk-KUNCI', env: {}, fetchImpl: async (url, init) => { seen = { url, init }; return reply({ status: 'completed', output: [{ type: 'reasoning', summary: [] }, panggil('buat_soal', soal)], usage: { input_tokens: 5, output_tokens: 7, output_tokens_details: { reasoning_tokens: 3 } } }); } });
  const r = await c.messages.create({ model: 'gpt-6.2-sol', max_tokens: 3000, system: 'SYS', tools: [TOOL_SOAL, TOOL_TOLAK], tool_choice: { type: 'any' }, messages: [{ role: 'user', content: 'halo' }] });
  assert.equal(r.stop_reason, 'tool_use');
  assert.deepEqual(r.content, [{ type: 'tool_use', name: 'buat_soal', input: soal }]);
  assert.deepEqual(r.usage, { input_tokens: 5, output_tokens: 7, reasoning_tokens: 3 });
  assert.equal(seen.url, 'https://api.openai.com/v1/responses');
  assert.ok(!seen.url.includes('sk-KUNCI'));
  assert.equal(seen.init.headers.Authorization, 'Bearer sk-KUNCI');
  const body = JSON.parse(seen.init.body);
  assert.equal(body.model, 'gpt-6.2-sol'); assert.equal(body.instructions, 'SYS');
  assert.equal(body.tool_choice, 'required'); assert.equal(body.store, false);
  assert.deepEqual(body.reasoning, { effort: 'low' });
  assert.equal(body.tools.length, 2); assert.equal(body.tools[0].type, 'function'); assert.equal(body.tools[0].name, 'buat_soal');
  assert.deepEqual(body.tools[0].parameters, TOOL_SOAL.input_schema);
  assert.deepEqual(body.input, [{ role: 'user', content: 'halo' }]);
  assert.ok(body.max_output_tokens >= 8192);
});

test('create: terpotong, tanpa alat, penolakan, dan galat HTTP dipetakan', async () => {
  const mk = (resp) => createOpenAIClient({ apiKey: 'k', env: {}, sleep: async () => {}, fetchImpl: async () => resp });
  assert.equal((await mk(reply({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [] })).messages.create(ARGS)).stop_reason, 'max_tokens');
  assert.deepEqual(await mk(reply({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '' }] }] })).messages.create(ARGS), { stop_reason: 'end_turn', content: [{ type: 'text', text: '' }] });
  assert.deepEqual(await mk(reply({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'tidak' }] }] })).messages.create(ARGS), { stop_reason: 'refusal', content: [] });
  assert.deepEqual(await mk(reply({ status: 'incomplete', incomplete_details: { reason: 'content_filter' }, output: [] })).messages.create(ARGS), { stop_reason: 'refusal', content: [] });
  // argumen JSON rusak tidak membuat server crash; hasil tanpa isi ditolak oleh pemanggil
  const rusak = await mk(reply({ status: 'completed', output: [{ type: 'function_call', name: 'buat_soal', arguments: '{rusak' }] })).messages.create(ARGS);
  assert.deepEqual(rusak.content, [{ type: 'tool_use', name: 'buat_soal', input: {} }]);

  const e429 = await mk(reply({ error: { message: 'rate', code: 'rate_limit_exceeded' } }, { status: 429, headers: { 'retry-after': '12' } })).messages.create(ARGS).catch((e) => e);
  assert.equal(toApiError(e429).code, 'RATE_LIMIT'); assert.equal(toApiError(e429).retryAfter, 12);
  const eKuota = await mk(reply({ error: { message: 'You exceeded your current quota', code: 'insufficient_quota' } }, { status: 429 })).messages.create(ARGS).catch((e) => e);
  assert.equal(toApiError(eKuota).code, 'AI_QUOTA_HABIS');
  const e401 = await mk(reply({ error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } }, { status: 401 })).messages.create(ARGS).catch((e) => e);
  assert.equal(toApiError(e401).code, 'SERVER_AUTH');
  const e404 = await mk(reply({ error: { message: 'model not found', code: 'model_not_found' } }, { status: 404 })).messages.create(ARGS).catch((e) => e);
  assert.equal(toApiError(e404).code, 'AI_MODEL_NOT_FOUND');
  const e400 = await mk(reply({ error: { message: 'bad' } }, { status: 400 })).messages.create(ARGS).catch((e) => e);
  assert.equal(toApiError(e400).code, 'AI_REQUEST_REJECTED');
  const e503 = await mk(reply({ error: { message: 'overloaded' } }, { status: 503 })).messages.create(ARGS).catch((e) => e);
  assert.equal(toApiError(e503).code, 'AI_OVERLOADED');
  const net = await createOpenAIClient({ apiKey: 'k', env: {}, fetchImpl: async () => { throw new Error('x'); } }).messages.create(ARGS).catch((e) => e);
  assert.equal(toApiError(net).code, 'AI_UNREACHABLE');
  const slow = await createOpenAIClient({ apiKey: 'k', env: {}, timeoutMs: 10, fetchImpl: (u, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(Object.assign(new Error('a'), { name: 'AbortError' })))) }).messages.create(ARGS).catch((e) => e);
  assert.equal(toApiError(slow).code, 'AI_TIMEOUT');
});

test('create: 503 sesaat dicoba ulang lalu berhasil; kunci tidak pernah muncul di pesan galat', async () => {
  let n = 0;
  const c = createOpenAIClient({ apiKey: 'sk-RAHASIA', env: {}, sleep: async () => {}, fetchImpl: async () => (++n < 3 ? reply({ error: { message: 'busy' } }, { status: 503 }) : reply({ status: 'completed', output: [panggil('buat_soal', soal)] })) });
  assert.equal((await c.messages.create({ ...ARGS, tools: [TOOL_SOAL] })).stop_reason, 'tool_use'); assert.equal(n, 3);
  const bad = createOpenAIClient({ apiKey: 'sk-RAHASIA', env: {}, fetchImpl: async () => reply({ error: { message: 'x' } }, { status: 401 }) });
  const e = await bad.messages.create(ARGS).catch((x) => x);
  assert.ok(!JSON.stringify({ m: e.message, h: e.headers }).includes('sk-RAHASIA'));
});

test('cariWeb: tool web_search tanpa alat fungsi; sumber dari anotasi url_citation (utm dibuang, tanpa duplikat) dan kueri dari web_search_call', async () => {
  let body;
  const c = createOpenAIClient({ apiKey: 'k', env: {}, fetchImpl: async (u, init) => { body = JSON.parse(init.body); return reply({ status: 'completed', output: [
    { type: 'web_search_call', action: { type: 'search', query: 'hukum qunut subuh' } },
    { type: 'message', content: [{ type: 'output_text', text: 'Ringkasan.', annotations: [
      { type: 'url_citation', url: 'https://nu.or.id/a?utm_source=openai', title: 'NU' },
      { type: 'url_citation', url: 'https://nu.or.id/a?utm_source=openai', title: 'NU lagi' },
      { type: 'url_citation', url: 'https://muhammadiyah.or.id/q', title: 'Qunut' }] }] }] }); } });
  const r = await c.messages.create({ model: 'gpt-6.2-sol', max_tokens: 100, system: 's', messages: [{ role: 'user', content: 'q' }], cariWeb: true });
  assert.deepEqual(body.tools, [{ type: 'web_search' }]); assert.equal(body.tool_choice, 'auto');
  assert.deepEqual(r.content, [{ type: 'text', text: 'Ringkasan.' }]);
  assert.deepEqual(r.sumber, [{ url: 'https://nu.or.id/a', title: 'NU' }, { url: 'https://muhammadiyah.or.id/q', title: 'Qunut' }]);
  assert.deepEqual(r.kueri, ['hukum qunut subuh']);
  assert.deepEqual(sumberDariOutput(undefined), []);
});

test('pembantu: gambar base64, tool_choice, reasoning, base URL', () => {
  assert.deepEqual(toContent([{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'QUJD' } }, { type: 'text', text: 'baca' }]),
    [{ type: 'input_image', image_url: 'data:image/jpeg;base64,QUJD' }, { type: 'input_text', text: 'baca' }]);
  assert.deepEqual(toContent([{ type: 'text', text: 'jawab' }], 'assistant'), [{ type: 'output_text', text: 'jawab' }]);
  assert.equal(toToolChoice({ type: 'any' }), 'required'); assert.equal(toToolChoice(undefined), 'required'); assert.equal(toToolChoice({ type: 'auto' }), 'auto');
  assert.deepEqual(toToolChoice({ type: 'tool', name: 'x' }), { type: 'function', name: 'x' });
  assert.deepEqual(reasoningFor('gpt-6.2-astra', {}), { effort: 'low' });
  assert.deepEqual(reasoningFor('gpt-6.2-sol', { OPENAI_REASONING_EFFORT: 'High' }), { effort: 'high' });
  assert.deepEqual(reasoningFor('o4-mini', { OPENAI_REASONING_EFFORT: 'ngawur' }), { effort: 'low' });
  assert.equal(reasoningFor('gpt-6.2-sol', { OPENAI_REASONING_EFFORT: 'off' }), undefined);
  assert.equal(reasoningFor('gpt-4o', {}), undefined); // model non-penalaran menolak parameter reasoning
  assert.equal(baseUrl({}), 'https://api.openai.com/v1');
  assert.equal(baseUrl({ OPENAI_BASE_URL: 'https://gw.example.com/v1/' }), 'https://gw.example.com/v1');
  assert.equal(baseUrl({ OPENAI_BASE_URL: 'http://tidak-aman.example.com' }), 'https://api.openai.com/v1'); // hanya https
});

test('generateSoal bekerja penuh lewat adapter OpenAI', async () => {
  const c = createOpenAIClient({ apiKey: 'k', env: {}, fetchImpl: async () => reply({ status: 'completed', output: [panggil('buat_soal', soal)] }) });
  const r = await generateSoal({ teks: TEKS, tingkat: 'MA', level: 'L3' }, { client: c });
  assert.equal(r.kunci_jawaban, 'C');
});

test('penyedia: Gemini tetap bawaan, OpenAI bila dipilih, getClient meminta OPENAI_API_KEY, dan model preset tersedia', async () => {
  const { getClient, getModel, provider } = await import('../src/soalService.js');
  const saved = { ...process.env };
  try {
    for (const k of ['AI_PROVIDER', 'AI_MODEL', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'ANTHROPIC_API_KEY']) delete process.env[k];
    assert.equal(provider(), 'gemini'); assert.equal(getModel(), DEFAULT_MODELS.gemini);
    process.env.AI_PROVIDER = 'openai'; assert.equal(getModel(), DEFAULT_MODELS.openai);
    await assert.rejects(getClient(), { code: 'SERVER_NOT_CONFIGURED', message: /OPENAI_API_KEY/ });
    process.env.OPENAI_API_KEY = 'sk-uji-' + Math.random();
    const klien = await getClient(); assert.equal(typeof klien.messages.create, 'function');
    process.env.AI_MODEL = 'gpt-6.2-astra'; assert.equal(getModel(), 'gpt-6.2-astra');
  } finally { for (const k of ['AI_PROVIDER', 'AI_MODEL', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'ANTHROPIC_API_KEY']) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } }
  assert.equal(defaultProvider({ AI_PROVIDER: ' Gemini ' }), 'gemini');
  assert.equal(defaultProvider({ OPENAI_API_KEY: 'x' }), 'gemini'); assert.equal(defaultProvider({}), 'gemini');
  assert.ok(MODEL_PRESETS.openai.some((m) => m.id === DEFAULT_MODELS.openai));
});
