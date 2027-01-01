import { metric } from '@vercel/functions';

export const maxDuration = 25;

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';

const LANG_NAME = {
  zh: 'Simplified Chinese (简体中文)',
  ja: 'Japanese (日本語)',
  en: 'English',
  fr: 'French (Français)',
  de: 'German (Deutsch)',
  es: 'Spanish (Español)',
};

const VALID_MODES = new Set(['move', 'hint', 'ask']);
const VALID_LANGS = new Set(Object.keys(LANG_NAME));

function getConfig() {
  const apiKey = (process.env.OPENAI_API_KEY || '').trim();
  const baseUrl = (process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  const model = (process.env.OPENAI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  return { apiKey, baseUrl, model, enabled: Boolean(apiKey) };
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

  const system = [
    `You are a sharp, encouraging, kid-and-teen-friendly FIDE Chess Coach living inside Family Chess.`,
    `Always reply ONLY in ${targetLang}.`,
    `STRICT GROUNDING RULES (NEVER VIOLATE):`,
    `1. Trust ONLY the verified chess engine facts provided in the JSON payload (pieces, squares, legal topMoves, hangingPieces, pinnedPieces, lastMove, betterAlternative, hintMove).`,
    `2. NEVER invent squares, pieces, captures, or illegal moves that contradict the verified facts.`,
    `3. Speak directly to the local player ("you") using MY-perspective when mySide is given. Never celebrate the opponent's capture/checkmate as if the user played it.`,
    `4. Be concrete and genuinely insightful: explain tactical/positional reasons (hanging piece, pin, fork, king safety, center control, piece development, back-rank threat, material trade) clearly so an older kid can truly improve.`,
    `5. Output plain spoken text only — NO markdown bold/bullets/lists, at most 1 tasteful emoji so text-to-speech reads smoothly.`,
  ].join('\n');

  let task = '';
  if (mode === 'move') {
    const lenRule = isZhOrJa
      ? 'Keep it crisp and speakable: 1 to 2 sentences, 25–75 characters total.'
      : 'Keep it crisp and speakable: 1 to 2 sentences, 15–42 words total.';
    task = [
      `TASK: Comment on the latest move (lastMove) with real chess insight.`,
      `- If perspective is "self" and tier is blunder/inaccuracy: gently explain the concrete danger or missed tactic, and mention betterAlternative if provided.`,
      `- If perspective is "self" and tier is brilliant/excellent/good: praise specifically WHY this move works on the current board (space, development, safety, threat, or tactic).`,
      `- If perspective is "opponent": warn the player about the opponent's concrete threat/capture/check, or if flavor is "oppBlunder", excitedly point out the tactical opportunity (referring to topMoves).`,
      lenRule,
    ].join('\n');
  } else if (mode === 'hint') {
    const lenRule = isZhOrJa
      ? 'Keep it clear and actionable: 1 to 2 sentences, 25–80 characters total.'
      : 'Keep it clear and actionable: 1 to 2 sentences, 18–45 words total.';
    task = [
      `TASK: Explain WHY the engine's recommended hintMove is strong in this exact position, and what threat or plan it achieves.`,
      lenRule,
    ].join('\n');
  } else {
    const lenRule = isZhOrJa
      ? 'Keep it focused and clear: 2 to 3 concise sentences, 35–125 characters total.'
      : 'Keep it focused and clear: 2 to 3 concise sentences, 25–70 words total.';
    task = [
      `TASK: Answer the player's chess question accurately using the verified position facts (especially pinnedPieces, hangingPieces, topMoves, materialSummary, and pieces).`,
      `Player's question: "${question}"`,
      lenRule,
    ].join('\n');
  }

  const user = `${task}\n\nVerified Engine Position Facts:\n${JSON.stringify(ctx)}`;
  return { system, user };
}

function cleanReplyText(raw) {
  return String(raw || '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^[-*•\d.)\s]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 320);
}

export async function GET() {
  const cfg = getConfig();
  return Response.json(
    {
      enabled: cfg.enabled,
      model: cfg.enabled ? cfg.model : null,
      provider: cfg.enabled ? 'openai' : null,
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
  const startedAt = performance.now();
  const cfg = getConfig();

  let body;
  try {
    body = await request.json();
  } catch (err) {
    console.error('[api/coach] Invalid JSON payload:', err?.message || String(err));
    return Response.json({ error: 'Invalid JSON payload' }, { status: 400 });
  }

  const mode = VALID_MODES.has(body?.mode) ? body.mode : 'move';
  const lang = VALID_LANGS.has(body?.lang) ? body.lang : 'en';
  const question = clampString(body?.question, 180);

  if (mode === 'ask' && !question) {
    return Response.json({ error: 'Missing question' }, { status: 400 });
  }

  if (!cfg.enabled) {
    return Response.json(
      {
        error: 'OpenAI API key is not configured on this deployment.',
        code: 'NOT_CONFIGURED',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const ctx = sanitizeContext(body?.context);
  const { system, user } = buildPrompts(mode, lang, ctx, question);
  const maxTokens = mode === 'ask' ? 220 : 140;

  try {
    const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: mode === 'ask' ? 0.45 : 0.65,
        max_tokens: maxTokens,
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      throw new Error(`OpenAI HTTP ${resp.status}: ${errText.slice(0, 200)}`);
    }

    const data = await resp.json();
    const rawContent = data?.choices?.[0]?.message?.content;
    const reply = cleanReplyText(rawContent);
    if (!reply) {
      throw new Error('Empty completion from OpenAI');
    }

    const durationMs = Math.round(performance.now() - startedAt);
    metric('coach.requests', 1, { outcome: 'success', mode, lang });
    metric('coach.duration_ms', durationMs, { outcome: 'success', mode, lang });

    return Response.json(
      {
        reply,
        model: cfg.model,
        provider: 'openai',
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    const durationMs = Math.round(performance.now() - startedAt);
    console.error('[api/coach] Completion failed:', {
      mode,
      lang,
      model: cfg.model,
      message: err?.message || String(err),
    });
    metric('coach.requests', 1, { outcome: 'error', mode, lang });
    metric('coach.duration_ms', durationMs, { outcome: 'error', mode, lang });

    return Response.json(
      {
        error: 'AI coach request failed',
        code: 'UPSTREAM_ERROR',
      },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
