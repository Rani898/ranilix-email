// Subtitles for Drive videos and audio, made with Cloudflare Workers AI (free daily allowance).
// The browser pulls the sound out of the video, cuts it into ~30 s WAV pieces and sends them one by one;
// each piece is transcribed by Whisper here. Finished subtitles are saved, so a file is only ever done once.
// Translation (Hebrew / English) runs the cue texts through the site's text model in batches.
import { generate } from "./ai.js";

const WHISPER = "@cf/openai/whisper-large-v3-turbo";
const CHUNK_MAX = 2 * 1024 * 1024;          // one ~30 s, 16 kHz mono WAV is about 1 MB
const CHUNKS_PER_DAY = 80;                  // ≈ 40 minutes of audio per user per day
const TRANSLATE_PER_DAY = 60;
const DAY = 24 * 3600 * 1000;
const LANGS = new Set(["orig", "he", "en"]);
const NAMES = { he: "Hebrew", en: "English" };

const toB64 = (buf) => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const cleanCues = (cues) => (Array.isArray(cues) ? cues : []).slice(0, 4000)
  .map((c) => ({ s: Math.max(0, Number(c.s) || 0), e: Math.max(0, Number(c.e) || 0), t: String(c.t || "").replace(/\s+/g, " ").trim().slice(0, 400) }))
  .filter((c) => c.t && c.e >= c.s);

/** /api/drive/:id/captions[/chunk|/translate] — item is already checked: the user's own file, folder unlocked. */
export async function captionsRoute(req, env, item, sub, url, user, h) {
  const { HttpError, json, readJson, rateLimit } = h;
  if (item.is_folder || !/^(video|audio)\//.test(item.mime || "")) throw new HttpError(400, "Subtitles are for videos and audio.", "captions_type");

  if (!sub && req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT lang, source, cues FROM drive_captions WHERE file_id = ?").bind(item.id).all();
    return json({ tracks: Object.fromEntries(results.map((r) => [r.lang, { source: r.source, cues: JSON.parse(r.cues) }])) });
  }
  if (!sub && req.method === "PUT") {
    const { lang, source, cues } = await readJson(req);
    if (!LANGS.has(lang)) throw new HttpError(400, "Unknown language.", "captions_lang");
    const list = cleanCues(cues);
    if (!list.length) throw new HttpError(400, "No speech was found in this file.", "captions_empty");
    await env.DB.prepare("INSERT OR REPLACE INTO drive_captions (file_id, lang, source, cues, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(item.id, lang, String(source || "").slice(0, 8) || null, JSON.stringify(list), Date.now()).run();
    return json({ ok: true, count: list.length });
  }
  if (!sub && req.method === "DELETE") {
    await env.DB.prepare("DELETE FROM drive_captions WHERE file_id = ?").bind(item.id).run();
    return json({ ok: true });
  }

  if (sub === "/chunk" && req.method === "POST") {
    if (!env.AI) throw new HttpError(503, "AI isn't available right now.", "ai_unavailable");
    await rateLimit(env, `captions:${user.id}`, CHUNKS_PER_DAY, DAY).catch(() => { throw new HttpError(429, "Daily subtitle limit reached.", "captions_daily"); });
    const start = Math.max(0, Number(url.searchParams.get("start")) || 0);
    const body = await req.arrayBuffer();
    if (!body.byteLength || body.byteLength > CHUNK_MAX) throw new HttpError(400, "Bad audio piece.", "captions_chunk");
    let out;
    try { out = await env.AI.run(WHISPER, { audio: toB64(body), task: "transcribe", vad_filter: true }); }
    catch (e) {
      console.error("whisper", e.message);
      if (/429|capacity|neuron|limit/i.test(e.message)) throw new HttpError(429, "The free AI allowance for today is used up.", "captions_quota");
      throw new HttpError(502, "Couldn't transcribe this part.", "captions_failed");
    }
    const segs = Array.isArray(out?.segments) ? out.segments : [];
    const cues = segs.map((s) => ({ s: +(start + (Number(s.start) || 0)).toFixed(2), e: +(start + (Number(s.end) || 0)).toFixed(2), t: String(s.text || "").trim() })).filter((c) => c.t);
    return json({ cues, language: out?.transcription_info?.language || null });
  }

  if (sub === "/translate" && req.method === "POST") {
    const { target, cues } = await readJson(req);
    if (!NAMES[target]) throw new HttpError(400, "Unknown language.", "captions_lang");
    const list = cleanCues(cues).slice(0, 40);
    if (!list.length) return json({ texts: [] });
    await rateLimit(env, `captionstr:${user.id}`, TRANSLATE_PER_DAY, DAY).catch(() => { throw new HttpError(429, "Daily subtitle limit reached.", "captions_daily"); });
    const numbered = list.map((c, i) => `${i + 1}|${c.t}`).join("\n");
    let text;
    try {
      text = await generate(env, {
        system: `You translate video subtitles into natural, everyday ${NAMES[target]}. Keep each line short. Answer ONLY with the same numbered lines in the form "N|translation", one per line, same count, nothing else.`,
        contents: [{ role: "user", parts: [{ text: numbered }] }],
        temperature: 0.2, maxOutputTokens: 3000,
      });
    } catch (e) { console.error("translate", e.message); throw new HttpError(502, "Couldn't translate right now.", "captions_failed"); }
    const map = new Map();
    for (const line of String(text).split("\n")) { const m = line.match(/^\s*(\d+)\s*[|:.)-]\s*(.+)$/); if (m) map.set(Number(m[1]), m[2].trim()); }
    return json({ texts: list.map((c, i) => map.get(i + 1) || c.t) });
  }
  return null;
}
