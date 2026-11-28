import { useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { CheckCircle2, ImagePlus, Loader2, X } from "lucide-react";
import { Button, Modal } from "./ui.jsx";
import { sendReport } from "../lib/api.js";
import { useErrorText, useI18n } from "../lib/i18n.jsx";

const CATEGORIES = ["bug", "idea", "spam", "account", "other"];
const MAX_IMAGES = 3;

/** Shrink a picture in the browser (max 1600px, JPEG) so a screenshot is a few hundred KB, not several MB. */
async function shrinkImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const q of [0.82, 0.7, 0.55, 0.4]) {
      const data = canvas.toDataURL("image/jpeg", q);
      if (data.length < 950_000) return data;
    }
    throw new Error("too_big");
  } finally { URL.revokeObjectURL(url); }
}

/** "Report a problem": the message goes to the admin panel. */
export default function ReportDialog({ onClose }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const { pathname } = useLocation();
  const [category, setCategory] = useState("bug");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [images, setImages] = useState([]);
  const [adding, setAdding] = useState(false);
  const fileRef = useRef(null);

  const addFiles = async (files) => {
    const list = [...files].filter((f) => /^image\//.test(f.type)).slice(0, MAX_IMAGES - images.length);
    if (!list.length) { if (files.length) setError(t("report.imageNotPicture")); return; }
    setAdding(true);
    setError("");
    const out = [];
    for (const f of list) {
      try { out.push(await shrinkImage(f)); } catch { setError(t("report.imageTooBig")); }
    }
    setImages((prev) => [...prev, ...out].slice(0, MAX_IMAGES));
    setAdding(false);
  };
  const onPaste = (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.some((f) => /^image\//.test(f.type))) { e.preventDefault(); addFiles(files); }
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await sendReport({ category, message, page: pathname, images });
      setSent(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Modal title={t("report.thanksTitle")} onClose={onClose} footer={<Button onClick={onClose}>{t("report.close")}</Button>}>
        <p className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" /> {t("report.thanksText")}</p>
      </Modal>
    );
  }

  return (
    <Modal
      title={t("report.title")}
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>{t("report.cancel")}</Button>
        <Button onClick={submit} disabled={busy || message.trim().length < 5}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{t("report.send")}</Button>
      </>}
    >
      <p>{t("report.intro")}</p>
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-slate-800">{t("report.category")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={category === c}
              onClick={() => setCategory(c)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${category === c ? "border-brand-500 bg-brand-50 text-brand-700" : "border-slate-300 text-slate-700 hover:bg-slate-100"}`}
            >
              {t(`report.categories.${c}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <label htmlFor="report-message" className="mt-4 block text-sm font-semibold text-slate-800">{t("report.message")}</label>
      <textarea
        id="report-message"
        dir="auto"
        rows={5}
        maxLength={3000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        onPaste={onPaste}
        placeholder={t("report.placeholder")}
        className="mt-1.5 w-full resize-y rounded-xl border border-slate-300 bg-surface px-3 py-2.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-100"
      />
      <div className="mt-3 flex flex-wrap items-center gap-2"
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}>
        {images.map((src, i) => (
          <span key={i} className="relative">
            <img src={src} alt={t("report.imageAlt", { n: i + 1 })} className="h-16 w-16 rounded-lg border border-slate-200 object-cover" />
            <button type="button" onClick={() => setImages((p) => p.filter((_, j) => j !== i))} aria-label={t("report.imageRemove")}
              className="absolute -end-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full bg-slate-900 text-white shadow hover:bg-rose-600"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        {images.length < MAX_IMAGES && (
          <button type="button" onClick={() => fileRef.current?.click()} disabled={adding}
            className="inline-flex h-16 items-center gap-2 rounded-lg border-2 border-dashed border-slate-300 px-3 text-sm font-semibold text-slate-600 hover:border-brand-400 hover:text-brand-700 disabled:opacity-60">
            {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{t("report.imageAdd")}
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
      </div>
      <p className="mt-1.5 text-xs text-slate-500">{t("report.imageHint", { n: MAX_IMAGES })}</p>
      {error && <p role="alert" className="mt-2 text-rose-600">{error}</p>}
    </Modal>
  );
}
