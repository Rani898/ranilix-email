// Make subtitles for a Drive video/audio in the browser + server:
// 1) download the file, 2) decode its sound and resample to 16 kHz mono (what Whisper wants),
// 3) send 30-second WAV pieces to the server one by one, 4) save the result. Translation runs in batches.
import { ApiError, driveCaptionChunk, driveCaptionsSave, driveCaptionsTranslate } from "./api.js";

const RATE = 16000;
const PIECE = 30; // seconds
export const CAPTIONS_MAX_BYTES = 200 * 1024 * 1024;
export const CAPTIONS_MAX_SECONDS = 40 * 60;

function wav(samples) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) { const x = Math.max(-1, Math.min(1, samples[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
  return new Blob([buf], { type: "audio/wav" });
}

async function decode16k(arrayBuffer) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctx();
  let audio;
  try { audio = await new Promise((res, rej) => { const p = ctx.decodeAudioData(arrayBuffer, res, rej); if (p?.then) p.then(res, rej); }); }
  catch { throw new ApiError("", "captions_no_audio"); }
  finally { ctx.close?.(); }
  if (audio.duration > CAPTIONS_MAX_SECONDS) throw new ApiError("", "captions_long", { max: CAPTIONS_MAX_SECONDS / 60 });
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const off = new Off(1, Math.ceil(audio.duration * RATE), RATE);
  const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
  const out = await off.startRendering();
  return out.getChannelData(0);
}

/** onProgress({ step: "download"|"decode"|"transcribe"|"translate", done, total }) */
export async function makeCaptions(item, url, onProgress) {
  if (item.size > CAPTIONS_MAX_BYTES) throw new ApiError("", "captions_big", { max: CAPTIONS_MAX_BYTES / 1024 / 1024 });
  onProgress({ step: "download" });
  let res;
  try { res = await fetch(url); } catch { throw new ApiError("", "network"); }
  if (!res.ok) throw new ApiError("", "generic");
  const data = await res.arrayBuffer();
  onProgress({ step: "decode" });
  const pcm = await decode16k(data);
  const per = RATE * PIECE;
  const total = Math.ceil(pcm.length / per);
  const cues = [];
  let language = null;
  for (let i = 0; i < total; i++) {
    onProgress({ step: "transcribe", done: i, total });
    const part = pcm.subarray(i * per, Math.min(pcm.length, (i + 1) * per));
    // Skip silent pieces: nothing to transcribe, and it saves the daily AI allowance.
    let peak = 0; for (let j = 0; j < part.length; j += 64) peak = Math.max(peak, Math.abs(part[j]));
    if (peak < 0.01) continue;
    const r = await driveCaptionChunk(item.id, i * PIECE, wav(part));
    language ||= r.language;
    cues.push(...r.cues);
  }
  if (!cues.length) throw new ApiError("", "captions_empty");
  await driveCaptionsSave(item.id, "orig", language, cues);
  return { source: language, cues };
}

export async function translateCaptions(item, cues, target, onProgress) {
  const out = [];
  for (let i = 0; i < cues.length; i += 40) {
    onProgress({ step: "translate", done: i, total: cues.length });
    const part = cues.slice(i, i + 40);
    const { texts } = await driveCaptionsTranslate(item.id, target, part);
    part.forEach((c, j) => out.push({ ...c, t: texts[j] || c.t }));
  }
  await driveCaptionsSave(item.id, target, null, out);
  return { cues: out };
}

/** The cue showing at time t (seconds). */
export const cueAt = (cues, t) => cues?.find((c) => t >= c.s && t <= c.e + 0.3)?.t || "";
