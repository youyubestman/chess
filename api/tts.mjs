import { metric } from '@vercel/functions';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { checkBurstLimit, enforceSameOrigin } from './_security.mjs';

export const maxDuration = 20;

// Free Microsoft Edge Neural voices (verified live): genuine cute child/baby voices for zh/en/fr,
// plus bright child-pitched prosody offset for ja/de/es where Edge only exposes adult base voices.
const EDGE_VOICE_BY_LANG = {
  zh: { voice: 'zh-CN-YunxiaNeural', pitchOffsetHz: 0 },
  ja: { voice: 'ja-JP-NanamiNeural', pitchOffsetHz: 18 },
  en: { voice: 'en-US-AnaNeural', pitchOffsetHz: 0 },
  fr: { voice: 'fr-FR-EloiseNeural', pitchOffsetHz: 0 },
  de: { voice: 'de-DE-KatjaNeural', pitchOffsetHz: 18 },
  es: { voice: 'es-ES-ElviraNeural', pitchOffsetHz: 18 },
};

// Official Azure Speech child voices used automatically when AZURE_SPEECH_KEY & AZURE_SPEECH_REGION are set.
const AZURE_VOICE_BY_LANG = {
  zh: 'zh-CN-YunxiaNeural',
  ja: 'ja-JP-AoiNeural',
  en: 'en-US-AnaNeural',
  fr: 'fr-FR-EloiseNeural',
  de: 'de-DE-GiselaNeural',
  es: 'es-ES-AbrilNeural',
};

const PROSODY_BY_TIER = {
  brilliant: { rate: '+7%', pitchHz: 20 },
  excellent: { rate: '+5%', pitchHz: 18 },
  good: { rate: '+3%', pitchHz: 16 },
  inaccuracy: { rate: '-2%', pitchHz: 12 },
  blunder: { rate: '+8%', pitchHz: 22 },
  idle: { rate: '+3%', pitchHz: 16 },
  poke: { rate: '+7%', pitchHz: 22 },
};

function formatPitchHz(hz) {
  const clamped = Math.max(-20, Math.min(44, Math.round(hz)));
  return `${clamped >= 0 ? '+' : ''}${clamped}Hz`;
}

const MAX_TEXT_LENGTH = 260;

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function cleanText(raw) {
  return String(raw || '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

async function synthesizeWithAzureOfficial(text, voice, prosody) {
  const key = process.env.AZURE_SPEECH_KEY;
  const region = process.env.AZURE_SPEECH_REGION;
  if (!key || !region) return null;

  const locale = voice.split('-').slice(0, 2).join('-');
  const ssml = `<speak version="1.0" xml:lang="${locale}"><voice name="${voice}"><prosody rate="${prosody.rate}" pitch="${prosody.pitch}">${escapeXml(text)}</prosody></voice></speak>`;

  const resp = await fetch(
    `https://${encodeURIComponent(region)}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'FamilyChessCoach/1.0',
      },
      body: ssml,
      signal: AbortSignal.timeout(10000),
    }
  );
  if (!resp.ok) {
    throw new Error(`Azure TTS HTTP ${resp.status}`);
  }
  return Buffer.from(await resp.arrayBuffer());
}

async function synthesizeWithEdgeNeural(text, voice, prosody) {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 8000,
    synthesisTimeoutMs: 12000,
  });
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text), {
      rate: prosody.rate,
      pitch: prosody.pitch,
    });
    const chunks = [];
    await new Promise((resolve, reject) => {
      audioStream.on('data', (chunk) => chunks.push(chunk));
      audioStream.on('end', resolve);
      audioStream.on('error', reject);
    });
    const buf = Buffer.concat(chunks);
    if (!buf.length) {
      throw new Error('Empty audio buffer from Edge Neural TTS');
    }
    return buf;
  } finally {
    tts.close();
  }
}

async function handleRequest(request) {
  const originErr = enforceSameOrigin(request);
  if (originErr) return originErr;
  const rateErr = checkBurstLimit(request, 'tts', 60, 60000);
  if (rateErr) return rateErr;

  const startedAt = performance.now();
  let lang = 'zh';
  let tier = 'good';
  let text = '';

  try {
    if (request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      text = cleanText(body.text);
      lang = EDGE_VOICE_BY_LANG[body.lang] ? body.lang : 'zh';
      tier = PROSODY_BY_TIER[body.tier] ? body.tier : 'good';
    } else {
      const url = new URL(request.url);
      text = cleanText(url.searchParams.get('text'));
      const qLang = url.searchParams.get('lang') || 'zh';
      const qTier = url.searchParams.get('tier') || 'good';
      lang = EDGE_VOICE_BY_LANG[qLang] ? qLang : 'zh';
      tier = PROSODY_BY_TIER[qTier] ? qTier : 'good';
    }
  } catch (err) {
    console.error('[api/tts] Invalid request:', err);
    return Response.json({ error: 'Invalid request payload' }, { status: 400 });
  }

  if (!text) {
    return Response.json({ error: 'Missing text parameter' }, { status: 400 });
  }

  const edgeCfg = EDGE_VOICE_BY_LANG[lang];
  const baseProsody = PROSODY_BY_TIER[tier];
  let voice = edgeCfg.voice;
  let provider = 'edge-neural';

  try {
    let audioBuffer = null;
    if (process.env.AZURE_SPEECH_KEY && process.env.AZURE_SPEECH_REGION) {
      provider = 'azure-speech';
      voice = AZURE_VOICE_BY_LANG[lang] || edgeCfg.voice;
      const azureProsody = {
        rate: baseProsody.rate,
        pitch: formatPitchHz(baseProsody.pitchHz),
      };
      try {
        audioBuffer = await synthesizeWithAzureOfficial(text, voice, azureProsody);
      } catch (azureErr) {
        console.error('[api/tts] Azure Speech failed, falling back to Edge Neural:', azureErr);
        provider = 'edge-neural';
        voice = edgeCfg.voice;
      }
    }

    if (!audioBuffer) {
      const edgeProsody = {
        rate: baseProsody.rate,
        pitch: formatPitchHz(baseProsody.pitchHz + edgeCfg.pitchOffsetHz),
      };
      audioBuffer = await synthesizeWithEdgeNeural(text, voice, edgeProsody);
    }

    const durationMs = Math.round(performance.now() - startedAt);
    metric('tts.requests', 1, { outcome: 'success', lang, provider });
    metric('tts.duration_ms', durationMs, { outcome: 'success', lang, provider });

    return new Response(audioBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(audioBuffer.length),
        'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
        'X-TTS-Provider': provider,
        'X-TTS-Voice': voice,
      },
    });
  } catch (err) {
    const durationMs = Math.round(performance.now() - startedAt);
    console.error('[api/tts] Synthesis failed:', { lang, voice, tier, message: err?.message || String(err) });
    metric('tts.requests', 1, { outcome: 'error', lang, provider });
    metric('tts.duration_ms', durationMs, { outcome: 'error', lang, provider });
    return Response.json({ error: 'TTS synthesis failed' }, { status: 502 });
  }
}

export async function GET(request) {
  return handleRequest(request);
}

export async function POST(request) {
  return handleRequest(request);
}
