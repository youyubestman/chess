import { metric } from '@vercel/functions';
import { checkBurstLimit, enforceSameOrigin, isSafeHttpsBaseUrl } from './_security.mjs';

export const maxDuration = 25;

const PROVIDER_DEFAULTS = {
  openai: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-6-luna',
  },
  deepseek: {
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
  },
};

function normalizeProvider(raw, modelHint, baseUrlHint) {
  const p = String(raw || '').trim().toLowerCase();
  if (p === 'deepseek' || p === 'openai') return p;
  if (/deepseek/i.test(String(modelHint || '')) || /deepseek\.com/i.test(String(baseUrlHint || ''))) {
    return 'deepseek';
  }
  return 'openai';
}

function isOpenAIReasoningModel(model) {
  const m = String(model || '').trim().toLowerCase();
  return /^(gpt-6|gpt-5|o1|o3|o4)/.test(m);
}

function isDeepSeekReasoningModel(model) {
  const m = String(model || '').trim().toLowerCase();
  return /(deepseek-reasoner|deepseek-v4-pro|deepseek-r1)/.test(m);
}

const LANG_NAME = {
  zh: 'Simplified Chinese (简体中文)',
  ja: 'Japanese (日本語)',
  en: 'English',
  fr: 'French (Français)',
  de: 'German (Deutsch)',
  es: 'Spanish (Español)',
};

const VALID_MODES = new Set(['move', 'hint', 'ask', 'test']);
const VALID_LANGS = new Set(Object.keys(LANG_NAME));

function getServerConfig() {
  const prefProvider = String(process.env.AI_PROVIDER || '').trim().toLowerCase();
  const openaiKey = (process.env.OPENAI_API_KEY || '').trim();
  const deepseekKey = (process.env.DEEPSEEK_API_KEY || '').trim();

  const useDeepSeek = Boolean(deepseekKey) && (prefProvider === 'deepseek' || !openaiKey);
  if (useDeepSeek) {
    const baseUrl = (process.env.DEEPSEEK_BASE_URL || PROVIDER_DEFAULTS.deepseek.baseUrl)
      .trim()
      .replace(/\/+$/, '');
    const model =
      (process.env.DEEPSEEK_MODEL || PROVIDER_DEFAULTS.deepseek.model).trim() ||
      PROVIDER_DEFAULTS.deepseek.model;
    return { provider: 'deepseek', apiKey: deepseekKey, baseUrl, model, enabled: true };
  }

  const baseUrl = (process.env.OPENAI_BASE_URL || PROVIDER_DEFAULTS.openai.baseUrl)
    .trim()
    .replace(/\/+$/, '');
  const model =
    (process.env.OPENAI_MODEL || PROVIDER_DEFAULTS.openai.model).trim() ||
    PROVIDER_DEFAULTS.openai.model;
  return { provider: 'openai', apiKey: openaiKey, baseUrl, model, enabled: Boolean(openaiKey) };
}

function resolveRequestConfig(request) {
  const serverCfg = getServerConfig();
  const clientProviderRaw = (request.headers.get('x-ai-provider') || '').trim().toLowerCase();
  const clientKey = (request.headers.get('x-openai-api-key') || '').trim().slice(0, 256);
  const clientModelRaw = (request.headers.get('x-openai-model') || '').trim().slice(0, 80);
  const clientBaseRaw = (request.headers.get('x-openai-base-url') || '').trim().slice(0, 240);

  if (clientKey) {
    const provider = normalizeProvider(clientProviderRaw, clientModelRaw, clientBaseRaw);
    const defaults = PROVIDER_DEFAULTS[provider] || PROVIDER_DEFAULTS.openai;
    let baseUrl = defaults.baseUrl;
    if (clientBaseRaw) {
      const safe = isSafeHttpsBaseUrl(clientBaseRaw);
      if (!safe) {
        return { error: 'Invalid API Base URL (must be a public HTTPS URL)', code: 'INVALID_BASE_URL' };
      }
      baseUrl = safe;
    }
    const model = /^[a-zA-Z0-9._:/-]{1,80}$/.test(clientModelRaw) ? clientModelRaw : defaults.model;
    return {
      provider,
      apiKey: clientKey,
      baseUrl,
      model,
      enabled: true,
      source: 'byok',
    };
  }

  return Object.assign({ source: 'server' }, serverCfg);
}

function clampString(val, maxLen) {
  return String(val || '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeContext(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};

  if (typeof raw.fen === 'string') out.fen = clampString(raw.fen, 120);
  if (raw.turn === 'w' || raw.turn === 'b') out.turn = raw.turn === 'w' ? 'White' : 'Black';
  if (typeof raw.moveNumber === 'number') out.moveNumber = Math.max(1, Math.min(500, Math.floor(raw.moveNumber)));
  if (typeof raw.inCheck === 'boolean') out.inCheck = raw.inCheck;
  if (typeof raw.gameMode === 'string') out.gameMode = clampString(raw.gameMode, 24);
  if (raw.mySide === 'w' || raw.mySide === 'b') out.mySide = raw.mySide === 'w' ? 'White' : 'Black';
  if (typeof raw.perspective === 'string') out.perspective = clampString(raw.perspective, 16);
  if (typeof raw.gameStatus === 'string') out.gameStatus = clampString(raw.gameStatus, 60);
  if (typeof raw.materialSummary === 'string') out.materialSummary = clampString(raw.materialSummary, 100);
  if (typeof raw.pieces === 'string') out.pieces = clampString(raw.pieces, 320);

  if (Array.isArray(raw.recentMoves)) {
    out.recentMoves = raw.recentMoves.slice(-12).map((m) => clampString(m, 32));
  }
  if (Array.isArray(raw.topMoves)) {
    out.topMoves = raw.topMoves.slice(0, 3).map((m) => clampString(m, 80));
  }
  if (Array.isArray(raw.hangingPieces)) {
    out.hangingPieces = raw.hangingPieces.slice(0, 6).map((h) => clampString(h, 90));
  }
  if (Array.isArray(raw.pinnedPieces)) {
    out.pinnedPieces = raw.pinnedPieces.slice(0, 4).map((p) => clampString(p, 100));
  }
  if (raw.lastMove && typeof raw.lastMove === 'object') {
    out.lastMove = {
      notation: clampString(raw.lastMove.notation, 48),
      side: raw.lastMove.side === 'w' ? 'White' : raw.lastMove.side === 'b' ? 'Black' : '',
      tier: clampString(raw.lastMove.tier, 20),
      flavor: clampString(raw.lastMove.flavor, 24),
      centipawnLoss: Number.isFinite(Number(raw.lastMove.centipawnLoss))
        ? Math.round(Number(raw.lastMove.centipawnLoss))
        : 0,
      betterAlternative: clampString(raw.lastMove.betterAlternative, 80),
      evalNote: clampString(raw.lastMove.evalNote, 80),
    };
  }
  if (raw.hintMove && typeof raw.hintMove === 'object') {
    out.hintMove = {
      notation: clampString(raw.hintMove.notation, 48),
      reason: clampString(raw.hintMove.reason, 120),
    };
  }
  return out;
}

function buildPrompts(mode, lang, ctx, question) {
  const targetLang = LANG_NAME[lang] || LANG_NAME.en;
  const isZhOrJa = lang === 'zh' || lang === 'ja';

  if (mode === 'test') {
    return {
      system: `You are a friendly Chess Coach inside Family Chess. Reply in ${targetLang} with one short cheerful greeting (under 18 words) confirming you are ready to coach chess.`,
      user: 'Connection check: say hello!',
    };
  }

  const system = [
    `You are a sharp, warm, kid-friendly FIDE Chess Coach living inside Family Chess.`,
    `Your reader is a child learning chess — keep EVERY reply super short, vivid, and easy to read in 2 seconds!`,
    `Always reply ONLY in ${targetLang}.`,
    `STRICT RULES (NEVER VIOLATE):`,
    `1. Trust ONLY the verified chess engine facts provided in the JSON payload (pieces, squares, legal topMoves, hangingPieces, pinnedPieces, lastMove, betterAlternative, hintMove).`,
    `2. NEVER invent squares, pieces, captures, or illegal moves that contradict the verified facts.`,
    `3. Speak directly to the local player ("you") using MY-perspective when mySide is given. Never celebrate the opponent's capture/checkmate as if the user played it.`,
    `4. Be concrete and simple: name the key piece/square and ONE main reason (e.g. hanging piece, pin, fork, checkmate threat, king safety, center control).`,
    `5. Output plain spoken text only — NO markdown, NO bullet lists, NO long paragraphs, at most 1 emoji.`,
  ].join('\n');

  let task = '';
  if (mode === 'move') {
    const lenRule = isZhOrJa
      ? 'STRICT LENGTH: Exactly 1 short sentence, 15 to 32 characters MAX. Never exceed 38 characters!'
      : 'STRICT LENGTH: Exactly 1 short sentence, 8 to 18 words MAX.';
    task = [
      `TASK: Give ONE punchy sentence on lastMove with real chess insight.`,
      `- If perspective is "self" and tier is blunder/inaccuracy: state the main danger and name betterAlternative briefly.`,
      `- If perspective is "self" and tier is brilliant/excellent/good: praise the ONE main reason this move works.`,
      `- If perspective is "opponent": warn briefly about the opponent's threat, or if oppBlunder, point to topMoves[0].`,
      lenRule,
    ].join('\n');
  } else if (mode === 'hint') {
    const lenRule = isZhOrJa
      ? 'STRICT LENGTH: Exactly 1 short sentence, 15 to 34 characters MAX. Never exceed 40 characters!'
      : 'STRICT LENGTH: Exactly 1 short sentence, 10 to 20 words MAX.';
    task = [
      `TASK: In ONE short sentence, explain why hintMove is the best move here.`,
      lenRule,
    ].join('\n');
  } else {
    const lenRule = isZhOrJa
      ? 'STRICT LENGTH: 1 to 2 ultra-short sentences, 20 to 46 characters MAX. Never exceed 56 characters!'
      : 'STRICT LENGTH: 1 to 2 ultra-short sentences, 12 to 28 words MAX.';
    task = [
      `TASK: Answer the child's question directly and simply using the verified engine facts (pinnedPieces, hangingPieces, topMoves, materialSummary).`,
      `Question: "${question}"`,
      lenRule,
    ].join('\n');
  }

  const user = `${task}\n\nVerified Engine Position Facts:\n${JSON.stringify(ctx)}`;
  return { system, user };
}

function cleanReplyText(raw, mode, lang) {
  let text = String(raw || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^[-*•\d.)\s]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

  const isCjk = lang === 'zh' || lang === 'ja';
  const softMax =
    mode === 'test'
      ? 60
      : isCjk
        ? mode === 'ask'
          ? 62
          : 44
        : mode === 'ask'
          ? 165
          : 120;

  if (text.length > softMax) {
    const slice = text.slice(0, softMax + 1);
    const punct = Math.max(
      slice.lastIndexOf('。'),
      slice.lastIndexOf('！'),
      slice.lastIndexOf('？'),
      slice.lastIndexOf('!'),
      slice.lastIndexOf('?'),
      slice.lastIndexOf('. ')
    );
    if (punct >= Math.floor(softMax * 0.45)) {
      text = slice.slice(0, punct + 1).trim();
    } else {
      text = slice.slice(0, softMax).trim() + '…';
    }
  }
  return text;
}

function sanitizeChatHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const recent = raw.slice(-6);
  for (let i = 0; i < recent.length; i++) {
    const item = recent[i];
    if (!item || typeof item !== 'object') continue;
    const role = item.role === 'assistant' ? 'assistant' : item.role === 'user' ? 'user' : null;
    const content = clampString(item.text || item.content, 200);
    if (role && content) {
      out.push({ role, content });
    }
  }
  return out;
}

export async function GET() {
  const cfg = getServerConfig();
  return Response.json(
    {
      enabled: cfg.enabled,
      byokSupported: true,
      providers: ['openai', 'deepseek'],
      model: cfg.enabled ? cfg.model : null,
      provider: cfg.enabled ? cfg.provider : null,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function POST(request) {
  const originErr = enforceSameOrigin(request);
  if (originErr) return originErr;
  const rateErr = checkBurstLimit(request, 'coach', 36, 60000);
  if (rateErr) return rateErr;

  const startedAt = performance.now();
  const cfg = resolveRequestConfig(request);

  if (cfg.error) {
    return Response.json(
      { error: cfg.error, code: cfg.code || 'BAD_REQUEST' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch (err) {
    console.error('[api/coach] Invalid JSON payload:', err?.message || String(err));
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const mode = VALID_MODES.has(body?.mode) ? body.mode : 'move';
  const lang = VALID_LANGS.has(body?.lang) ? body.lang : 'en';
  const question = clampString(body?.question, 260);

  if (mode === 'ask' && !question) {
    return Response.json({ error: 'Missing question' }, { status: 400 });
  }

  if (!cfg.enabled) {
    return Response.json(
      {
        error: 'OpenAI API key is not configured.',
        code: 'NOT_CONFIGURED',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const ctx = mode === 'test' ? {} : sanitizeContext(body?.context);
  const { system, user } = buildPrompts(mode, lang, ctx, question);
  const priorTurns = mode === 'ask' ? sanitizeChatHistory(body?.chatHistory) : [];
  const messages = [{ role: 'system', content: system }, ...priorTurns, { role: 'user', content: user }];

  const isOpenAIReasoning = isOpenAIReasoningModel(cfg.model);
  const isDeepSeekReasoning = isDeepSeekReasoningModel(cfg.model);
  const requestBody = isOpenAIReasoning
    ? {
        model: cfg.model,
        messages,
        reasoning_effort: 'low',
        max_completion_tokens: mode === 'test' ? 180 : mode === 'ask' ? 750 : 500,
      }
    : isDeepSeekReasoning
      ? {
          model: cfg.model,
          messages,
          max_tokens: mode === 'test' ? 256 : mode === 'ask' ? 1200 : 800,
        }
      : {
          model: cfg.model,
          messages,
          temperature: mode === 'ask' ? 0.45 : 0.65,
          max_tokens: mode === 'test' ? 45 : mode === 'ask' ? 115 : 75,
        };

  try {
    const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(20000),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      const authFailed = resp.status === 401 || resp.status === 403;
      const err = new Error(`${cfg.provider} HTTP ${resp.status}: ${errText.slice(0, 160)}`);
      err.code = authFailed ? 'AUTH_ERROR' : 'UPSTREAM_ERROR';
      err.httpStatus = authFailed ? 401 : 502;
      throw err;
    }

    const data = await resp.json();
    const rawContent = data?.choices?.[0]?.message?.content;
    const reply = cleanReplyText(rawContent, mode, lang);
    if (!reply) {
      throw new Error(`Empty completion from ${cfg.provider}`);
    }

    const rawUsage = data?.usage && typeof data.usage === 'object' ? data.usage : null;
    const promptChars = messages.reduce((sum, m) => sum + String(m.content || '').length, 0);
    const hasApiUsage = Boolean(
      rawUsage &&
        (Number.isFinite(Number(rawUsage.prompt_tokens)) ||
          Number.isFinite(Number(rawUsage.input_tokens)) ||
          Number.isFinite(Number(rawUsage.total_tokens)))
    );
    const inputTokens = hasApiUsage
      ? Math.max(0, Math.round(Number(rawUsage.prompt_tokens ?? rawUsage.input_tokens) || 0))
      : Math.max(1, Math.ceil(promptChars / 3.2));
    const outputTokens = hasApiUsage
      ? Math.max(0, Math.round(Number(rawUsage.completion_tokens ?? rawUsage.output_tokens) || 0))
      : Math.max(1, Math.ceil(String(rawContent || '').length / 2.6));
    const cachedTokens = hasApiUsage
      ? Math.max(
          0,
          Math.min(
            inputTokens,
            Math.round(
              Number(
                rawUsage.prompt_cache_hit_tokens ??
                  rawUsage.prompt_tokens_details?.cached_tokens ??
                  rawUsage.input_tokens_details?.cached_tokens
              ) || 0
            )
          )
        )
      : 0;
    const reasoningTokens = hasApiUsage
      ? Math.max(0, Math.round(Number(rawUsage.completion_tokens_details?.reasoning_tokens) || 0))
      : 0;
    const totalTokens =
      hasApiUsage && Number.isFinite(Number(rawUsage.total_tokens))
        ? Math.max(inputTokens + outputTokens, Math.round(Number(rawUsage.total_tokens)))
        : inputTokens + outputTokens;

    const usage = {
      inputTokens,
      outputTokens,
      cachedTokens,
      reasoningTokens,
      totalTokens,
      estimated: !hasApiUsage,
    };

    const durationMs = Math.round(performance.now() - startedAt);
    metric('coach.requests', 1, { outcome: 'success', mode, lang, source: cfg.source, provider: cfg.provider });
    metric('coach.duration_ms', durationMs, { outcome: 'success', mode, lang, source: cfg.source, provider: cfg.provider });
    metric('coach.tokens', usage.totalTokens, { mode, source: cfg.source, provider: cfg.provider, model: cfg.model });

    return Response.json(
      {
        reply,
        model: cfg.model,
        responseModel: typeof data?.model === 'string' && data.model.trim() ? data.model.trim() : cfg.model,
        provider: cfg.provider,
        providerSource: cfg.source,
        usage,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    const durationMs = Math.round(performance.now() - startedAt);
    const code = err?.code || 'UPSTREAM_ERROR';
    const httpStatus = err?.httpStatus || 502;
    console.error('[api/coach] Completion failed:', {
      mode,
      lang,
      source: cfg.source,
      model: cfg.model,
      code,
      message: err?.message || String(err),
    });
    metric('coach.requests', 1, { outcome: 'error', mode, lang, source: cfg.source });
    metric('coach.duration_ms', durationMs, { outcome: 'error', mode, lang, source: cfg.source });

    return Response.json(
      {
        error: code === 'AUTH_ERROR' ? 'Invalid OpenAI API key or permission denied' : 'AI coach request failed',
        code,
      },
      { status: httpStatus, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
