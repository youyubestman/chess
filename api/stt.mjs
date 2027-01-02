import { metric } from '@vercel/functions';
import { checkBurstLimit, enforceSameOrigin, isSafeHttpsBaseUrl } from './_security.mjs';

export const maxDuration = 25;

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_STT_MODEL = 'gpt-4o-mini-transcribe';
const FALLBACK_STT_MODEL = 'whisper-1';
const MAX_AUDIO_BYTES = 4 * 1024 * 1024; // Keep under Vercel's 4.5 MB request body limit
const MIN_AUDIO_BYTES = 400;

const VALID_LANGS = new Set(['zh', 'ja', 'en', 'fr', 'de', 'es']);

const CHESS_STT_PROMPTS = {
  zh: '国际象棋问答：国王、皇后、城堡、车、主教、象、骑士、马、小兵、将军、绝杀、王车易位、吃过路兵、升变、e4、d5。',
  ja: 'チェスの質問：キング、クイーン、ルーク、ビショップ、ナイト、ポーン、チェック、チェックメイト、キャスリング、e4、d5。',
  en: 'Chess coaching question: King, Queen, Rook, Bishop, Knight, Pawn, check, checkmate, castling, en passant, pin, fork, e4, d5.',
  fr: 'Question échecs : Roi, Dame, Tour, Fou, Cavalier, Pion, échec, mat, roque, prise en passant, clouage, fourchette, e4, d5.',
  de: 'Schachfrage: König, Dame, Turm, Läufer, Springer, Bauer, Schach, Matt, Rochade, Fesselung, Gabel, e4, d5.',
  es: 'Pregunta de ajedrez: Rey, Dama, Torre, Alfil, Caballo, Peón, jaque, jaque mate, enroque, clavada, doble, e4, d5.',
};

const MIME_EXT_MAP = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/flac': 'flac',
};

function getServerConfig() {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  const baseUrl = (process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const model = (process.env.OPENAI_STT_MODEL || DEFAULT_STT_MODEL).trim() || DEFAULT_STT_MODEL;
  return { apiKey, baseUrl, model, enabled: Boolean(apiKey) };
}

function resolveRequestConfig(request) {
  const serverCfg = getServerConfig();
  const clientKey = (request.headers.get('x-openai-api-key') || '').trim().slice(0, 256);
  const clientBaseRaw = (request.headers.get('x-openai-base-url') || '').trim().slice(0, 240);

  if (clientKey) {
    let baseUrl = DEFAULT_BASE_URL;
    if (clientBaseRaw) {
      const safe = isSafeHttpsBaseUrl(clientBaseRaw);
      if (!safe) {
        return { error: 'Invalid API Base URL (must be a public HTTPS URL)', code: 'INVALID_BASE_URL' };
      }
      baseUrl = safe;
    }
    return {
      apiKey: clientKey,
      baseUrl,
      model: DEFAULT_STT_MODEL,
      enabled: true,
      source: 'byok',
    };
  }

  return Object.assign({ source: 'server' }, serverCfg);
}

function normalizeAudioMime(rawHeader) {
  const base = String(rawHeader || 'audio/webm')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (MIME_EXT_MAP[base]) {
    return { mime: base, ext: MIME_EXT_MAP[base] };
  }
  if (base === 'video/webm') {
    return { mime: 'audio/webm', ext: 'webm' };
  }
  return { mime: 'audio/webm', ext: 'webm' };
}

async function callOpenAITranscription(cfg, audioBytes, mime, ext, lang, model) {
  const form = new FormData();
  form.append('file', new Blob([audioBytes], { type: mime }), `question.${ext}`);
  form.append('model', model);
  form.append('language', lang);
  form.append('prompt', CHESS_STT_PROMPTS[lang] || CHESS_STT_PROMPTS.en);

  const resp = await fetch(`${cfg.baseUrl}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: form,
    signal: AbortSignal.timeout(15000),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const err = new Error(`OpenAI STT HTTP ${resp.status}: ${errText.slice(0, 180)}`);
    err.upstreamStatus = resp.status;
    err.code = resp.status === 401 || resp.status === 403 ? 'AUTH_ERROR' : 'UPSTREAM_ERROR';
    err.httpStatus = resp.status === 401 || resp.status === 403 ? 401 : 502;
    throw err;
  }

  const data = await resp.json().catch(() => ({}));
  const text = String(data?.text || '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);

  let usage = null;
  if (data?.usage && typeof data.usage === 'object') {
    const inTok = Math.max(0, Math.round(Number(data.usage.input_tokens ?? data.usage.prompt_tokens) || 0));
    const outTok = Math.max(0, Math.round(Number(data.usage.output_tokens ?? data.usage.completion_tokens) || 0));
    const totTok = Math.max(inTok + outTok, Math.round(Number(data.usage.total_tokens) || 0));
    const seconds = Number.isFinite(Number(data.usage.seconds)) ? Math.max(0, Number(data.usage.seconds)) : 0;
    if (totTok > 0 || seconds > 0) {
      usage = {
        inputTokens: inTok,
        outputTokens: outTok,
        cachedTokens: 0,
        totalTokens: totTok,
        durationSec: seconds,
        estimated: false,
      };
    }
  }

  return { text, model, usage };
}

export async function GET() {
  const cfg = getServerConfig();
  return Response.json(
    {
      enabled: cfg.enabled,
      byokSupported: true,
      model: cfg.enabled ? cfg.model : null,
      fallbackModel: FALLBACK_STT_MODEL,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request) {
  const originErr = enforceSameOrigin(request);
  if (originErr) return originErr;
  const rateErr = checkBurstLimit(request, 'stt', 24, 60000);
  if (rateErr) return rateErr;

  const startedAt = performance.now();
  const cfg = resolveRequestConfig(request);

  if (cfg.error) {
    return Response.json(
      { error: cfg.error, code: cfg.code || 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!cfg.enabled) {
    return Response.json(
      { error: 'OpenAI API key is not configured.', code: 'NOT_CONFIGURED' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rawLang = (request.headers.get('x-coach-lang') || 'en').trim().toLowerCase().slice(0, 5);
  const lang = VALID_LANGS.has(rawLang) ? rawLang : 'en';
  const { mime, ext } = normalizeAudioMime(request.headers.get('content-type'));

  const contentLengthHeader = Number(request.headers.get('content-length') || 0);
  if (contentLengthHeader > MAX_AUDIO_BYTES) {
    return Response.json(
      { error: 'Audio clip too large (max 4 MB).', code: 'PAYLOAD_TOO_LARGE' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let audioBytes;
  try {
    audioBytes = await request.arrayBuffer();
  } catch (err) {
    console.error('[api/stt] Failed to read audio body:', err?.message || String(err));
    return Response.json(
      { error: 'Invalid audio body.', code: 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  if (!audioBytes || audioBytes.byteLength < MIN_AUDIO_BYTES) {
    return Response.json(
      { error: 'Audio recording is too short.', code: 'EMPTY_AUDIO' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }
  if (audioBytes.byteLength > MAX_AUDIO_BYTES) {
    return Response.json(
      { error: 'Audio clip too large (max 4 MB).', code: 'PAYLOAD_TOO_LARGE' },
      { status: 413, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let outcome = 'success';
  let usedModel = cfg.model;

  try {
    let result;
    try {
      result = await callOpenAITranscription(cfg, audioBytes, mime, ext, lang, cfg.model);
    } catch (firstErr) {
      // Compatible fallback: some OpenAI-compatible gateways only support whisper-1
      const canFallback =
        cfg.model !== FALLBACK_STT_MODEL &&
        (firstErr?.upstreamStatus === 400 || firstErr?.upstreamStatus === 404);
      if (!canFallback) throw firstErr;
      usedModel = FALLBACK_STT_MODEL;
      result = await callOpenAITranscription(cfg, audioBytes, mime, ext, lang, FALLBACK_STT_MODEL);
    }

    metric('stt.requests', 1, { outcome: 'success', lang, source: cfg.source, model: usedModel });
    return Response.json(
      {
        ok: true,
        text: result.text,
        model: result.model,
        usage: result.usage || null,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    outcome = err?.code === 'AUTH_ERROR' ? 'auth_error' : 'error';
    console.error('[api/stt] Transcription failed:', err?.message || String(err));
    metric('stt.requests', 1, { outcome, lang, source: cfg.source, model: usedModel });
    return Response.json(
      {
        error: 'Speech transcription failed.',
        code: err?.code || 'UPSTREAM_ERROR',
      },
      {
        status: err?.httpStatus || 502,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } finally {
    metric('stt.duration_ms', Math.round(performance.now() - startedAt), {
      outcome,
      source: cfg.source,
    });
  }
}
