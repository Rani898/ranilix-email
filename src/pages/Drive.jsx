import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, Camera, Captions, Check, Play, LayoutGrid, List, MoreHorizontal, MoreVertical, Square, CheckSquare, ChevronLeft, CloudUpload, Copy, Download, ExternalLink, Eye, FileAudio,
  Ban, Clapperboard, Folder, FolderInput, MonitorPlay, FolderPlus, HardDrive, Image as ImageIcon, ImageOff, Link2, Loader2, Lock, LockOpen, Monitor, Inbox as InboxIcon, Pencil, RefreshCw, Search, Smartphone, Tablet, Trash2, Users, X,
} from "lucide-react";
import { API_URL, BRAND, DEMO_MODE } from "../config.js";
import Preferences from "../components/Preferences.jsx";
import UploadCourt from "../components/UploadCourt.jsx";
import { Button, Modal, Toggle } from "../components/ui.jsx";
import WatermarkedVideo from "../components/VideoWatermark.jsx";
import { endSession, getSession, useSessionVersion } from "../lib/session.js";
import { cueAt, makeCaptions, translateCaptions } from "../lib/captions.js";
import { useErrorText, useI18n } from "../lib/i18n.jsx";
import { formatBytes } from "../lib/validation.js";
import { previewKind, typeOf } from "../lib/fileTypes.js";
import { useVideoThumb } from "../lib/videoThumbs.js";
import {
  AuthError, captionsSupported, driveAddVideoLink, driveCaptions, driveCreateFolder, driveLock, driveUnlock, driveRemoveLock, forgetUnlock, isUnlocked, driveDelete, driveDownload, driveFolders, driveLink, driveLinks, driveList, driveMove, driveRemoveCover, driveRename, driveSetCover, driveShare, driveShareBlock, driveShareBlocks, driveShareReset, driveShareDecide, driveShareMode, driveShareRequests, driveShareUnblock, driveShareUrl, driveShareVisits, driveUpload,
} from "../lib/api.js";

/** A folder cover can be a server path (prefix the API host) or, in demo mode, a data URL. */
const coverSrc = (cover) => (cover ? (cover.startsWith("/") ? `${API_URL}${cover}` : cover) : null);

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function UsageBar({ used, quota }) {
  const { t } = useI18n();
  const pct = quota ? Math.min(100, (used / quota) * 100) : 100;
  const tone = pct >= 95 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-brand-600";
  return (
    <div className="rounded-2xl border border-slate-200 bg-surface p-4">
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="flex items-center gap-2 font-semibold text-slate-800"><HardDrive className="h-4 w-4 text-brand-600" aria-hidden="true" /> {t("drive.storage")}</span>
        <span className="tabular-nums text-slate-600"><bdi dir="ltr">{formatBytes(used)}</bdi> {t("drive.of")} <bdi dir="ltr">{formatBytes(quota)}</bdi></span>
      </div>
      <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t("drive.storage")}>
        <div className={`h-full rounded-full transition-all ${tone}`} style={{ width: `${Math.max(pct, used ? 1.5 : 0)}%` }} />
      </div>
      {pct >= 95 && <p className="mt-2 text-xs font-medium text-rose-600">{t("drive.almostFull")}</p>}
    </div>
  );
}

/* ---------- Dialogs ---------- */

function NameDialog({ title, initial = "", action, onSubmit, onClose }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const dot = initial.lastIndexOf(".");
    el.setSelectionRange(0, dot > 0 ? dot : initial.length);
  }, [initial]);
  const run = async (e) => {
    e?.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try { await onSubmit(name.trim()); } catch (err) { setError(errorText(err)); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("drive.cancel")}</Button><Button onClick={run} disabled={busy || !name.trim()}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{action}</Button></>}>
      <form onSubmit={run}>
        <label htmlFor="drive-name" className="block text-sm font-semibold text-slate-800">{t("drive.name")}</label>
        <input id="drive-name" ref={ref} dir="auto" value={name} maxLength={120} onChange={(e) => setName(e.target.value)}
          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </Modal>
  );
}

/* ---------- Video links: a video from another site, kept as a link ---------- */

const vlinkUrl = (item, part) => `${API_URL}/api/drive/v/${item.vlink.token}/${part}`;

function VideoLinkDialog({ onSubmit, onClose }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ok = /^(https?:\/\/)?[^\s.]+\.[^\s]{2,}/i.test(url.trim());
  const run = async (e) => {
    e?.preventDefault();
    if (!ok || busy) return;
    setBusy(true); setError("");
    try { await onSubmit(url.trim()); } catch (err) { setError(errorText(err)); setBusy(false); }
  };
  return (
    <Modal title={t("drive.vlink.title")} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("drive.cancel")}</Button><Button onClick={run} disabled={busy || !ok}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{busy ? t("drive.vlink.finding") : t("drive.vlink.add")}</Button></>}>
      <form onSubmit={run}>
        <p className="text-sm text-slate-600">{t("drive.vlink.text")}</p>
        <label htmlFor="drive-vlink" className="mt-4 block text-sm font-semibold text-slate-800">{t("drive.vlink.label")}</label>
        <input id="drive-vlink" autoFocus dir="ltr" type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…"
          className="mt-1.5 w-full rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100" />
        <p className="mt-2 text-xs text-slate-500">{t("drive.vlink.hint")}</p>
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </Modal>
  );
}

function VideoLinkPlayer({ item, onClose }) {
  const { t } = useI18n();
  const tall = /tiktok/i.test(item.vlink.site);
  return (
    <Modal title={item.name} onClose={onClose} wide
      footer={<>
        <a href={item.vlink.page} target="_blank" rel="noopener noreferrer" className="me-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"><ExternalLink className="h-4 w-4" /> {t("drive.vlink.original", { site: item.vlink.site })}</a>
        <Button variant="ghost" onClick={onClose}>{t("drive.close")}</Button>
      </>}>
      <div className={`mx-auto overflow-hidden rounded-xl bg-black ${tall ? "aspect-[9/16] max-h-[70vh]" : "aspect-video w-full"}`}>
        <iframe src={vlinkUrl(item, "player")} title={item.name} className="h-full w-full border-0"
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups allow-popups-to-escape-sandbox" />
      </div>
    </Modal>
  );
}

/** Folder password: set it (with confirmation), open the folder, or remove the lock. */
function LockDialog({ mode, name, onSubmit, onClose }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const setting = mode === "set";
  const ok = pw.length >= (setting ? 4 : 1) && (!setting || pw === pw2);
  const run = async (e) => {
    e?.preventDefault();
    if (!ok) { if (setting && pw !== pw2) setError(t("drive.lock.mismatch")); return; }
    setBusy(true); setError("");
    try { await onSubmit(pw); } catch (err) { setError(errorText(err)); setBusy(false); }
  };
  const field = "mt-1.5 w-full rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-slate-900 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100";
  return (
    <Modal title={t(`drive.lock.${mode}Title`)} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("drive.cancel")}</Button><Button variant={mode === "remove" ? "danger" : undefined} onClick={run} disabled={busy || !ok}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t(`drive.lock.${mode}Action`)}</Button></>}>
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-700"><Lock className="h-5 w-5" /></span>
        <p>{t(`drive.lock.${mode}Desc`, { name: <bdi key="n" className="font-semibold">{name}</bdi> })}</p>
      </div>
      <form onSubmit={run} className="mt-4 space-y-3">
        <div>
          <label htmlFor="lock-pw" className="block text-sm font-semibold text-slate-800">{t("drive.lock.password")}</label>
          <input id="lock-pw" type="password" autoFocus autoComplete={setting ? "new-password" : "current-password"} value={pw} onChange={(e) => setPw(e.target.value)} className={field} />
        </div>
        {setting && (
          <div>
            <label htmlFor="lock-pw2" className="block text-sm font-semibold text-slate-800">{t("drive.lock.again")}</label>
            <input id="lock-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} className={field} />
            <p className="mt-1.5 text-xs text-slate-500">{t("drive.lock.hint")}</p>
          </div>
        )}
        <button type="submit" hidden />
      </form>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </Modal>
  );
}

function MoveDialog({ items, onMove, onClose }) {
  const item = items[0];
  const { t } = useI18n();
  const errorText = useErrorText();
  const [folders, setFolders] = useState(null);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { driveFolders().then((r) => setFolders(r.folders)).catch((e) => setError(errorText(e))); }, [errorText]);
  // A folder can't move into itself or anything inside it.
  const tree = useMemo(() => {
    if (!folders) return [];
    const kids = new Map();
    for (const f of folders) kids.set(f.parent, [...(kids.get(f.parent) || []), f]);
    const out = [];
    const walk = (parent, depth) => {
      for (const f of (kids.get(parent) || []).sort((a, b) => a.name.localeCompare(b.name))) {
        if (items.some((it) => it.folder && it.id === f.id)) continue;
        out.push({ ...f, depth });
        walk(f.id, depth + 1);
      }
    };
    walk(null, 1);
    return out;
  }, [folders, items]);
  const run = async () => {
    setBusy(true);
    try { await onMove(target); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const Row = ({ id, name, depth }) => (
    <button type="button" onClick={() => setTarget(id)} aria-pressed={target === id}
      className={`flex w-full items-center gap-2 rounded-lg py-2 pe-3 text-start text-sm ${target === id ? "bg-brand-50 font-semibold text-brand-700" : "text-slate-700 hover:bg-slate-50"}`}
      style={{ paddingInlineStart: `${depth * 16 + 8}px` }}>
      {id ? <Folder className="h-4 w-4 shrink-0 text-amber-500" /> : <HardDrive className="h-4 w-4 shrink-0 text-brand-600" />}
      <span dir="auto" className="truncate">{name}</span>
    </button>
  );
  return (
    <Modal title={items.length > 1 ? t("drive.moveManyTitle", { n: items.length }) : t("drive.moveTitle", { name: item.name })} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("drive.cancel")}</Button><Button onClick={run} disabled={busy || !folders}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("drive.moveHere")}</Button></>}>
      {!folders ? <div className="grid place-items-center py-8 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div> : (
        <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 p-1">
          <Row id={null} name={t("drive.title")} depth={0} />
          {tree.map((f) => <Row key={f.id} id={f.id} name={f.name} depth={f.depth} />)}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </Modal>
  );
}

function ShareDialog({ item, onChange, onClose }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [it, setIt] = useState(item);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [blockRev, setBlockRev] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const bumpBlocks = () => setBlockRev((n) => n + 1);
  const link = it.shareToken ? driveShareUrl(it.shareToken) : "";
  const reset = async () => {
    setBusy(true);
    try { const next = await driveShareReset(it.id); setIt(next); onChange(next); setError(""); setConfirmReset(false); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const toggle = async (on) => {
    setBusy(true);
    try { const next = await driveShare(it.id, on); setIt(next); onChange(next); setError(""); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const setMode = async (allow) => {
    setBusy(true);
    try { const r = await driveShareMode(it.id, !allow); const next = { ...it, viewOnly: r.viewOnly }; setIt(next); onChange(next); setError(""); } catch (e) { setError(errorText(e)); }
    setBusy(false);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); } catch { /* visible anyway */ }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Modal title={t("drive.shareTitle", { name: it.name })} onClose={onClose} footer={<Button variant="ghost" onClick={onClose}>{t("drive.close")}</Button>}>
      <Toggle id="share-on" checked={!!it.shareToken} disabled={busy} onChange={toggle} label={t("drive.shareToggle")}
        description={t(it.viewOnly ? "drive.shareHintViewOnly" : it.folder ? "drive.shareHintFolder" : "drive.shareHint")} />
      {link && (
        <>
          <fieldset className="mt-4">
            <legend className="text-sm font-semibold text-slate-800">{t("drive.modeTitle")}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {[[true, Lock, "drive.modeView", "drive.modeViewHint"], [false, Download, "drive.modeDownload", "drive.modeDownloadHint"]].map(([vo, Icon, label, hint]) => {
                const on = !!it.viewOnly === vo;
                return (
                  <button key={label} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => !on && setMode(!vo)}
                    className={`flex items-start gap-3 rounded-xl border-2 p-3 text-start transition ${on ? "border-brand-600 bg-brand-50" : "border-slate-200 hover:border-slate-300"}`}>
                    <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ${on ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"}`}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-slate-900">{t(label)}</span>
                      <span className="mt-0.5 block text-xs leading-snug text-slate-500">{t(hint)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 p-1.5 ps-3">
            <input readOnly dir="ltr" value={link} aria-label={t("drive.shareLink")} onFocus={(e) => e.target.select()} className="min-w-0 flex-1 bg-transparent font-mono text-xs text-slate-700 focus:outline-none" />
            <Button onClick={copy}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? t("drive.copied") : t("drive.copy")}</Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 text-slate-600"><Download className="h-4 w-4" aria-hidden="true" /> {t("drive.downloads", { n: it.downloads || 0 })}</span>
            <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-brand-700 hover:underline">{t(it.folder ? "drive.openFolderPage" : "drive.openPage")} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /></a>
          </div>
          <button type="button" onClick={() => setConfirmReset(true)} disabled={busy}
            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-slate-500 hover:text-rose-600 disabled:opacity-50">
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> {t("drive.relink")}
          </button>
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500">{t(it.folder ? "drive.shareWhoFolder" : "drive.shareWho")}</p>
        </>
      )}
      {(it.viewOnly || it.requests > 0) && <ShareRequests id={it.id} onCount={(n) => { setIt((x) => ({ ...x, requests: n })); onChange({ ...it, requests: n }); }} />}
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
      {it.shareToken && <ShareBlocked id={it.id} rev={blockRev} onChange={bumpBlocks} />}
      {(it.shareToken || it.downloads > 0) && <ShareVisits id={it.id} rev={blockRev} onBlocked={bumpBlocks} />}
      {confirmReset && (
        <Modal title={t("drive.relink")} tone="danger" onClose={() => setConfirmReset(false)}
          footer={<>
            <Button variant="ghost" onClick={() => setConfirmReset(false)}>{t("drive.cancel")}</Button>
            <Button variant="danger" disabled={busy} onClick={reset}><RefreshCw className="h-4 w-4" />{t("drive.relinkDo")}</Button>
          </>}>
          {t("drive.relinkConfirm")}
        </Modal>
      )}
    </Modal>
  );
}

const DEVICE_ICON = { phone: Smartphone, tablet: Tablet, computer: Monitor };

/** People asking to download from a view-only link: approve or decline each one. */
function ShareRequests({ id, onCount }) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    driveShareRequests(id).then((d) => { setList(d.requests); setFailed(false); onCount?.(d.requests.filter((r) => r.status === "pending").length); }).catch(() => setFailed(true));
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const decide = async (r, status) => {
    setBusyId(r.id); setError("");
    try { await driveShareDecide(id, r.id, status); load(); } catch (e) { setError(errorText(e)); }
    setBusyId(null);
  };
  const region = useMemo(() => { try { return new Intl.DisplayNames([locale], { type: "region" }); } catch { return null; } }, [locale]);
  const when = (ts) => new Date(ts).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const badge = { pending: "bg-amber-100 text-amber-800", approved: "bg-emerald-100 text-emerald-800", denied: "bg-slate-100 text-slate-600" };
  return (
    <section className="mt-5 border-t border-slate-200 pt-4" aria-label={t("drive.requests.title")}>
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><InboxIcon className="h-4 w-4 text-brand-600" aria-hidden="true" /> {t("drive.requests.title")}</h3>
      {failed ? <p className="mt-2 text-sm text-rose-600">{t("drive.requests.failed")}</p>
        : !list ? <div className="grid place-items-center py-4 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
        : list.length === 0 ? <p className="mt-2 rounded-xl bg-slate-50 px-3 py-3 text-center text-sm text-slate-500">{t("drive.requests.none")}</p>
        : (
          <ul className="mt-3 max-h-64 space-y-2 overflow-y-auto">
            {list.map((r) => {
              const Icon = DEVICE_ICON[r.device] || Monitor;
              const place = [r.country && r.country !== "XX" ? (region?.of(r.country) || r.country) : "", r.city].filter(Boolean).join(", ");
              return (
                <li key={r.id} className={`rounded-xl border px-3 py-2.5 ${r.status === "pending" ? "border-amber-200 bg-amber-50/50" : "border-slate-200"}`}>
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700"><Icon className="h-4 w-4" aria-hidden="true" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                        <bdi>{r.name}</bdi>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge[r.status]}`}>{t(`drive.requests.${r.status}`)}</span>
                      </p>
                      {r.email && <p className="text-xs text-slate-600"><bdi dir="ltr">{r.email}</bdi></p>}
                      {r.note && <p className="mt-1 whitespace-pre-wrap rounded-lg bg-surface px-2 py-1 text-xs text-slate-700"><bdi>{r.note}</bdi></p>}
                      <p className="mt-1 text-[11px] text-slate-500">
                        {when(r.at)} · {t(`drive.visits.device.${r.device || "computer"}`)}{[r.os, r.browser].filter(Boolean).length ? <> · <bdi dir="ltr">{[r.os, r.browser].filter(Boolean).join(" · ")}</bdi></> : null}{place && <> · {place}</>}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex justify-end gap-2">
                    {r.status !== "approved" && <Button className="!px-3 !py-1.5 text-xs" disabled={busyId === r.id} onClick={() => decide(r, "approved")}><Check className="h-3.5 w-3.5" />{t("drive.requests.approve")}</Button>}
                    {r.status === "pending" && <Button variant="ghost" className="!px-3 !py-1.5 text-xs" disabled={busyId === r.id} onClick={() => decide(r, "denied")}>{t("drive.requests.deny")}</Button>}
                    {r.status === "approved" && <Button variant="ghost" className="!px-3 !py-1.5 text-xs" disabled={busyId === r.id} onClick={() => decide(r, "denied")}>{t("drive.requests.revoke")}</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{t("drive.requests.hint")}</p>
    </section>
  );
}

/** Who opened the link: when, on what kind of device, from roughly where. */
function ShareVisits({ id, rev = 0, onBlocked }) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // the visit awaiting a "block" confirmation
  const [blocking, setBlocking] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    setBusy(true);
    driveShareVisits(id).then((d) => { setData(d); setFailed(false); }).catch(() => setFailed(true)).finally(() => setBusy(false));
  }, [id]);
  useEffect(() => { load(); }, [load, rev]);
  const doBlock = async () => {
    if (!confirm) return;
    setBlocking(true); setError("");
    try { await driveShareBlock(id, confirm.ref, t("drive.visits.visitor", { n: confirm.visitor })); setConfirm(null); onBlocked?.(); load(); }
    catch (e) { setError(errorText(e)); }
    setBlocking(false);
  };
  const region = useMemo(() => { try { return new Intl.DisplayNames([locale], { type: "region" }); } catch { return null; } }, [locale]);
  const place = (v) => [v.country && v.country !== "XX" && v.country !== "T1" ? (region?.of(v.country) || v.country) : "", v.city].filter(Boolean).join(", ");
  const when = (ts) => new Date(ts).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const action = (v) => v.kind === "open" ? t("drive.visits.open") : t(v.kind === "view" ? "drive.visits.view" : "drive.visits.download", { name: v.item || "" });
  const stats = data && [["people", data.summary.people], ["opens", data.summary.opens], ["views", data.summary.views], ["downloads", data.summary.downloads]];
  return (
    <section className="mt-5 border-t border-slate-200 pt-4" aria-label={t("drive.visits.title")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Users className="h-4 w-4 text-brand-600" aria-hidden="true" /> {t("drive.visits.title")}</h3>
        <button type="button" onClick={load} disabled={busy} aria-label={t("drive.visits.refresh")} title={t("drive.visits.refresh")}
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} aria-hidden="true" />
        </button>
      </div>
      {failed ? <p className="mt-2 text-sm text-rose-600">{t("drive.visits.failed")}</p>
        : !data ? <div className="grid place-items-center py-6 text-slate-400"><Loader2 className="h-5 w-5 animate-spin" /></div>
        : (
          <>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {stats.map(([k, n]) => (
                <div key={k} className="rounded-xl bg-slate-50 px-2 py-2 text-center">
                  <div className="text-lg font-extrabold tabular-nums text-slate-900">{n}</div>
                  <div className="text-[11px] leading-tight text-slate-500">{t(`drive.visits.${k}`)}</div>
                </div>
              ))}
            </div>
            {data.visits.length === 0 ? <p className="mt-3 rounded-xl bg-slate-50 px-3 py-4 text-center text-sm text-slate-500">{t("drive.visits.none")}</p> : (
              <ul className="mt-3 max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {data.visits.map((v, i) => {
                  const Icon = DEVICE_ICON[v.device] || Monitor;
                  return (
                    <li key={i} className="flex items-start gap-3 px-3 py-2.5">
                      <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700" title={t(`drive.visits.device.${v.device || "computer"}`)}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-slate-900"><bdi>{action(v)}</bdi></p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          <span className="font-semibold text-slate-600">{t("drive.visits.visitor", { n: v.visitor })}</span>
                          {" · "}{t(`drive.visits.device.${v.device || "computer"}`)}{[v.os, v.browser].filter(Boolean).length ? <> · <bdi dir="ltr">{[v.os, v.browser].filter(Boolean).join(" · ")}</bdi></> : null}
                          {place(v) && <> · {place(v)}</>}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <time dateTime={new Date(v.at).toISOString()} className="text-xs tabular-nums text-slate-500">{when(v.at)}</time>
                        {v.ref && (v.blocked
                          ? <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700"><Ban className="h-3 w-3" aria-hidden="true" />{t("drive.visits.blockedChip")}</span>
                          : <button type="button" onClick={() => setConfirm(v)} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Ban className="h-3 w-3" aria-hidden="true" />{t("drive.visits.block")}</button>)}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{t("drive.visits.privacy")}</p>
            {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
          </>
        )}
      {confirm && (
        <Modal title={t("drive.visits.block")} tone="danger" onClose={() => setConfirm(null)}
          footer={<>
            <Button variant="ghost" onClick={() => setConfirm(null)}>{t("drive.cancel")}</Button>
            <Button variant="danger" disabled={blocking} onClick={doBlock}><Ban className="h-4 w-4" />{t("drive.visits.block")}</Button>
          </>}>
          {t("drive.visits.blockConfirm", { who: t("drive.visits.visitor", { n: confirm.visitor }) })}
        </Modal>
      )}
    </section>
  );
}

/** People the owner blocked, and any appeal they sent. Shows nothing until someone is blocked. */
function ShareBlocked({ id, rev = 0, onChange }) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const [list, setList] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    driveShareBlocks(id).then((d) => { setList(d.blocks); setFailed(false); }).catch(() => setFailed(true));
  }, [id]);
  useEffect(() => { load(); }, [load, rev]);
  const unblock = async (b) => {
    setBusyId(b.id); setError("");
    try { await driveShareUnblock(id, b.id); onChange?.(); load(); } catch (e) { setError(errorText(e)); }
    setBusyId(null);
  };
  const when = (ts) => new Date(ts).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  if (!failed && (!list || list.length === 0)) return null;
  return (
    <section className="mt-5 border-t border-slate-200 pt-4" aria-label={t("drive.blocks.title")}>
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Ban className="h-4 w-4 text-rose-600" aria-hidden="true" /> {t("drive.blocks.title")}</h3>
      {failed ? <p className="mt-2 text-sm text-rose-600">{t("drive.blocks.failed")}</p> : (
        <ul className="mt-3 space-y-2">
          {list.map((b) => (
            <li key={b.id} className={`rounded-xl border px-3 py-2.5 ${b.status === "appealed" ? "border-amber-200 bg-amber-50/60" : "border-slate-200"}`}>
              <div className="flex items-start gap-3">
                <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600"><Ban className="h-4 w-4" aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900">
                    <bdi>{b.label || t("drive.blocks.title")}</bdi>
                    {b.status === "appealed" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">{t("drive.blocks.appealed")}</span>}
                  </p>
                  {b.appealName && <p className="text-xs text-slate-600"><bdi>{b.appealName}</bdi></p>}
                  {b.appealNote && <p className="mt-1 whitespace-pre-wrap rounded-lg bg-surface px-2 py-1 text-xs text-slate-700"><bdi>{b.appealNote}</bdi></p>}
                  <p className="mt-1 text-[11px] text-slate-500">{when(b.appealAt || b.at)}</p>
                </div>
                <Button variant="ghost" className="!px-3 !py-1.5 text-xs" disabled={busyId === b.id} onClick={() => unblock(b)}>{t("drive.blocks.unblock")}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
      <p className="mt-2 text-[11px] leading-relaxed text-slate-400">{t("drive.blocks.hint")}</p>
    </section>
  );
}

/** Subtitles under a Drive video/audio: make them once (Whisper on the server), translate, pick a language. */
function CaptionsBar({ item, url, tracks, setTracks, lang, setLang }) {
  const { t, lang: uiLang } = useI18n();
  const errorText = useErrorText();
  const c = (k, vars) => t(`drive.captions.${k}`, vars);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const progress = (p) => setBusy(p);
  const run = async (fn) => { setError(""); try { await fn(); } catch (e) { setError(errorText(e)); } setBusy(null); };
  const create = () => run(async () => {
    const orig = await makeCaptions(item, url, progress);
    setTracks((x) => ({ ...x, orig }));
    setLang("orig");
  });
  const translate = (target) => run(async () => {
    const tr = await translateCaptions(item, tracks.orig.cues, target, progress);
    setTracks((x) => ({ ...x, [target]: tr }));
    setLang(target);
  });
  const want = uiLang === "he" ? "he" : "en";
  const status = busy && (busy.step === "transcribe" ? c("transcribing", { done: busy.done + 1, total: busy.total })
    : busy.step === "translate" ? c("translating", { pct: Math.round((busy.done / Math.max(1, busy.total)) * 100) }) : c(busy.step));
  const chip = (k, label) => (
    <button key={k} type="button" onClick={() => setLang(k)} className={`rounded-full px-3 py-1 text-xs font-semibold ${lang === k ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{label}</button>
  );
  return (
    <div className="mt-3 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Captions className="h-4 w-4 text-slate-500" aria-hidden="true" />
        <span className="text-sm font-semibold text-slate-800">{c("title")}</span>
        {tracks === null ? <Loader2 className="h-4 w-4 animate-spin text-slate-400" /> : busy ? (
          <span className="inline-flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" /> {status}</span>
        ) : !tracks.orig ? (
          <Button variant="ghost" onClick={create}>{c("create")}</Button>
        ) : (
          <>
            {chip("off", c("off"))}
            {chip("orig", c("orig"))}
            {["he", "en"].map((k) => (tracks[k] ? chip(k, c(k)) : null))}
            {!tracks[want] && <button type="button" onClick={() => translate(want)} className="rounded-full border border-dashed border-brand-300 px-3 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50">{c(`translate_${want}`)}</button>}
            {!tracks[want === "he" ? "en" : "he"] && <button type="button" onClick={() => translate(want === "he" ? "en" : "he")} className="rounded-full border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">{c(`translate_${want === "he" ? "en" : "he"}`)}</button>}
          </>
        )}
      </div>
      {!tracks?.orig && !busy && tracks !== null && <p className="mt-1.5 text-xs text-slate-500">{c("hint")}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
    </div>
  );
}

function PreviewDialog({ item, onClose, onDownload }) {
  const { t } = useI18n();
  const kind = previewKind(item);
  const [url, setUrl] = useState(null);
  const [failed, setFailed] = useState(false);
  const [unplayable, setUnplayable] = useState(false);
  useEffect(() => {
    let u;
    let cancelled = false;
    if (kind === "image") {
      driveDownload(item.id, true)
        .then((b) => { u = URL.createObjectURL(b); if (!cancelled) setUrl(u); })
        .catch(() => setFailed(true));
    } else {
      // Videos and music stream from a short-lived link: they start playing right away, any size.
      driveLink(item.id, true).then((l) => { if (!cancelled) setUrl(l); }).catch(() => setFailed(true));
    }
    return () => { cancelled = true; if (u) URL.revokeObjectURL(u); };
  }, [item, kind]);
  const msg = failed ? t("drive.previewFailed") : unplayable ? t("drive.cantPlay") : "";
  // Subtitles: saved tracks for this file, the chosen one, and the playback time to show the right line.
  const media = kind === "video" || kind === "audio";
  const [tracks, setTracks] = useState(null);
  const [capLang, setCapLang] = useState("off");
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!media || !captionsSupported()) return;
    driveCaptions(item.id).then((r) => { setTracks(r.tracks || {}); const k = Object.keys(r.tracks || {}); if (k.length) setCapLang(k.includes(document.documentElement.lang === "he" ? "he" : "en") ? (document.documentElement.lang === "he" ? "he" : "en") : "orig"); }).catch(() => setTracks({}));
  }, [item.id, media]);
  const caption = capLang !== "off" ? cueAt(tracks?.[capLang]?.cues, time) : "";
  return (
    <Modal title={item.name} onClose={onClose} wide={kind !== "audio"}
      footer={<><Button variant="ghost" onClick={onClose}>{t("drive.close")}</Button><Button onClick={onDownload}><Download className="h-4 w-4" /> {t("drive.download")}</Button></>}>
      <div className={`grid min-h-48 place-items-center overflow-hidden rounded-xl ${kind === "video" ? "bg-black" : "bg-slate-100"}`}>
        {msg ? <p className={`p-6 text-center text-sm ${kind === "video" ? "text-white/80" : "text-slate-500"}`}>{msg}</p>
          : !url ? <div className="flex flex-col items-center gap-2 p-6"><Loader2 className={`h-6 w-6 animate-spin ${kind === "video" ? "text-white/60" : "text-slate-400"}`} />{kind !== "image" && <span className={`text-xs ${kind === "video" ? "text-white/60" : "text-slate-500"}`}>{t("drive.loadingMedia")}</span>}</div>
          : kind === "video" ? (
            <WatermarkedVideo src={url} controls autoPlay playsInline caption={caption} onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onError={() => setUnplayable(true)} className="max-h-[65vh] w-full bg-black" aria-label={item.name}>
              {t("drive.cantPlay")}
            </WatermarkedVideo>
          ) : kind === "audio" ? (
            <div className="flex w-full flex-col items-center gap-4 p-6">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-sky-50 text-sky-600"><FileAudio className="h-8 w-8" aria-hidden="true" /></span>
              <audio src={url} controls autoPlay onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)} onError={() => setUnplayable(true)} className="w-full" aria-label={item.name} />
              {caption && <p dir="auto" className="min-h-6 text-center text-base font-semibold text-slate-800 [unicode-bidi:plaintext]">{caption}</p>}
            </div>
          ) : <img src={url} alt={item.name} className="max-h-[60vh] w-auto object-contain" />}
      </div>
      {media && url && !msg && captionsSupported() && <CaptionsBar item={item} url={url} tracks={tracks} setTracks={setTracks} lang={capLang} setLang={setCapLang} />}
    </Modal>
  );
}

/* ---------- Page ---------- */

export default function DrivePage() {
  useSessionVersion();
  const email = getSession()?.email;
  if (!email) return <Navigate to="/login" replace />;
  return <Drive key={email} email={email} />;
}

function Drive({ email }) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const folder = params.get("folder") || null;
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [dialog, setDialog] = useState(null); // { kind, item }
  const [uploads, setUploads] = useState([]); // { key, name, size, progress, error, done }
  const [dragging, setDragging] = useState(false);
  const [view, setViewState] = useState(readView);
  const [thumbs, setThumbs] = useState({}); // id -> short-lived url for the gallery
  const [selected, setSelected] = useState(() => new Set());
  const toggleSelect = (id) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  useEffect(() => { setSelected(new Set()); }, [folder, view]);
  const setView = (v) => { setViewState(v); try { localStorage.setItem(VIEW_KEY, v); } catch { /* ignore */ } };
  const [toast, setToast] = useState("");
  const fileInput = useRef(null);
  const cameraInput = useRef(null);
  const dragDepth = useRef(0);

  const onAuth = useCallback(() => { endSession(email); navigate("/login", { replace: true }); }, [email, navigate]);

  // Leaving the page stops an upload half way: ask first.
  const uploading = uploads.some((u) => !u.done);
  useEffect(() => {
    if (!uploading) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);
  const handle = useCallback((e) => {
    if (e instanceof AuthError) return onAuth();
    // A locked folder (this one or one above it): ask for its password instead of showing an error.
    if (e?.code === "drive_locked") return setDialog({ kind: "unlock", item: { id: e.params?.folder, name: e.params?.name } });
    setError(errorText(e));
  }, [onAuth, errorText]);

  const load = useCallback(async () => {
    try { setData(await driveList(folder)); setError(""); } catch (e) { handle(e); }
  }, [folder, handle]);
  useEffect(() => { setData(null); load(); }, [load]);

  useEffect(() => {
    const original = document.title;
    document.title = `${t("drive.title")} · ${BRAND.short}`;
    return () => { document.title = original; };
  }, [t]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(""), 3000); return () => clearTimeout(timer); }, [toast]);

  const openFolder = (id) => { setFilter(""); setParams(id ? { folder: id } : {}); };

  const uploadFiles = async (files, onQueued) => {
    const list = [...files];
    if (!list.length) return;
    const queued = list.map((f) => ({ key: `${Date.now()}-${Math.random()}`, name: f.name, size: f.size, progress: 0, error: "", done: false, started: false, speed: 0, eta: null, file: f }));
    onQueued?.(queued.map((q) => q.key));
    setUploads((u) => [...u.filter((x) => !x.done || x.error), ...queued]);
    for (const q of queued) {
      // Speed = bytes sent over the last few seconds; updates the panel about 4 times a second.
      const samples = [{ t: performance.now(), b: 0 }];
      let lastPaint = 0;
      const onProgress = (p) => {
        const now = performance.now();
        const sent = p * q.size;
        samples.push({ t: now, b: sent });
        while (samples.length > 2 && now - samples[0].t > 5000) samples.shift();
        if (now - lastPaint < 250 && p < 1) return;
        lastPaint = now;
        const first = samples[0];
        const secs = (now - first.t) / 1000;
        const speed = secs > 0.3 ? (sent - first.b) / secs : 0;
        const eta = speed > 0 ? (q.size - sent) / speed : null;
        setUploads((u) => u.map((x) => (x.key === q.key ? { ...x, progress: p, speed, eta } : x)));
      };
      setUploads((u) => u.map((x) => (x.key === q.key ? { ...x, started: true } : x)));
      try {
        await driveUpload(q.file, folder, onProgress);
        setUploads((u) => u.map((x) => (x.key === q.key ? { ...x, progress: 1, done: true, speed: 0, eta: null } : x)));
      } catch (e) {
        if (e instanceof AuthError) return onAuth();
        setUploads((u) => u.map((x) => (x.key === q.key ? { ...x, error: errorText(e), done: true } : x)));
      }
    }
    load();
    setTimeout(() => setUploads((u) => u.filter((x) => x.error)), 2500);
  };

  // New files go to the "basketball" upload window (or straight up when motion is turned down).
  const [court, setCourt] = useState(null);
  const courtOpen = useRef(false);
  courtOpen.current = !!court;
  const openUpload = (files) => {
    const list = [...(files || [])];
    if (!list.length) return;
    setCourt({ files: list, id: Date.now() });
  };
  // Photo straight from the phone camera: give it a readable name (iPhone calls every shot "image.jpg") and upload it right away.
  const onCameraPhoto = async (e) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    // iPhone Safari: a camera photo becomes unreadable once the input is cleared, and the upload then fails as
    // "can't reach the server". Copy the bytes into memory first, then clear the input.
    let bytes;
    try { bytes = await file.arrayBuffer(); } catch { bytes = null; }
    input.value = "";
    if (!bytes) { setError(t("drive.photoFailed")); return; }
    const d = new Date(), z = (n) => String(n).padStart(2, "0");
    const type = file.type || "image/jpeg";
    const ext = (type.split("/")[1] || "jpg").replace("jpeg", "jpg").replace(/[^a-z0-9]/g, "") || "jpg";
    const name = `${t("drive.photoName")}-${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.${ext}`;
    uploadFiles([new File([bytes], name, { type, lastModified: d.getTime() })]);
  };
  const shootUpload = (file) => { let key = null; uploadFiles([file], (keys) => { key = keys[0]; }); return key; };

  const download = async (item) => {
    try {
      if (DEMO_MODE) return saveBlob(await driveDownload(item.id), item.name);
      // A direct link: the browser downloads it itself (with its own progress bar), so big files work too.
      const a = document.createElement("a");
      a.href = await driveLink(item.id);
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) { handle(e); }
  };
  const open = async (item) => {
    if (item.folder) return openFolder(item.id);
    if (item.vlink) return setDialog({ kind: "vlink", item });
    if (previewKind(item)) return setDialog({ kind: "preview", item });
    download(item);
  };

  // Folder cover: pick an image/GIF with a hidden file input, upload it, then refresh.
  const coverInput = useRef(null);
  const coverTarget = useRef(null);
  const pickCover = (id) => { coverTarget.current = id; coverInput.current?.click(); };
  const onCoverFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const id = coverTarget.current;
    if (!file || !id) return;
    try { await driveSetCover(id, file); load(); } catch (err) { handle(err); }
  };
  const removeCover = async (id) => { try { await driveRemoveCover(id); load(); } catch (e) { handle(e); } };

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (data?.items || []).filter((i) => !q || i.name.toLowerCase().includes(q));
  }, [data, filter]);

  // Gallery views: ask for picture/video links in one go (only the ones we don't have yet).
  useEffect(() => {
    if (view === "list") return;
    const need = visible.filter((i) => (previewKind(i) === "image" || previewKind(i) === "video") && !thumbs[i.id]).map((i) => i.id);
    if (!need.length) return;
    let cancelled = false;
    driveLinks(need).then((l) => { if (!cancelled) setThumbs((prev) => ({ ...prev, ...l })); }).catch(() => {});
    return () => { cancelled = true; };
  }, [view, visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const actionsFor = (item) => item.vlink ? [
    { label: t("drive.play"), icon: Play, onClick: () => open(item) },
    { label: t("drive.vlink.original", { site: item.vlink.site }), icon: ExternalLink, onClick: () => window.open(item.vlink.page, "_blank", "noopener,noreferrer") },
    { label: t("drive.rename"), icon: Pencil, onClick: () => setDialog({ kind: "rename", item }) },
    { label: t("drive.move"), icon: FolderInput, onClick: () => setDialog({ kind: "move", item }) },
    { label: t("drive.delete"), icon: Trash2, danger: true, onClick: () => setDialog({ kind: "delete", item }) },
  ] : [
    ...(previewKind(item) ? [{ label: previewKind(item) === "image" ? t("drive.view") : t("drive.play"), icon: previewKind(item) === "image" ? Eye : Play, onClick: () => open(item) }] : []),
    ...(item.folder ? [] : [{ label: t("drive.download"), icon: Download, onClick: () => download(item) }]),
    ...(item.folder ? [
      { label: item.cover ? t("drive.changeCover") : t("drive.setCover"), icon: ImageIcon, onClick: () => pickCover(item.id) },
      ...(item.cover ? [{ label: t("drive.removeCover"), icon: ImageOff, onClick: () => removeCover(item.id) }] : []),
      ...(!item.locked ? [{ label: t("drive.lock.set"), icon: Lock, onClick: () => setDialog({ kind: "lockSet", item }) }]
        : [
          ...(isUnlocked(item.id) ? [{ label: t("drive.lock.now"), icon: Lock, onClick: () => { forgetUnlock(item.id); setToast(t("drive.lock.lockedToast")); load(); } }] : []),
          { label: t("drive.lock.remove"), icon: LockOpen, onClick: () => setDialog({ kind: "lockRemove", item }) },
        ]),
    ] : []),
    { label: t("drive.share"), icon: Link2, onClick: () => setDialog({ kind: "share", item }) },
    { label: t("drive.rename"), icon: Pencil, onClick: () => setDialog({ kind: "rename", item }) },
    { label: t("drive.move"), icon: FolderInput, onClick: () => setDialog({ kind: "move", item }) },
    { label: t("drive.delete"), icon: Trash2, danger: true, onClick: () => setDialog({ kind: "delete", item }) },
  ];

  const dateFmt = (ts) => new Date(ts).toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
  const close = () => setDialog(null);
  const after = (msg) => { close(); load(); if (msg) setToast(msg); };

  const dropHandlers = {
    onDragEnter: (e) => { if (![...(e.dataTransfer?.types || [])].includes("Files")) return; e.preventDefault(); dragDepth.current++; setDragging(true); },
    onDragOver: (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) e.preventDefault(); },
    onDragLeave: () => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); },
    onDrop: (e) => { e.preventDefault(); dragDepth.current = 0; setDragging(false); if (!courtOpen.current) openUpload(e.dataTransfer.files); },
  };

  return (
    <div className="min-h-dvh bg-slate-50" {...dropHandlers}>
      <input ref={coverInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" className="hidden" onChange={onCoverFile} />
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/inbox" className="inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {t("drive.back")}
          </Link>
          <Preferences compact />
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">{t("drive.title")}</h1>
            <p className="mt-1 text-slate-500">{t("drive.subtitle")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setDialog({ kind: "folder" })} disabled={!data}><FolderPlus className="h-4 w-4" /> {t("drive.newFolder")}</Button>
            <Button variant="ghost" onClick={() => setDialog({ kind: "addVlink" })} disabled={!data}><Clapperboard className="h-4 w-4" /> {t("drive.vlink.button")}</Button>
            <Button onClick={() => fileInput.current?.click()} disabled={!data}><CloudUpload className="h-4 w-4" /> {t("drive.upload")}</Button>
            <input ref={fileInput} type="file" multiple hidden onChange={(e) => { openUpload(e.target.files); e.target.value = ""; }} />
            {/* Phones and tablets only: opens the camera directly. */}
            <span className="hidden [@media(pointer:coarse)]:contents">
              <Button variant="ghost" onClick={() => cameraInput.current?.click()} disabled={!data}><Camera className="h-4 w-4" /> {t("drive.takePhoto")}</Button>
            </span>
            <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={onCameraPhoto} />
          </div>
        </div>

        {data && <UsageBar used={data.used} quota={data.quota} />}

        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}

        <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
            <nav aria-label={t("drive.path")} className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
              <button type="button" onClick={() => openFolder(null)} className={`rounded-lg px-2 py-1 font-semibold ${folder ? "text-slate-600 hover:bg-slate-100" : "text-slate-900"}`}>{t("drive.title")}</button>
              {(data?.path || []).map((p, i, arr) => (
                <span key={p.id} className="flex min-w-0 items-center gap-1">
                  <ChevronLeft className="h-4 w-4 shrink-0 text-slate-400 ltr:rotate-180" aria-hidden="true" />
                  <button type="button" onClick={() => openFolder(p.id)} aria-current={i === arr.length - 1 ? "page" : undefined}
                    className={`max-w-[12rem] truncate rounded-lg px-2 py-1 font-semibold ${i === arr.length - 1 ? "text-slate-900" : "text-slate-600 hover:bg-slate-100"}`}><bdi>{p.name}</bdi></button>
                </span>
              ))}
            </nav>
            <div className="flex w-full items-center gap-2 sm:w-auto">
            <div role="group" aria-label={t("drive.viewMode")} className="inline-flex shrink-0 rounded-xl bg-slate-100 p-1">
              {[["list", List], ["grid", LayoutGrid], ["large", Square]].map(([v, I]) => (
                <button key={v} type="button" onClick={() => setView(v)} aria-pressed={view === v} title={t(`drive.views.${v}`)} aria-label={t(`drive.views.${v}`)}
                  className={`grid h-8 w-9 place-items-center rounded-lg transition ${view === v ? "bg-surface text-brand-700 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>
                  <I className="h-4 w-4" />
                </button>
              ))}
            </div>
            <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-slate-100 px-3 sm:w-60 sm:flex-none">
              <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("drive.search")} aria-label={t("drive.search")}
                className="w-full bg-transparent py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none" />
            </label>
            </div>
          </div>

          {!data ? (
            <div className="grid place-items-center py-24 text-slate-400"><Loader2 className="h-7 w-7 animate-spin" /></div>
          ) : visible.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <span className="grid h-16 w-16 place-items-center rounded-2xl bg-brand-50 text-brand-600"><CloudUpload className="h-8 w-8" /></span>
              <p className="mt-4 font-semibold text-slate-800">{filter ? t("drive.noMatch") : folder ? t("drive.emptyFolder") : t("drive.empty")}</p>
              {!filter && <p className="mt-1 text-sm text-slate-500">{t("drive.emptyHint", { max: formatBytes(data.maxFile) })}</p>}
              {!filter && <Button className="mt-5" onClick={() => fileInput.current?.click()}><CloudUpload className="h-4 w-4" /> {t("drive.upload")}</Button>}
            </div>
          ) : (
            view !== "list" ? (
              <>
              {selected.size > 0 && (() => {
                const items = visible.filter((i) => selected.has(i.id));
                const files = items.filter((i) => !i.folder);
                return (
                  <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 border-b border-brand-200 bg-brand-50 px-4 py-2.5">
                    <button type="button" onClick={() => setSelected(new Set())} className="grid h-8 w-8 place-items-center rounded-full text-brand-700 hover:bg-brand-100" aria-label={t("drive.clearSel")}><X className="h-4 w-4" /></button>
                    <span className="me-auto text-sm font-bold text-brand-800">{t("drive.selectedN", { n: items.length })}</span>
                    {items.length < visible.length && <Button variant="ghost" onClick={() => setSelected(new Set(visible.map((i) => i.id)))}><CheckSquare className="h-4 w-4" /> {t("drive.selectAll")}</Button>}
                    {files.length > 0 && <Button variant="ghost" onClick={async () => { for (const f of files) { await download(f); await new Promise((r) => setTimeout(r, 500)); } }}><Download className="h-4 w-4" /> {t("drive.download")}</Button>}
                    <Button variant="ghost" onClick={() => setDialog({ kind: "move", items })}><FolderInput className="h-4 w-4" /> {t("drive.move")}</Button>
                    <Button variant="danger" onClick={() => setDialog({ kind: "delete", items })}><Trash2 className="h-4 w-4" /> {t("drive.delete")}</Button>
                  </div>
                );
              })()}
              <ul className={`grid gap-x-4 gap-y-5 p-4 sm:p-5 ${view === "large" ? "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3" : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5"}`}>
                {visible.map((item) => (
                  <Tile key={item.id} item={item} thumb={thumbs[item.id]} large={view === "large"} onOpen={() => open(item)} actions={actionsFor(item)}
                    meta={`${item.name}\n${item.folder ? t("drive.folder") : item.vlink ? item.vlink.site : formatBytes(item.size)} · ${dateFmt(item.updatedAt)}`}
                    selected={selected.has(item.id)} selecting={selected.size > 0} onToggleSelect={() => toggleSelect(item.id)} />
                ))}
              </ul>
              </>
            ) : (
            <ul className="divide-y divide-slate-100">
              {visible.map((item) => {
                const { Icon, tone } = typeOf(item);
                return (
                  <li key={item.id} className="group flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50">
                    <button type="button" onClick={() => open(item)} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300">
                      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-start text-sm font-semibold text-slate-900"><bdi>{item.name}</bdi></span>
                        <span className="flex items-center gap-2 text-xs text-slate-500">
                          {item.folder ? t("drive.folder") : item.vlink ? <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-1.5 py-0.5 font-semibold text-rose-700"><MonitorPlay className="h-3 w-3" /> {item.vlink.site}</span> : <bdi dir="ltr">{formatBytes(item.size)}</bdi>}
                          <span aria-hidden="true">·</span>{dateFmt(item.updatedAt)}
                          {item.locked && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700"><Lock className="h-3 w-3" /> {t("drive.lock.chip")}</span>}
                          {item.shared && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700"><Link2 className="h-3 w-3" /> {t("drive.sharedChip")}{item.downloads > 0 && <> · {t("drive.downloadsShort", { n: item.downloads })}</>}</span>}
                          {item.shared && item.viewOnly && <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-600"><Lock className="h-3 w-3" /> {t("drive.viewOnlyChip")}</span>}
                          {item.requests > 0 && <button type="button" onClick={() => setDialog({ kind: "share", item })} className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800 hover:bg-amber-200"><InboxIcon className="h-3 w-3" /> {t("drive.requestsChip", { n: item.requests })}</button>}
                        </span>
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5 sm:opacity-0 sm:transition sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                      {(previewKind(item) || item.vlink) && <IconBtn label={previewKind(item) === "image" ? t("drive.view") : t("drive.play")} icon={previewKind(item) === "image" ? Eye : Play} onClick={() => open(item)} className="max-sm:hidden" />}
                      {!item.folder && !item.vlink && <IconBtn label={t("drive.download")} icon={Download} onClick={() => download(item)} />}
                      {!item.vlink && <IconBtn label={t("drive.share")} icon={Link2} onClick={() => setDialog({ kind: "share", item })} />}
                      {item.vlink && <IconBtn label={t("drive.vlink.original", { site: item.vlink.site })} icon={ExternalLink} onClick={() => window.open(item.vlink.page, "_blank", "noopener,noreferrer")} />}
                      <IconBtn label={t("drive.rename")} icon={Pencil} onClick={() => setDialog({ kind: "rename", item })} className="max-sm:hidden" />
                      <IconBtn label={t("drive.move")} icon={FolderInput} onClick={() => setDialog({ kind: "move", item })} className="max-sm:hidden" />
                      {item.folder
                        ? <ItemMenu item={item} actions={actionsFor(item)} />
                        : <IconBtn label={t("drive.delete")} icon={Trash2} danger onClick={() => setDialog({ kind: "delete", item })} />}
                    </div>
                  </li>
                );
              })}
            </ul>
            )
          )}

          {dragging && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl border-2 border-dashed border-brand-500 bg-brand-50/90">
              <p className="flex items-center gap-2 text-lg font-bold text-brand-700"><CloudUpload className="h-6 w-6" /> {t("drive.dropHere")}</p>
            </div>
          )}
        </section>

        {data && <p className="text-center text-xs text-slate-500">{t("drive.dragHint", { max: formatBytes(data.maxFile) })}</p>}
      </main>

      {court && (
        <UploadCourt key={court.id} files={court.files} uploads={uploads} onShoot={shootUpload}
          onUploadAll={(files) => uploadFiles(files)} onClose={() => setCourt(null)} />
      )}

      {uploads.length > 0 && !court && (
        <div className="fixed bottom-5 left-5 z-40 w-[min(24rem,calc(100vw-2.5rem))] overflow-hidden rounded-2xl border border-slate-200 bg-surface shadow-xl">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5">
            <p className="text-sm font-bold text-slate-900">{t("drive.uploads", { done: uploads.filter((u) => u.done && !u.error).length, n: uploads.length })}</p>
            <button type="button" onClick={() => setUploads([])} className="rounded-lg p-1 text-slate-500 hover:bg-slate-100" aria-label={t("drive.close")}><X className="h-4 w-4" /></button>
          </div>
          <ul className="max-h-60 divide-y divide-slate-100 overflow-y-auto">
            {uploads.map((u) => (
              <li key={u.key} className="px-4 py-2.5">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate font-medium text-slate-800"><bdi>{u.name}</bdi></span>
                  {u.error ? <X className="h-4 w-4 shrink-0 text-rose-600" /> : u.done ? <Check className="h-4 w-4 shrink-0 text-emerald-600" /> : <span className="shrink-0 text-xs font-semibold tabular-nums text-brand-700">{Math.round(u.progress * 100)}%</span>}
                </div>
                {u.error ? <p className="mt-0.5 text-xs text-rose-600">{u.error}</p> : (
                  <>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${u.progress * 100}%` }} /></div>
                    <p className="mt-1 flex flex-wrap gap-x-2 text-[11px] tabular-nums text-slate-500">
                      {u.done ? <span>{t("drive.up.done", { size: formatBytes(u.size) })}</span>
                        : !u.started ? <span>{t("drive.up.waiting", { size: formatBytes(u.size) })}</span>
                        : (
                          <>
                            <span><bdi dir="ltr">{formatBytes(Math.round(u.progress * u.size))}</bdi> {t("drive.of")} <bdi dir="ltr">{formatBytes(u.size)}</bdi></span>
                            <span aria-hidden="true">·</span>
                            <span><bdi dir="ltr">{u.speed ? `${formatBytes(Math.round(u.speed))}/s` : "…"}</bdi></span>
                            <span aria-hidden="true">·</span>
                            <span>{u.eta == null ? t("drive.up.calc") : formatLeft(u.eta, t)}</span>
                          </>
                        )}
                    </p>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {dialog?.kind === "lockSet" && (
        <LockDialog mode="set" name={dialog.item.name} onClose={close}
          onSubmit={async (pw) => { await driveLock(dialog.item.id, pw); after(t("drive.lock.setToast")); }} />
      )}
      {dialog?.kind === "lockRemove" && (
        <LockDialog mode="remove" name={dialog.item.name} onClose={close}
          onSubmit={async (pw) => { await driveRemoveLock(dialog.item.id, pw); after(t("drive.lock.removedToast")); }} />
      )}
      {dialog?.kind === "unlock" && (
        <LockDialog mode="open" name={dialog.item.name} onClose={() => { close(); if (!data) openFolder(null); }}
          onSubmit={async (pw) => { await driveUnlock(dialog.item.id, pw); after(); }} />
      )}
      {dialog?.kind === "folder" && (
        <NameDialog title={t("drive.newFolder")} action={t("drive.create")} onClose={close}
          onSubmit={async (name) => { await driveCreateFolder(name, folder); after(); }} />
      )}
      {dialog?.kind === "rename" && (
        <NameDialog title={t("drive.renameTitle")} initial={dialog.item.name} action={t("drive.save")} onClose={close}
          onSubmit={async (name) => { await driveRename(dialog.item.id, name); after(); }} />
      )}
      {dialog?.kind === "move" && (
        <MoveDialog items={dialog.items || [dialog.item]} onClose={close} onMove={async (target) => {
          for (const it of dialog.items || [dialog.item]) await driveMove(it.id, target);
          setSelected(new Set()); after(t("drive.moved"));
        }} />
      )}
      {dialog?.kind === "share" && (
        <ShareDialog item={dialog.item} onClose={() => { close(); load(); }} onChange={() => {}} />
      )}
      {dialog?.kind === "addVlink" && (
        <VideoLinkDialog onClose={close} onSubmit={async (url) => { await driveAddVideoLink(url, folder); after(t("drive.vlink.added")); }} />
      )}
      {dialog?.kind === "vlink" && <VideoLinkPlayer item={dialog.item} onClose={close} />}
      {dialog?.kind === "preview" && (
        <PreviewDialog item={dialog.item} onClose={close} onDownload={() => download(dialog.item)} />
      )}
      {dialog?.kind === "delete" && (
        <DeleteDialog items={dialog.items || [dialog.item]} onClose={close} onDone={() => { setSelected(new Set()); after(t("drive.deleted")); }} />
      )}

      {toast && <div role="status" className="fixed bottom-6 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-xl bg-ink px-5 py-3 text-sm font-medium text-white shadow-lg">{toast}</div>}
    </div>
  );
}

const VIEW_KEY = "ranilix.drive.view";
const readView = () => { try { return ["list", "grid", "large"].includes(localStorage.getItem(VIEW_KEY)) ? localStorage.getItem(VIEW_KEY) : "list"; } catch { return "list"; } };
const mmss = (sec) => {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

/** A small "⋯" menu with the file's actions (fixed on screen, so the grid never clips it). */
function ItemMenu({ item, actions, plain = false }) {
  const { t } = useI18n();
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const menu = useRef(null);
  useEffect(() => {
    if (!pos) return;
    const close = (e) => { if (!menu.current?.contains(e.target) && !btn.current?.contains(e.target)) setPos(null); };
    const onKey = (e) => { if (e.key === "Escape") setPos(null); };
    const onScroll = () => setPos(null);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    menu.current?.querySelector("button")?.focus();
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", onKey); window.removeEventListener("scroll", onScroll, true); };
  }, [pos]);
  const toggle = (e) => {
    e.stopPropagation();
    if (pos) return setPos(null);
    const r = btn.current.getBoundingClientRect();
    const w = 210;
    const left = Math.min(Math.max(8, document.documentElement.dir === "rtl" ? r.left : r.right - w), window.innerWidth - w - 8);
    setPos(window.innerHeight - r.bottom > 280 ? { left, top: r.bottom + 4, w } : { left, bottom: window.innerHeight - r.top + 4, w });
  };
  return (
    <>
      <button ref={btn} type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={!!pos} aria-label={t("drive.actionsFor", { name: item.name })}
        className={plain ? "grid h-7 w-7 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900" : "grid h-8 w-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/65"}>
        {plain ? <MoreVertical className="h-4 w-4" /> : <MoreHorizontal className="h-4 w-4" />}
      </button>
      {pos && (
        <div ref={menu} role="menu" className="fixed z-50 rounded-xl border border-slate-200 bg-surface p-1 shadow-xl" style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.w }}>
          {actions.map((a) => (
            <button key={a.label} type="button" role="menuitem" onClick={(e) => { e.stopPropagation(); setPos(null); a.onClick(); }}
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-start text-sm focus:outline-none ${a.danger ? "text-rose-700 hover:bg-rose-50 focus:bg-rose-50" : "text-slate-700 hover:bg-slate-50 focus:bg-slate-100"}`}>
              <a.icon className="h-4 w-4 shrink-0" aria-hidden="true" /> {a.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** One file or folder in the gallery views: a picture, a video frame, or a big icon. */
function Tile({ item, thumb, large, onOpen, actions, meta, selected, selecting, onToggleSelect }) {
  const { t } = useI18n();
  const kind = previewKind(item);
  const { Icon, tone } = typeOf(item);
  const [broken, setBroken] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hover, setHover] = useState(false);
  const ext = (item.name.split(".").pop() || "").slice(0, 5).toUpperCase();
  // Videos show a picture of their start (made once, in the background); pointing at one plays
  // its first seconds (muted, on a loop) — only then is the video itself opened.
  const PREVIEW_SECS = 3;
  const [box, vt] = useVideoThumb(kind === "video" && thumb ? `${item.id}:${item.updatedAt}` : null, thumb || null);
  const duration = vt.duration;
  const startPreview = () => { if (kind === "video" && thumb) setHover(true); };
  const stopPreview = () => { setHover(false); setPlaying(false); };
  const media = !item.folder && thumb && !broken && (kind === "image" || (kind === "video" && (vt.poster || hover)));
  const cover = item.folder && !broken ? coverSrc(item.cover) : null;
  const showBox = selecting || selected;
  return (
    <li className="group relative">
      <button type="button" onClick={selecting ? onToggleSelect : onOpen} title={meta}
        className="block w-full rounded-xl text-start focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-300"
        onMouseEnter={kind === "video" ? startPreview : undefined} onMouseLeave={kind === "video" ? stopPreview : undefined}
        onFocus={kind === "video" ? startPreview : undefined} onBlur={kind === "video" ? stopPreview : undefined}>
        <span ref={box} className={`relative block overflow-hidden rounded-xl ${large ? "aspect-video" : "aspect-square"} ${media || cover ? "bg-[#1c1c1e]" : item.folder ? "bg-amber-50" : "bg-slate-100"} ${selected ? "ring-4 ring-brand-500 ring-offset-2 ring-offset-surface" : ""}`}>
          {cover && <img src={cover} alt="" loading="lazy" onError={() => setBroken(true)} className={`h-full w-full object-cover transition duration-300 ${selected ? "scale-[0.94] rounded-lg" : "group-hover:scale-[1.03]"}`} />}
          {cover && <span className="absolute bottom-2 end-2 grid h-6 w-6 place-items-center rounded-full bg-black/55 text-white backdrop-blur" title={t("drive.folder")}><Folder className="h-3.5 w-3.5" aria-hidden="true" /></span>}
          {media && kind === "image" && <img src={thumb} alt="" loading="lazy" onError={() => setBroken(true)} className={`h-full w-full object-cover transition duration-300 ${selected ? "scale-[0.94] rounded-lg" : "group-hover:scale-[1.03]"}`} />}
          {media && kind === "video" && vt.poster && <img src={vt.poster} alt="" className={`absolute inset-0 h-full w-full object-cover transition duration-300 ${selected ? "scale-[0.94] rounded-lg" : ""}`} />}
          {media && kind === "video" && hover && (
            <video src={thumb} autoPlay muted playsInline disablePictureInPicture preload="auto"
              onPlaying={() => setPlaying(true)} onError={() => setHover(false)}
              onTimeUpdate={(e) => { if (e.currentTarget.currentTime > PREVIEW_SECS) e.currentTarget.currentTime = 0; }}
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${playing ? "opacity-100" : "opacity-0"} ${selected ? "scale-[0.94] rounded-lg" : ""}`} aria-hidden="true" tabIndex={-1} />
          )}
          {kind === "video" && Number.isFinite(duration) && (
            <span className="absolute bottom-2 end-2 inline-flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur" dir="ltr">
              {playing ? <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" /> : null}{mmss(duration)}
            </span>
          )}
          {item.vlink && item.vlink.thumb && !broken && <img src={vlinkUrl(item, "thumb")} alt="" loading="lazy" onError={() => setBroken(true)} className={`absolute inset-0 h-full w-full object-cover transition duration-300 ${selected ? "scale-[0.94] rounded-lg" : "group-hover:scale-[1.03]"}`} />}
          {item.vlink && (
            <>
              {item.vlink.thumb && !broken && <span className="pointer-events-none absolute inset-0 grid place-items-center"><span className="grid h-11 w-11 place-items-center rounded-full bg-black/60 text-white backdrop-blur transition group-hover:scale-110"><Play className="ms-0.5 h-5 w-5 fill-current" aria-hidden="true" /></span></span>}
              <span className="absolute bottom-2 end-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-white backdrop-blur">{item.vlink.site}</span>
            </>
          )}
          {!media && !cover && !(item.vlink && item.vlink.thumb && !broken) && (
            <span className="absolute inset-0 flex flex-col items-center justify-center gap-2">
              <span className={`grid place-items-center rounded-2xl ${large ? "h-20 w-20" : "h-14 w-14"} ${item.folder ? "text-amber-500" : tone}`}><Icon className={large ? "h-10 w-10" : "h-8 w-8"} aria-hidden="true" /></span>
              {!item.folder && !item.vlink && ext && <span className="rounded bg-surface/80 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-500">{ext}</span>}
            </span>
          )}
          {item.shared && <span className="absolute bottom-2 start-2 grid h-6 w-6 place-items-center rounded-full bg-emerald-600/90 text-white" title={t(item.viewOnly ? "drive.viewOnlyChip" : "drive.sharedChip")}>{item.viewOnly ? <Lock className="h-3.5 w-3.5" aria-label={t("drive.viewOnlyChip")} /> : <Link2 className="h-3.5 w-3.5" aria-label={t("drive.sharedChip")} />}</span>}
          {item.requests > 0 && <span className="absolute top-2 end-2 rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold text-white shadow" title={t("drive.requestsChip", { n: item.requests })}>{item.requests}</span>}
        </span>
      </button>
      <button type="button" role="checkbox" aria-checked={selected} aria-label={t("drive.selectItem", { name: item.name })} onClick={onToggleSelect}
        className={`absolute top-2 start-2 grid h-6 w-6 place-items-center rounded-md border-2 transition ${selected ? "border-brand-600 bg-brand-600 text-white" : "border-white/90 bg-black/25 text-transparent shadow-sm hover:bg-black/40"} ${showBox ? "opacity-100" : "sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"}`}>
        <Check className="h-4 w-4" strokeWidth={3} />
      </button>
      <div className="mt-1.5 flex items-center gap-1 ps-1">
        <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900" title={item.name}><bdi>{item.name}</bdi></span>
        <ItemMenu item={item} actions={actions} plain />
      </div>
    </li>
  );
}

/** "5 seconds left", "3 min 20 sec left", "1 hr 12 min left". */
function formatLeft(sec, t) {
  const s = Math.max(1, Math.round(sec));
  if (s < 60) return t("drive.up.leftSec", { s });
  const m = Math.floor(s / 60);
  if (m < 60) return t("drive.up.leftMin", { m, s: s % 60 });
  return t("drive.up.leftHr", { h: Math.floor(m / 60), m: m % 60 });
}

function IconBtn({ label, icon: Icon, onClick, danger, className = "" }) {
  return (
    <button type="button" onClick={onClick} title={label} aria-label={label}
      className={`grid h-9 w-9 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 ${danger ? "hover:text-rose-600" : "hover:text-slate-900"} ${className}`}>
      <Icon className="h-4 w-4" />
    </button>
  );
}

function DeleteDialog({ items, onClose, onDone }) {
  const item = items[0];
  const many = items.length > 1;
  const { t } = useI18n();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async () => {
    setBusy(true);
    try { for (const it of items) await driveDelete(it.id); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return (
    <Modal tone="danger" title={many ? t("drive.deleteManyTitle", { n: items.length }) : t(item.folder ? "drive.deleteFolderTitle" : "drive.deleteTitle", { name: item.name })} onClose={onClose}
      footer={<><Button variant="ghost" onClick={onClose}>{t("drive.cancel")}</Button><Button variant="danger" onClick={run} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("drive.delete")}</Button></>}>
      <p>{t(many ? "drive.deleteManyText" : item.folder ? "drive.deleteFolderText" : "drive.deleteText")}</p>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </Modal>
  );
}
