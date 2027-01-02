import { metric } from '@vercel/functions';
import { checkBurstLimit, enforceSameOrigin } from './_security.mjs';

export const maxDuration = 15;

const MAX_PGN_BYTES = 250 * 1024;

function resolveLichessPgnTarget(rawUrl) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch (_) {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  const host = parsed.hostname.toLowerCase();
  if (host !== 'lichess.org' && host !== 'www.lichess.org') return null;

  const path = parsed.pathname.replace(/\/+$/, '');

  // 1. Lichess Study Chapter: /study/{studyId}/{chapterId}
  const chapterMatch = /^\/(?:api\/)?study\/([a-zA-Z0-9]{8})\/([a-zA-Z0-9]{8})(?:\.pgn)?$/.exec(path);
  if (chapterMatch) {
    return {
      kind: 'study_chapter',
      upstream: `https://lichess.org/api/study/${chapterMatch[1]}/${chapterMatch[2]}.pgn?comments=false&variations=false`,
    };
  }

  // 2. Full Lichess Study: /study/{studyId}
  const studyMatch = /^\/(?:api\/)?study\/([a-zA-Z0-9]{8})(?:\.pgn)?$/.exec(path);
  if (studyMatch) {
    return {
      kind: 'study',
      upstream: `https://lichess.org/api/study/${studyMatch[1]}.pgn?comments=false&variations=false`,
    };
  }

  // 3. Lichess Game URL: /{8-or-12-char-id} or /game/export/{8-char-id}
  const gameMatch =
    /^\/(?:game\/export\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?$/.exec(path);
  if (gameMatch && !['analysis', 'training', 'broadcast', 'streamer', 'timeline'].includes(gameMatch[1].toLowerCase())) {
    return {
      kind: 'game',
      upstream: `https://lichess.org/game/export/${gameMatch[1]}?clocks=false&evals=false&opening=true`,
    };
  }

  return null;
}

export async function GET(request) {
  const originErr = enforceSameOrigin(request);
  if (originErr) return originErr;
  const rateErr = checkBurstLimit(request, 'pgn', 20, 60000);
  if (rateErr) return rateErr;

  const startedAt = performance.now();
  const reqUrl = new URL(request.url);
  const rawTarget = (reqUrl.searchParams.get('url') || '').trim().slice(0, 300);

  if (!rawTarget) {
    return Response.json(
      { error: 'Missing Lichess Study or Game URL', code: 'MISSING_URL' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const target = resolveLichessPgnTarget(rawTarget);
  if (!target) {
    return Response.json(
      {
        error: 'Only public lichess.org Study or Game URLs are supported',
        code: 'UNSUPPORTED_SOURCE',
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const upstreamResp = await fetch(target.upstream, {
      method: 'GET',
      headers: {
        Accept: 'application/x-chess-pgn, text/plain;q=0.9',
        'User-Agent': 'FamilyChessWeb/1.0 (https://chess.iduqian.com)',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!upstreamResp.ok) {
      const code = upstreamResp.status === 404 ? 'NOT_FOUND' : 'UPSTREAM_ERROR';
      const status = upstreamResp.status === 404 ? 404 : 502;
      metric('pgn.requests', 1, { outcome: 'error', source: 'lichess', kind: target.kind });
      metric('pgn.duration_ms', Math.round(performance.now() - startedAt), {
        outcome: 'error',
        source: 'lichess',
        kind: target.kind,
      });
      return Response.json(
        { error: `Lichess returned HTTP ${upstreamResp.status}`, code },
        { status, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const rawText = await upstreamResp.text();
    const pgn = rawText.slice(0, MAX_PGN_BYTES).trim();
    if (!pgn) {
      throw new Error('Empty PGN response from Lichess');
    }

    const durationMs = Math.round(performance.now() - startedAt);
    metric('pgn.requests', 1, { outcome: 'success', source: 'lichess', kind: target.kind });
    metric('pgn.duration_ms', durationMs, { outcome: 'success', source: 'lichess', kind: target.kind });

    return Response.json(
      {
        pgn,
        source: 'lichess',
        kind: target.kind,
        truncated: rawText.length > MAX_PGN_BYTES,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=600',
        },
      }
    );
  } catch (err) {
    const durationMs = Math.round(performance.now() - startedAt);
    console.error('[api/pgn] Lichess fetch failed:', {
      kind: target.kind,
      message: err?.message || String(err),
    });
    metric('pgn.requests', 1, { outcome: 'error', source: 'lichess', kind: target.kind });
    metric('pgn.duration_ms', durationMs, { outcome: 'error', source: 'lichess', kind: target.kind });
    return Response.json(
      { error: 'Failed to fetch PGN from Lichess', code: 'UPSTREAM_ERROR' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
