// "Summarize" for a long message or a long back-and-forth thread, made with the site's free AI model.
// A thread = this user's messages with the same subject once "Re:/Fwd:" prefixes are removed.
import { generate } from "./ai.js";

const PER_DAY = 30;
const DAY = 24 * 3600 * 1000;
const MAX_CHARS = 14000;
const LANG = { he: "Hebrew", en: "English" };

export const threadKey = (s) => String(s || "").replace(/^\s*((re|fw|fwd|השב|הועבר|תשובה)\s*(\[\d+\])?\s*:\s*)+/i, "").trim().toLowerCase();

export async function summaryRoute(req, env, id, user, h) {
  const { HttpError, json, readJson, rateLimit } = h;
  const body = await readJson(req).catch(() => ({}));
  const lang = LANG[body.lang] ? body.lang : "he";
  const msg = await env.DB.prepare("SELECT id, subject FROM messages WHERE id = ? AND user_id = ?").bind(id, user.id).first();
  if (!msg) throw new HttpError(404, "Message not found.", "not_found");
  const key = threadKey(msg.subject);
  let rows = [];
  if (key) {
    const like = `%${key.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
    const { results } = await env.DB.prepare(
      "SELECT id, from_name, from_addr, to_addr, subject, body, date FROM messages WHERE user_id = ? AND folder != 'trash' AND subject LIKE ? ESCAPE '\\' ORDER BY date DESC LIMIT 40",
    ).bind(user.id, like).all();
    rows = results.filter((r) => threadKey(r.subject) === key).slice(0, 20).reverse();
  }
  if (!rows.some((r) => r.id === msg.id)) {
    rows = [await env.DB.prepare("SELECT id, from_name, from_addr, to_addr, subject, body, date FROM messages WHERE id = ?").bind(id).first()];
  }
  // Newest messages matter most: fill the budget from the end, strip quoted ("> ...") lines.
  const parts = [];
  let used = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    const text = String(r.body || "").split("\n").filter((l) => !/^\s*>/.test(l)).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    const room = MAX_CHARS - used;
    if (room < 300) break;
    const piece = `From: ${r.from_name || r.from_addr} <${r.from_addr}>\nDate: ${new Date(r.date).toISOString().slice(0, 16).replace("T", " ")}\n${text.slice(0, room)}`;
    parts.unshift(piece);
    used += piece.length;
  }
  await rateLimit(env, `summary:${user.id}`, PER_DAY, DAY).catch(() => { throw new HttpError(429, "Daily summary limit reached.", "summary_daily"); });
  let out;
  try {
    out = await generate(env, {
      system: `You summarize emails for a busy reader. Write in ${LANG[lang]}. Give 3-6 short bullet points ("- ") covering who wants what, key facts (dates, amounts, links) and decisions. If someone is waiting for the reader to act, end with one line starting with "${lang === "he" ? "מה צריך לעשות:" : "To do:"}". No intro, no closing.`,
      contents: [{ role: "user", parts: [{ text: `Subject: ${msg.subject}\n\n${parts.join("\n\n---\n\n")}` }] }],
      temperature: 0.2, maxOutputTokens: 700,
    });
  } catch (e) {
    console.error("summary", e.message);
    if (/429|capacity|neuron|limit/i.test(e.message)) throw new HttpError(429, "The free AI allowance for today is used up.", "captions_quota");
    throw new HttpError(502, "Couldn't summarize right now.", "summary_failed");
  }
  return json({ summary: String(out || "").trim(), count: rows.length });
}
