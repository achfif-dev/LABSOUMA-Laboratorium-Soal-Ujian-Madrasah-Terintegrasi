// Adapter OpenAI (Responses API, POST /v1/responses) yang meniru bentuk client.messages.create() milik Anthropic,
// sehingga seluruh layanan soal bisa dipakai dengan OpenAI tanpa perubahan, sama seperti adapter Gemini (src/gemini.js).
// Tanpa dependensi: hanya fetch. Kunci API dikirim di header Authorization, tidak pernah di URL.
//
// Responses API dipilih (bukan Chat Completions) karena model GPT terbaru mewajibkannya untuk pemanggilan alat,
// dan karena pencarian web bawaan (tool "web_search") hanya ada di sana.

const DEFAULT_BASE = 'https://api.openai.com/v1';

/** Alamat dasar API. OPENAI_BASE_URL (opsional) untuk gerbang/proxy yang kompatibel; harus https. */
export function baseUrl(env = process.env) {
  const v = String(env.OPENAI_BASE_URL || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[^\s]+$/i.test(v) ? v : DEFAULT_BASE;
}

/** Isi pesan -> bagian input Responses. String tetap string; array blok (format Anthropic) mendukung teks dan gambar base64. */
export function toContent(content, role = 'user') {
  if (!Array.isArray(content)) return String(content ?? '');
  const parts = [];
  for (const b of content) {
    if (b && b.type === 'image' && b.source && b.source.type === 'base64') {
      if (role === 'user') parts.push({ type: 'input_image', image_url: `data:${String(b.source.media_type)};base64,${String(b.source.data)}` });
    } else if (b && typeof b.text === 'string') {
      parts.push({ type: role === 'assistant' ? 'output_text' : 'input_text', text: b.text });
    }
  }
  return parts;
}

/** tool_choice gaya Anthropic -> OpenAI. any = wajib memanggil salah satu alat; tool = alat tertentu. */
export function toToolChoice(tc) {
  if (!tc || typeof tc !== 'object') return 'required';
  if (tc.type === 'tool' && tc.name) return { type: 'function', name: String(tc.name) };
  if (tc.type === 'auto') return 'auto';
  if (tc.type === 'none') return 'none';
  return 'required';
}

// Upaya bernalar (reasoning effort). Model GPT-5 ke atas dan seri o menerima parameter `reasoning`; model lain menolaknya (400).
// 'low' didukung semua model penalaran GPT terbaru (sebagian menolak 'none'/'minimal') dan menjaga satu panggilan di bawah batas waktu fungsi Vercel.
// Ubah lewat OPENAI_REASONING_EFFORT (low | medium | high | off); isi lain diabaikan. 'off' = jangan kirim parameter.
export function reasoningFor(model, env = process.env) {
  if (!/^(gpt-[5-9]|o[1-9])/i.test(String(model || ''))) return undefined;
  const v = String(env.OPENAI_REASONING_EFFORT || 'low').trim().toLowerCase();
  if (v === 'off') return undefined;
  return { effort: ['low', 'medium', 'high'].includes(v) ? v : 'low' };
}

const retrySeconds = (headers) => {
  const h = Number(headers?.get?.('retry-after'));
  return Number.isFinite(h) && h > 0 ? Math.ceil(h) : undefined;
};

function httpError(status, json, headers) {
  const message = String(json?.error?.message || `OpenAI membalas dengan kode ${status}`);
  const err = new Error(message);
  err.status = status;
  err.code = String(json?.error?.code || json?.error?.type || ''); // mis. insufficient_quota, model_not_found, invalid_api_key
  const ra = retrySeconds(headers);
  err.headers = ra ? { 'retry-after': String(ra) } : {};
  return err;
}

// OpenAI kadang membalas 500/502/503/504 sesaat. Coba ulang sebentar, tetapi hanya bila masih ada waktu:
// fungsi Vercel dibatasi 60 detik, jadi percobaan ulang berhenti setelah RETRY_WINDOW_MS.
const RETRY_STATUS = new Set([500, 502, 503, 504]);
const RETRY_WINDOW_MS = 20_000;

/** Sumber web dari anotasi url_citation, tanpa duplikat. Parameter pelacak utm_source=openai dibuang agar tautan bersih. */
export function sumberDariOutput(output) {
  const seen = new Set(); const out = [];
  for (const it of output || []) {
    if (it?.type !== 'message') continue;
    for (const c of it.content || []) {
      for (const a of c?.annotations || []) {
        if (a?.type !== 'url_citation' || !a.url) continue;
        let url = String(a.url);
        try { const u = new URL(url); u.searchParams.delete('utm_source'); url = u.toString(); } catch { /* biarkan apa adanya */ }
        if (seen.has(url)) continue;
        seen.add(url); out.push({ url, title: a.title ? String(a.title) : undefined });
      }
    }
  }
  return out;
}

export function createOpenAIClient({ apiKey, fetchImpl = fetch, timeoutMs = 45_000, budgetMs = 45_000, retries = 2, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), env = process.env }) {
  return {
    messages: {
      async create({ model, max_tokens, system, tools = [], tool_choice, messages, cariWeb = false }) {
        const reasoning = reasoningFor(model, env);
        const body = {
          model,
          instructions: String(system || ''),
          input: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: toContent(m.content, m.role === 'assistant' ? 'assistant' : 'user') })),
          // cariWeb: balasan teks bebas dengan pencarian web bawaan OpenAI; tidak digabung dengan alat fungsi.
          tools: cariWeb
            ? [{ type: 'web_search' }]
            : tools.map((t) => ({ type: 'function', name: t.name, description: t.description || '', parameters: t.input_schema, strict: false })),
          ...(cariWeb ? { tool_choice: 'auto', include: ['web_search_call.action.sources'] } : { tool_choice: toToolChoice(tool_choice) }),
          // Token penalaran ikut dihitung dalam batas keluaran, jadi beri ruang lebih besar (sama seperti adapter Gemini).
          max_output_tokens: Math.min(16384, Math.max(Number(max_tokens) || 0, 8192)),
          store: false, // data soal dan teks kitab tidak disimpan di sisi OpenAI
          ...(reasoning ? { reasoning } : {}),
        };
        const started = Date.now();
        for (let attempt = 0; ; attempt++) {
          const ctl = new AbortController();
          // Seluruh percobaan (termasuk ulang) harus selesai dalam budgetMs agar fungsi Vercel (60 dtk) tidak mati lebih dulu.
          const timer = setTimeout(() => ctl.abort(), Math.max(1000, Math.min(timeoutMs, budgetMs - (Date.now() - started))));
          const galatWaktu = () => Object.assign(new Error('timeout'), { name: 'APIConnectionTimeoutError' });
          let res;
          let json = null;
          try {
            res = await fetchImpl(`${baseUrl(env)}/responses`, {
              method: 'POST', signal: ctl.signal,
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
              body: JSON.stringify(body),
            });
            // Pewaktu baru dimatikan SETELAH badan respons selesai dibaca; balapkan juga dengan sinyal abort
            // supaya header 200 dengan badan yang menggantung tetap terputus oleh timeout.
            const abortLebihDulu = new Promise((_, rej) => {
              if (ctl.signal.aborted) rej(galatWaktu());
              else ctl.signal.addEventListener('abort', () => rej(galatWaktu()), { once: true });
            });
            try { json = await Promise.race([res.json(), abortLebihDulu]); } catch (e) {
              if (e?.name === 'APIConnectionTimeoutError' || ctl.signal.aborted) throw galatWaktu();
              /* bukan JSON */
            }
          } catch (e) {
            if (e?.name === 'APIConnectionTimeoutError') throw e;
            throw Object.assign(new Error(e?.name === 'AbortError' ? 'timeout' : 'network'), { name: e?.name === 'AbortError' ? 'APIConnectionTimeoutError' : 'APIConnectionError' });
          } finally { clearTimeout(timer); }
          if (!res.ok) {
            if (RETRY_STATUS.has(res.status) && attempt < retries && Date.now() - started < RETRY_WINDOW_MS && budgetMs - (Date.now() - started) > 8000) { await sleep(800 * (attempt + 1)); continue; }
            throw httpError(res.status, json, res.headers);
          }

          const output = Array.isArray(json?.output) ? json.output : [];
          const pesan = output.filter((o) => o?.type === 'message').flatMap((o) => o.content || []);
          // Penolakan: model menolak (blok refusal) atau keluaran dihentikan filter konten.
          if (json?.incomplete_details?.reason === 'content_filter' || (!output.some((o) => o?.type === 'function_call') && pesan.some((c) => c?.type === 'refusal'))) {
            return { stop_reason: 'refusal', content: [] };
          }
          const calls = output.filter((o) => o?.type === 'function_call').map((o) => {
            let input = {};
            try { input = o.arguments ? JSON.parse(o.arguments) : {}; } catch { input = {}; }
            return { type: 'tool_use', name: o.name, input: input && typeof input === 'object' ? input : {} };
          });
          const terpotong = json?.status === 'incomplete' && json?.incomplete_details?.reason === 'max_output_tokens';
          const stop_reason = terpotong ? 'max_tokens' : calls.length ? 'tool_use' : 'end_turn';
          const content = calls.length ? calls : pesan.filter((c) => c?.type === 'output_text' && typeof c.text === 'string').map((c) => ({ type: 'text', text: c.text }));
          const u = json?.usage;
          const usage = u ? { input_tokens: u.input_tokens, output_tokens: u.output_tokens, ...(u.output_tokens_details?.reasoning_tokens != null ? { reasoning_tokens: u.output_tokens_details.reasoning_tokens } : {}) } : undefined;
          if (!cariWeb) return usage ? { stop_reason, content, usage } : { stop_reason, content };
          // Sumber dari penyedia (bukan klaim model): { url, title }. Kueri dari item web_search_call.
          const kueri = [];
          for (const o of output) {
            if (o?.type !== 'web_search_call') continue;
            const a = o.action || {};
            for (const q of [a.query, ...(Array.isArray(a.queries) ? a.queries : [])]) if (typeof q === 'string' && q && !kueri.includes(q)) kueri.push(q);
          }
          return { stop_reason, content, sumber: sumberDariOutput(output), kueri };
        }
      },
    },
  };
}
