// Video links in Drive: paste the address of a page that has a video, and Drive keeps just the video.
// Known sites (YouTube, Vimeo, TikTok, Dailymotion, Streamable, Twitch clips) use their own player;
// any other page is read once to find its video (a direct .mp4/.webm, or the player it embeds).
// Nothing is downloaded or stored: the item only remembers where the video lives. It plays inside a small
// player page on the API host (its own CSP), so the main site never has to allow other sites in frames.

export const VLINK_MIME = "application/x-ranilix-video-link";
const PAGE_MAX = 1_500_000;
const THUMB_MAX = 2 * 1024 * 1024;
const FILE_RE = /\.(mp4|m4v|webm|mov|ogv)(\?|#|$)/i;
const UA = "Mozilla/5.0 (compatible; RanilixDrive/1.0; +https://ranilix.com)";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const decode = (s) => String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\\\//g, "/").replace(/\\u0026/g, "&").trim();

/** A public https address (no local or private hosts). */
export function safeUrl(raw, base) {
  let u;
  let str = String(raw || "").trim();
  if (!base && !/^[a-z][a-z0-9+.-]*:/i.test(str)) str = `https://${str.replace(/^\/+/, "")}`;
  try { u = new URL(str, base); } catch { return null; }
  if (u.protocol === "http:" && !base) u.protocol = "https:"; // pasted http:// links are tried over https
  if (u.protocol !== "https:" || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) return null;
  if (/^\[/.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null; // raw IP addresses
  return u;
}

/** Known video sites: their own embeddable player, a picture and an oEmbed address for the title. */
export function providerOf(u, apiHost) {
  const host = u.hostname.replace(/^(www|m|mobile)\./, "").toLowerCase();
  const href = u.href;
  let m;
  if (/(^|\.)youtube\.com$|^youtu\.be$|(^|\.)youtube-nocookie\.com$/.test(host)) {
    const id = u.searchParams.get("v") || (m = u.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/)) && m[1] || (host === "youtu.be" && u.pathname.slice(1, 12));
    if (id && /^[\w-]{11}$/.test(id)) return { site: "YouTube", src: `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, oembed: `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}` };
  }
  if (/(^|\.)vimeo\.com$/.test(host) && (m = u.pathname.match(/\/(?:video\/)?(\d{5,})/))) {
    return { site: "Vimeo", src: `https://player.vimeo.com/video/${m[1]}?autoplay=1`, oembed: `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(`https://vimeo.com/${m[1]}`)}` };
  }
  if (/(^|\.)tiktok\.com$/.test(host) && (m = u.pathname.match(/\/(?:video|embed\/v2|player\/v1)\/(\d{8,})/))) {
    return { site: "TikTok", src: `https://www.tiktok.com/player/v1/${m[1]}?autoplay=1&rel=0`, oembed: `https://www.tiktok.com/oembed?url=${encodeURIComponent(href)}` };
  }
  if ((/(^|\.)dailymotion\.com$/.test(host) && (m = u.pathname.match(/\/(?:embed\/)?video\/([a-z0-9]+)/i))) || (host === "dai.ly" && (m = u.pathname.match(/^\/([a-z0-9]+)/i)))) {
    return { site: "Dailymotion", src: `https://www.dailymotion.com/embed/video/${m[1]}?autoplay=1`, thumb: `https://www.dailymotion.com/thumbnail/video/${m[1]}`, oembed: `https://www.dailymotion.com/services/oembed?format=json&url=${encodeURIComponent(`https://www.dailymotion.com/video/${m[1]}`)}` };
  }
  if (host === "streamable.com" && (m = u.pathname.match(/^\/(?:e\/)?([a-z0-9]{4,})/i))) {
    return { site: "Streamable", src: `https://streamable.com/e/${m[1]}?autoplay=1`, oembed: `https://api.streamable.com/oembed.json?url=${encodeURIComponent(`https://streamable.com/${m[1]}`)}` };
  }
  if ((host === "clips.twitch.tv" && (m = u.pathname.match(/^\/([\w-]+)/))) || (/(^|\.)twitch\.tv$/.test(host) && (m = u.pathname.match(/\/clip\/([\w-]+)/)))) {
    return { site: "Twitch", src: `https://clips.twitch.tv/embed?clip=${encodeURIComponent(m[1])}&parent=${encodeURIComponent(apiHost)}&autoplay=true` };
  }
  return null;
}

async function fetchText(url, max) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5", "Accept-Language": "he,en;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(9000) });
  const type = res.headers.get("Content-Type") || "";
  if (!res.ok) return { res, text: "", type };
  if (/^video\//i.test(type)) { try { res.body?.cancel(); } catch { /* ignore */ } return { res, text: "", type }; }
  const reader = res.body?.getReader();
  if (!reader) return { res, text: "", type };
  const chunks = []; let size = 0;
  while (size < max) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); size += value.length; }
  try { reader.cancel(); } catch { /* ignore */ }
  const buf = new Uint8Array(size); let o = 0; for (const c of chunks) { buf.set(c.subarray(0, Math.min(c.length, size - o)), o); o += c.length; if (o >= size) break; }
  return { res, text: new TextDecoder().decode(buf), type };
}

async function oembed(url) {
  try {
    const { text } = await fetchText(url, 200_000);
    const j = JSON.parse(text);
    return { title: j.title || "", thumb: j.thumbnail_url || "" };
  } catch { return {}; }
}

function metaAll(html, names) {
  const out = [];
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = (tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i) || [])[1]?.toLowerCase();
    if (!key || !names.includes(key)) continue;
    const val = (tag.match(/\bcontent\s*=\s*"([^"]*)"/i) || tag.match(/\bcontent\s*=\s*'([^']*)'/i) || [])[1];
    if (val) out.push({ key, val: decode(val) });
  }
  return out;
}

/** Works out where the video on a page lives. Returns { site, kind: "embed"|"file", src, title, thumb, page }. */
export async function resolveVideo(raw, apiHost) {
  const start = safeUrl(raw);
  if (!start) return { error: "drive_vlink_bad" };
  const known = async (u, extra = {}) => {
    const p = providerOf(u, apiHost);
    if (!p) return null;
    const o = p.oembed ? await oembed(p.oembed) : {};
    return { site: p.site, kind: "embed", src: p.src, title: o.title || extra.title || "", thumb: o.thumb || p.thumb || extra.thumb || "", page: u.href };
  };
  const direct = await known(start);
  if (direct) return direct;
  if (FILE_RE.test(start.pathname)) return { site: start.hostname, kind: "file", src: start.href, title: decodeURIComponent(start.pathname.split("/").pop() || ""), thumb: "", page: start.href };

  let got;
  try { got = await fetchText(start.href, PAGE_MAX); } catch { return { error: "drive_vlink_unreachable" }; }
  const finalUrl = safeUrl(got.res.url || start.href) || start;
  if (/^video\//i.test(got.type)) return { site: finalUrl.hostname, kind: "file", src: finalUrl.href, title: decodeURIComponent(finalUrl.pathname.split("/").pop() || ""), thumb: "", page: start.href };
  const afterRedirect = finalUrl.href !== start.href ? await known(finalUrl) : null; // short links (vm.tiktok.com, youtu.be …)
  if (afterRedirect) return { ...afterRedirect, page: start.href };
  if (!got.res.ok) return { error: "drive_vlink_unreachable" };
  const html = got.text;

  const metas = metaAll(html, ["og:title", "twitter:title", "og:image", "og:image:secure_url", "twitter:image", "og:video:secure_url", "og:video:url", "og:video", "og:video:type", "twitter:player:stream", "twitter:player", "contenturl", "embedurl", "thumbnailurl"]);
  const first = (...keys) => { for (const k of keys) { const m = metas.find((x) => x.key === k); if (m) return m.val; } return ""; };
  const title = first("og:title", "twitter:title") || decode((html.match(/<title[^>]*>([^<]{1,300})<\/title>/i) || [])[1]);
  const base = finalUrl.href;
  const thumb = safeUrl(first("og:image:secure_url", "og:image", "twitter:image", "thumbnailurl"), base)?.href || "";

  // Candidates, best first: direct video files, then players the page embeds.
  const files = [], players = [];
  const add = (list, v) => { const u = safeUrl(decode(v), base); if (u && !list.some((x) => x.href === u.href)) list.push(u); };
  for (const m of metas) {
    if (["og:video:secure_url", "og:video:url", "og:video", "twitter:player:stream", "contenturl"].includes(m.key)) add(FILE_RE.test(m.val) || m.key === "twitter:player:stream" || m.key === "contenturl" ? files : players, m.val);
    if (["twitter:player", "embedurl"].includes(m.key)) add(players, m.val);
  }
  for (const m of html.matchAll(/<(?:video|source)\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)) if (!/^(blob|data):/i.test(m[1])) add(files, m[1]);
  for (const m of html.matchAll(/"(?:contentUrl|embedUrl)"\s*:\s*"([^"]+)"/g)) add(FILE_RE.test(m[1]) ? files : players, m[1]);
  for (const m of html.matchAll(/<iframe\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)) add(players, m[1]);
  for (const m of html.matchAll(/https?:\\?\/\\?\/[^"'\s<>]+?\.(?:mp4|webm)(?:\?[^"'\s<>]*)?/gi)) add(files, m[0].replace(/\\\//g, "/"));

  // A known site's player anywhere on the page wins (it plays everywhere).
  for (const u of [...players, ...files]) {
    const k = await known(u, { title, thumb });
    if (k) return { ...k, title: title || k.title, page: start.href };
  }
  const file = files.find((u) => FILE_RE.test(u.pathname)) || files[0];
  if (file) return { site: finalUrl.hostname, kind: "file", src: file.href, title, thumb, page: start.href };
  const player = players.find((u) => u.hostname !== finalUrl.hostname || /embed|player/i.test(u.href));
  if (player) return { site: finalUrl.hostname, kind: "embed", src: player.href, title, thumb, page: start.href };
  return { error: "drive_vlink_none" };
}

/** Owner side: POST /api/drive/video-link { url, parent } → a new Drive item. */
export async function addVideoLink(req, env, user, h, { parentId, freeName, cleanName, clientItem }) {
  const { HttpError, json, readJson, rateLimit, randomHex } = h;
  const { url } = await readJson(req);
  await rateLimit(env, `drive:vlink:${user.id}`, 60, 24 * 3600 * 1000).catch(() => { throw new HttpError(429, "Too many video links today. Try again tomorrow.", "drive_vlink_limit"); });
  const apiHost = new URL(req.url).hostname;
  const v = await resolveVideo(url, apiHost);
  if (v.error) throw new HttpError(422, "No video found on that page.", v.error);
  const name = cleanName(v.title || v.site || "Video") || "Video";
  const now = Date.now();
  const final = await freeName(env, user.id, parentId, name.slice(0, 180));
  const res = await env.DB.prepare("INSERT INTO drive_files (user_id, parent_id, name, is_folder, size, mime, storage_key, created_at, updated_at) VALUES (?, ?, ?, 0, 0, ?, NULL, ?, ?)")
    .bind(user.id, parentId, final, VLINK_MIME, now, now).run();
  const id = res.meta.last_row_id;
  const token = randomHex(16);
  const thumb = safeUrl(v.thumb)?.href || "";
  await env.DB.prepare("INSERT INTO drive_video_links (file_id, user_id, token, page_url, site, kind, src, thumb, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(id, user.id, token, v.page, v.site, v.kind, v.src, thumb, now).run();
  return json(clientItem({ id, name: final, is_folder: 0, size: 0, mime: VLINK_MIME, created_at: now, updated_at: now, vl_token: token, vl_site: v.site, vl_page: v.page, vl_thumb: thumb }), 201);
}

/** Public side (no login; the item's random token is the key): the player page and the picture. */
export async function videoLinkPublic(req, env, path, h) {
  const m = path.match(/^\/api\/drive\/v\/([a-f0-9]{32})\/(player|thumb)$/);
  if (!m || req.method !== "GET") return null;
  const row = await env.DB.prepare("SELECT * FROM drive_video_links WHERE token = ?").bind(m[1]).first();
  if (!row) throw new h.HttpError(404, "Not found.", "drive_not_found");

  if (m[2] === "thumb") {
    const u = safeUrl(row.thumb);
    if (!u) throw new h.HttpError(404, "Not found.", "drive_not_found");
    const res = await fetch(u.href, { headers: { "User-Agent": UA }, cf: { cacheTtl: 86400, cacheEverything: true }, signal: AbortSignal.timeout(8000) }).catch(() => null);
    const type = res?.headers.get("Content-Type") || "";
    if (!res?.ok || !/^image\/(jpeg|png|webp|gif|avif)/i.test(type) || Number(res.headers.get("Content-Length") || 0) > THUMB_MAX) throw new h.HttpError(404, "Not found.", "drive_not_found");
    return new Response(res.body, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=86400", "Content-Security-Policy": "default-src 'none'; sandbox" } });
  }

  const ancestors = ["https://ranilix.com", "https://www.ranilix.com", ...String(env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter((s) => /^https?:\/\/[\w.:-]+$/.test(s))];
  const src = safeUrl(row.src)?.href;
  if (!src) throw new h.HttpError(404, "Not found.", "drive_not_found");
  const body = row.kind === "file"
    ? `<video src="${esc(src)}" controls autoplay playsinline referrerpolicy="no-referrer" preload="metadata"></video>`
    : `<iframe src="${esc(src)}" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Video</title>
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}video,iframe{display:block;width:100%;height:100%;border:0;background:#000}</style></head><body>${body}</body></html>`;
  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, max-age=300",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; frame-src https:; media-src https:; img-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors ${[...new Set(ancestors)].join(" ")}`,
  } });
}
