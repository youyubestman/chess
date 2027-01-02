import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// Stub external Vercel / msedge-tts packages so API unit tests run zero-install offline
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@vercel/functions') {
      return { shortCircuit: true, url: 'data:text/javascript,export function metric(){}' };
    }
    if (specifier === 'msedge-tts') {
      return {
        shortCircuit: true,
        url: 'data:text/javascript,export const OUTPUT_FORMAT={AUDIO_24KHZ_48KBITRATE_MONO_MP3:"mp3"};export class MsEdgeTTS{close(){}}',
      };
    }
    return nextResolve(specifier, context);
  },
});

const sec = await import('../api/_security.mjs');
const coach = await import('../api/coach.mjs');
const stt = await import('../api/stt.mjs');
const tts = await import('../api/tts.mjs');
const pgnApi = await import('../api/pgn.mjs');

// 1. Security helper: SSRF URL checks
assert.equal(sec.isSafeHttpsBaseUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1');
assert.equal(sec.isSafeHttpsBaseUrl('http://api.openai.com/v1'), null);
assert.equal(sec.isSafeHttpsBaseUrl('https://127.0.0.1/v1'), null);
assert.equal(sec.isSafeHttpsBaseUrl('https://169.254.169.254/latest'), null);
assert.equal(sec.isSafeHttpsBaseUrl('https://localhost/v1'), null);

// 2. Cross-origin protection (Origin mismatch + Sec-Fetch-Site: cross-site -> 403)
for (const [name, handler] of [
  ['coach', coach.POST],
  ['stt', stt.POST],
  ['tts', tts.GET],
  ['pgn', pgnApi.GET],
]) {
  const crossOriginReq = new Request('https://chess.iduqian.com/api/' + name, {
    method: name === 'tts' || name === 'pgn' ? 'GET' : 'POST',
    headers: {
      host: 'chess.iduqian.com',
      origin: 'https://evil.example.com',
    },
  });
  const res = await handler(crossOriginReq);
  assert.equal(res.status, 403, `${name} must reject cross-origin requests`);
  const body = await res.json();
  assert.equal(body.code, 'FORBIDDEN_ORIGIN');

  const crossSiteReq = new Request('https://chess.iduqian.com/api/' + name, {
    method: name === 'tts' || name === 'pgn' ? 'GET' : 'POST',
    headers: {
      host: 'chess.iduqian.com',
      'sec-fetch-site': 'cross-site',
    },
  });
  const res2 = await handler(crossSiteReq);
  assert.equal(res2.status, 403, `${name} must reject sec-fetch-site: cross-site`);
}

// 3. /api/coach capability probe, missing key, SSRF guard
{
  const g = await coach.GET();
  assert.equal(g.status, 200);
  const gj = await g.json();
  assert.equal(gj.byokSupported, true);

  const noKey = await coach.POST(
    new Request('https://chess.iduqian.com/api/coach', {
      method: 'POST',
      headers: { 'content-type': 'application/json', host: 'chess.iduqian.com', origin: 'https://chess.iduqian.com' },
      body: JSON.stringify({ mode: 'ask', lang: 'zh', question: '下一步走哪？', chatHistory: [{ role: 'user', text: '上一句' }] }),
    })
  );
  assert.equal(noKey.status, 503);

  const badBase = await coach.POST(
    new Request('https://chess.iduqian.com/api/coach', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        host: 'chess.iduqian.com',
        'x-openai-api-key': 'sk-test',
        'x-openai-base-url': 'https://10.0.0.1/v1',
      },
      body: JSON.stringify({ mode: 'test', lang: 'zh' }),
    })
  );
  assert.equal(badBase.status, 400);

  // Verify GPT-6 reasoning payload (max_completion_tokens + reasoning_effort, no temperature/max_tokens)
  // vs legacy model payload (temperature + max_tokens)
  const origFetch = globalThis.fetch;
  const capturedCalls = [];
  let callIndex = 0;
  globalThis.fetch = async (url, opts) => {
    capturedCalls.push({ url: String(url), body: JSON.parse(opts.body) });
    const idx = callIndex++;
    const payload =
      idx === 0
        ? {
            model: 'gpt-6.3-astra-2026-12',
            choices: [{ message: { content: '你好小棋手，准备就绪！' } }],
            usage: {
              prompt_tokens: 420,
              completion_tokens: 68,
              total_tokens: 488,
              prompt_tokens_details: { cached_tokens: 120 },
            },
          }
        : idx === 1
          ? {
              model: 'deepseek-v4-pro',
              choices: [{ message: { reasoning_content: '分析局面...', content: '把象移到 c4 瞄准 f7 弱点！' } }],
              usage: {
                prompt_tokens: 600,
                completion_tokens: 240,
                total_tokens: 840,
                prompt_cache_hit_tokens: 350,
                prompt_cache_miss_tokens: 250,
              },
            }
          : {
              choices: [{ message: { content: '注意保护你的皇后！' } }],
            };
    return new Response(JSON.stringify(payload), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };
  try {
    const r6 = await coach.POST(
      new Request('https://chess.iduqian.com/api/coach', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'chess.iduqian.com',
          'x-ai-provider': 'openai',
          'x-openai-api-key': 'sk-test',
          'x-openai-model': 'gpt-6.3-astra',
        },
        body: JSON.stringify({ mode: 'ask', lang: 'zh', question: '下一步怎么走？' }),
      })
    );
    assert.equal(r6.status, 200);
    const j6 = await r6.json();
    assert.equal(j6.provider, 'openai');
    assert.equal(j6.model, 'gpt-6.3-astra');
    assert.equal(j6.responseModel, 'gpt-6.3-astra-2026-12');
    assert.deepEqual(j6.usage, {
      inputTokens: 420,
      outputTokens: 68,
      cachedTokens: 120,
      reasoningTokens: 0,
      totalTokens: 488,
      estimated: false,
    });
    assert.equal(capturedCalls[0].url, 'https://api.openai.com/v1/chat/completions');
    assert.equal(capturedCalls[0].body.model, 'gpt-6.3-astra');
    assert.equal(capturedCalls[0].body.reasoning_effort, 'low');
    assert.ok(capturedCalls[0].body.max_completion_tokens >= 500);
    assert.equal(capturedCalls[0].body.temperature, undefined);
    assert.equal(capturedCalls[0].body.max_tokens, undefined);

    // DeepSeek native provider routing + reasoning payload + prompt_cache_hit_tokens
    const rDs = await coach.POST(
      new Request('https://chess.iduqian.com/api/coach', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'chess.iduqian.com',
          'x-ai-provider': 'deepseek',
          'x-openai-api-key': 'sk-ds-test',
          'x-openai-model': 'deepseek-v4-pro',
        },
        body: JSON.stringify({ mode: 'ask', lang: 'zh', question: '下一步怎么进攻？' }),
      })
    );
    assert.equal(rDs.status, 200);
    const jDs = await rDs.json();
    assert.equal(jDs.provider, 'deepseek');
    assert.equal(jDs.model, 'deepseek-v4-pro');
    assert.equal(jDs.usage.cachedTokens, 350);
    assert.equal(jDs.usage.totalTokens, 840);
    assert.equal(jDs.usage.estimated, false);
    assert.equal(capturedCalls[1].url, 'https://api.deepseek.com/chat/completions');
    assert.equal(capturedCalls[1].body.reasoning_effort, undefined);
    assert.equal(capturedCalls[1].body.temperature, undefined);
    assert.ok(capturedCalls[1].body.max_tokens >= 800);

    // DeepSeek standard chat model with omitted usage -> estimated fallback
    const rLegacy = await coach.POST(
      new Request('https://chess.iduqian.com/api/coach', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          host: 'chess.iduqian.com',
          'x-ai-provider': 'deepseek',
          'x-openai-api-key': 'sk-ds-test',
          'x-openai-model': 'deepseek-chat',
        },
        body: JSON.stringify({ mode: 'ask', lang: 'zh', question: '哪里有危险？' }),
      })
    );
    assert.equal(rLegacy.status, 200);
    const jLegacy = await rLegacy.json();
    assert.equal(jLegacy.provider, 'deepseek');
    assert.equal(jLegacy.usage.estimated, true);
    assert.ok(jLegacy.usage.inputTokens > 0 && jLegacy.usage.outputTokens > 0);
    assert.equal(jLegacy.usage.totalTokens, jLegacy.usage.inputTokens + jLegacy.usage.outputTokens);
    assert.equal(capturedCalls[2].url, 'https://api.deepseek.com/chat/completions');
    assert.equal(capturedCalls[2].body.model, 'deepseek-chat');
    assert.ok(capturedCalls[2].body.max_tokens > 0);
    assert.ok(typeof capturedCalls[2].body.temperature === 'number');
    assert.equal(capturedCalls[2].body.max_completion_tokens, undefined);
  } finally {
    globalThis.fetch = origFetch;
  }
}

// 4. /api/stt capability probe, missing key, short audio, oversized audio
{
  const g = await stt.GET();
  assert.equal(g.status, 200);
  const gj = await g.json();
  assert.equal(gj.byokSupported, true);
  assert.equal(gj.fallbackModel, 'whisper-1');

  const shortAudio = await stt.POST(
    new Request('https://chess.iduqian.com/api/stt', {
      method: 'POST',
      headers: { 'content-type': 'audio/webm', 'x-openai-api-key': 'sk-test', host: 'chess.iduqian.com' },
      body: new Uint8Array(100),
    })
  );
  assert.equal(shortAudio.status, 400);

  const bigAudio = await stt.POST(
    new Request('https://chess.iduqian.com/api/stt', {
      method: 'POST',
      headers: {
        'content-type': 'audio/webm',
        'x-openai-api-key': 'sk-test',
        'content-length': String(5 * 1024 * 1024),
        host: 'chess.iduqian.com',
      },
      body: new Uint8Array(1000),
    })
  );
  assert.equal(bigAudio.status, 413);
}

// 5. /api/pgn strict Lichess allowlist & SSRF rejection
{
  const nonLichess = await pgnApi.GET(
    new Request('https://chess.iduqian.com/api/pgn?url=https://127.0.0.1/study/12345678', {
      headers: { host: 'chess.iduqian.com' },
    })
  );
  assert.equal(nonLichess.status, 400);
  const nonLichessBody = await nonLichess.json();
  assert.equal(nonLichessBody.code, 'UNSUPPORTED_SOURCE');

  const origFetch = globalThis.fetch;
  let fetchedUrl = '';
  globalThis.fetch = async (url) => {
    fetchedUrl = String(url);
    return new Response('[Event "Kids Lesson"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0', { status: 200 });
  };
  try {
    const okStudy = await pgnApi.GET(
      new Request('https://chess.iduqian.com/api/pgn?url=https://lichess.org/study/AbCd1234', {
        headers: { host: 'chess.iduqian.com' },
      })
    );
    assert.equal(okStudy.status, 200);
    assert.equal(fetchedUrl, 'https://lichess.org/api/study/AbCd1234.pgn?comments=false&variations=false');
    const j = await okStudy.json();
    assert.equal(j.kind, 'study');
    assert.ok(j.pgn.includes('Qxf7#'));
  } finally {
    globalThis.fetch = origFetch;
  }
}

// 6. Burst rate limiter verification
{
  sec.resetBurstLimitsForTest();
  const makeReq = () =>
    new Request('https://chess.iduqian.com/api/coach', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.9' },
    });
  assert.equal(sec.checkBurstLimit(makeReq(), 'test', 2, 60000), null);
  assert.equal(sec.checkBurstLimit(makeReq(), 'test', 2, 60000), null);
  const limited = sec.checkBurstLimit(makeReq(), 'test', 2, 60000);
  assert.ok(limited && limited.status === 429);
  sec.resetBurstLimitsForTest();
}

console.log('PASS tests/api.test.mjs (SSRF, same-origin, burst limit, /api/coach, /api/stt, /api/tts)');
