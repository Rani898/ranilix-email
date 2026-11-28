import { useState } from "react";
import { Check, ExternalLink, Loader2 } from "lucide-react";
import { Button, Modal } from "./ui.jsx";
import { discordConnect } from "../lib/api.js";
import { useErrorText, useI18n } from "../lib/i18n.jsx";

const SNOOZE_KEY = "ranilix.discordPromo";
const INVITE = "https://discord.gg/EfgYMfQBp";

/** Should the "+5 addresses for the Discord tag" offer pop up on its own? Not if they have it, or said "later" recently. */
export function shouldOfferDiscord(status) {
  if (!status || status.bonus > 0) return false;
  try { return Date.now() > Number(localStorage.getItem(SNOOZE_KEY) || 0); } catch { return false; }
}
export function snoozeDiscordOffer(days = 3) {
  try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + days * 24 * 3600 * 1000)); } catch { /* ignore */ }
}

export function DiscordMark({ className = "" }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.3 4.4A19.6 19.6 0 0 0 15.4 3l-.6 1.3a18 18 0 0 0-5.6 0L8.6 3a19.6 19.6 0 0 0-4.9 1.4C.6 9 0 13.6.3 18.1a19.8 19.8 0 0 0 6 3l1.3-2a12.8 12.8 0 0 1-2-1l.5-.4a14 14 0 0 0 11.8 0l.5.4c-.6.4-1.3.7-2 1l1.3 2a19.7 19.7 0 0 0 6-3c.4-5.2-.7-9.8-3.4-13.7ZM8.5 15.4c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Zm7 0c-1.2 0-2.1-1.1-2.1-2.4s.9-2.4 2.1-2.4 2.2 1.1 2.1 2.4c0 1.3-.9 2.4-2.1 2.4Z" />
    </svg>
  );
}

function Step({ n, done, title, children }) {
  return (
    <li className="flex gap-3">
      <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full text-sm font-bold ${done ? "bg-emerald-500 text-white" : "bg-[#5865F2]/15 text-[#4752c4]"}`}>
        {done ? <Check className="h-4 w-4" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`font-semibold ${done ? "text-emerald-700" : "text-slate-900"}`}>{title}</p>
        <div className="mt-1 text-sm leading-relaxed text-slate-600">{children}</div>
      </div>
    </li>
  );
}

/** "+5 addresses": link Discord, wear the server tag, get the bonus. */
export default function DiscordBonusDialog({ status, email, onClose }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const s = status || { linked: false, wearing: false, bonus: 0, perTag: 5, graceHours: 12, oauth: false };
  const n = s.perTag || 5;
  const has = s.bonus > 0;
  const code = (x) => <code dir="ltr" className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800">{x}</code>;

  const connect = async () => {
    setBusy(true);
    setError("");
    try { const { url } = await discordConnect(); window.location.href = url; }
    catch (e) { setError(errorText(e)); setBusy(false); }
  };
  const later = () => { snoozeDiscordOffer(3); onClose(); };

  return (
    <Modal title={t("discordBonus.title", { n })} onClose={has ? onClose : later}
      footer={has ? <Button onClick={onClose}>{t("discordBonus.close")}</Button> : <Button variant="ghost" onClick={later}>{t("discordBonus.later")}</Button>}>
      <div className="flex items-start gap-3 rounded-2xl bg-[#5865F2]/10 p-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#5865F2] text-white"><DiscordMark className="h-5 w-5" /></span>
        <p className="text-sm leading-relaxed text-slate-700">{t("discordBonus.intro", { n })}</p>
      </div>
      <ol className="mt-5 space-y-4">
        <Step n={1} done={s.linked} title={t("discordBonus.step1")}>
          {s.linked ? (s.name ? t("discordBonus.step1Done", { name: <bdi>{s.name}</bdi> }) : t("discordBonus.step1DoneNoName")) : s.oauth ? (
            <>
              <p>{t("discordBonus.step1Oauth")}</p>
              <button type="button" onClick={connect} disabled={busy}
                className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#5865F2] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#4752c4] disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <DiscordMark className="h-4 w-4" />}{t("discordBonus.step1Btn")}
              </button>
            </>
          ) : (
            <>
              <p>{t("discordBonus.step1Manual", { start: code(`/verify start ${email ? email.split("@")[0] : ""}`.trim()), code: code("/verify code") })}</p>
              <a href={s.invite || INVITE} target="_blank" rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-2 rounded-xl bg-[#5865F2] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#4752c4]">
                <DiscordMark className="h-4 w-4" />{t("discordBonus.step1Join")}<ExternalLink className="h-3.5 w-3.5 opacity-80" />
              </a>
            </>
          )}
        </Step>
        <Step n={2} done={s.wearing || has} title={t("discordBonus.step2")}>
          {s.wearing || has ? t("discordBonus.step2Done") : t("discordBonus.step2How")}
        </Step>
        <Step n={3} done={has} title={t("discordBonus.step3", { n })}>
          {has ? t("discordBonus.step3Done", { n: s.bonus }) : t("discordBonus.step3Wait")}
        </Step>
      </ol>
      <p className="mt-5 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">{t("discordBonus.grace", { h: s.graceHours || 12 })}</p>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </Modal>
  );
}
