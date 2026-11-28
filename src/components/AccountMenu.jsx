import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Flag, Gift, HardDrive, Hourglass, LifeBuoy, MailPlus, Settings, Smartphone, Sparkles, UserPlus } from "lucide-react";
import TempAddressesDialog from "./TempAddressesDialog.jsx";
import { openSupport } from "./SupportWidget.jsx";
import SenderAvatar from "./SenderAvatar.jsx";
import ReportDialog from "./ReportDialog.jsx";
import InstallDialog from "./InstallDialog.jsx";
import InviteDialog from "./InviteDialog.jsx";
import { useInstall } from "../lib/pwa.js";
import { getAccounts, switchAccount } from "../lib/session.js";
import { LogoutDoor, useLogoutAnimation } from "./LogoutDoor.jsx";
import { useI18n } from "../lib/i18n.jsx";

/** Avatar button in the inbox top bar: shows saved accounts, switch between them, add one, sign out. */
export default function AccountMenu({ email, onLogout, usage, displayName, tempAllowed, onDiscord }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(null); // "report" | "install"
  const exit = useLogoutAnimation(useCallback(() => { setOpen(false); onLogout(); }, [onLogout]));
  const app = useInstall();
  const installApp = async () => { setOpen(false); if (app.canPrompt) await app.install(); else setDialog("install"); };
  const ref = useRef(null);
  const accounts = getAccounts();
  const others = accounts.filter((a) => a.email !== email);

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);

  const item = "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start text-sm font-medium text-slate-700 hover:bg-slate-100";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="relative rounded-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-200"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("accounts.menu")}
        title={email}
      >
        <SenderAvatar name={email} email={email} size={36} />
        {others.length > 0 && (
          <span className="absolute -bottom-0.5 -end-0.5 grid h-4 min-w-4 place-items-center rounded-full border-2 border-surface bg-slate-700 px-0.5 text-[9px] font-bold text-white">
            {accounts.length}
          </span>
        )}
      </button>

      {open && (
        <div role="menu" className="absolute end-0 top-12 z-50 max-h-[calc(100dvh-5rem)] w-72 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-surface p-2 shadow-2xl">
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
            <SenderAvatar name={email} email={email} size={40} />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-slate-500">{t("accounts.current")}</p>
              {displayName && <p dir="auto" className="truncate text-sm font-bold text-slate-900">{displayName}</p>}
              <p dir="ltr" className={`truncate text-sm rtl:text-right ${displayName ? "text-slate-600" : "font-semibold text-slate-900"}`}>{email}</p>
              {usage && <p className="mt-0.5 text-xs text-slate-500">{t("accounts.usage", { used: usage.used, max: usage.max })}</p>}
              {usage && (usage.tagBonus > 0
                ? <p className="mt-0.5 text-xs font-semibold text-[#5865F2]">{t("accounts.tagBonus", { n: usage.tagBonus })}</p>
                : <button type="button" onClick={() => { setOpen(false); onDiscord?.(); }} className="mt-0.5 block text-start text-xs font-semibold text-[#5865F2] hover:underline">{t("accounts.tagHint", { n: 5 })}</button>)}
            </div>
            <Check className="h-4 w-4 shrink-0 text-brand-600" aria-hidden="true" />
          </div>

          {others.length > 0 && (
            <div className="mt-2 border-t border-slate-100 pt-2">
              <p className="px-3 pb-1 text-xs font-semibold text-slate-500">{t("accounts.switchTo")}</p>
              {others.map((a) => (
                <button key={a.email} type="button" role="menuitem" className={item} onClick={() => { setOpen(false); switchAccount(a.email); }}>
                  <SenderAvatar name={a.email} email={a.email} size={32} />
                  <span dir="ltr" className="min-w-0 flex-1 truncate rtl:text-right">{a.email}</span>
                </button>
              ))}
            </div>
          )}

          <div className="mt-2 space-y-0.5 border-t border-slate-100 pt-2">
            {(!usage || usage.used < usage.max) && (
              <Link to="/signup" role="menuitem" className={item} onClick={() => setOpen(false)}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><MailPlus className="h-4 w-4" /></span>
                {t("accounts.create")}
              </Link>
            )}
            <Link to="/login?add=1" role="menuitem" className={item} onClick={() => setOpen(false)}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><UserPlus className="h-4 w-4" /></span>
              {t("accounts.add")}
            </Link>
          </div>
          <div className="mt-2 space-y-0.5 border-t border-slate-100 pt-2">
            <Link to="/drive" role="menuitem" className={item} onClick={() => setOpen(false)}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><HardDrive className="h-4 w-4" /></span>
              {t("drive.title")}
            </Link>
            {tempAllowed && (
              <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); setDialog("temp"); }}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-violet-50 text-violet-700"><Hourglass className="h-4 w-4" /></span>
                {t("temp.menu")}
              </button>
            )}
            <Link to="/wrapped" role="menuitem" className={item} onClick={() => setOpen(false)}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#2547ea] to-[#8b6cf6] text-white"><Sparkles className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">{t("wrapped.menu", { year: new Date().getFullYear() })}</span>
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">{t("wrapped.new")}</span>
            </Link>
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); setDialog("invite"); }}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-700"><Gift className="h-4 w-4" /></span>
              {t("invite.menu")}
            </button>
            <Link to="/settings" role="menuitem" className={item} onClick={() => setOpen(false)}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600"><Settings className="h-4 w-4" /></span>
              {t("settings.title")}
            </Link>
            {!app.installed && (
              <button type="button" role="menuitem" className={item} onClick={installApp}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600"><Smartphone className="h-4 w-4" /></span>
                {t("install.menu")}
              </button>
            )}
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); openSupport("home"); }}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600"><LifeBuoy className="h-4 w-4" /></span>
              {t("support.menu")}
            </button>
            <button type="button" role="menuitem" className={item} onClick={() => { setOpen(false); setDialog("report"); }}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-600"><Flag className="h-4 w-4" /></span>
              {t("report.menu")}
            </button>
            <button type="button" role="menuitem" ref={exit.ref} className={item} onClick={exit.run} {...exit.hoverProps}>
              <LogoutDoor phase={exit.phase} hover={exit.hover} />
              <span className="min-w-0">
                {t("inbox.logout")}
                {others.length > 0 && <span dir="ltr" className="block truncate text-xs font-normal text-slate-500 rtl:text-right">{email}</span>}
              </span>
            </button>
          </div>
        </div>
      )}
      {exit.portal}
      {dialog === "report" && <ReportDialog onClose={() => setDialog(null)} />}
      {dialog === "temp" && <TempAddressesDialog onClose={() => setDialog(null)} />}
      {dialog === "invite" && <InviteDialog onClose={() => setDialog(null)} />}
      {dialog === "install" && <InstallDialog ios={app.ios} onClose={() => setDialog(null)} />}
    </div>
  );
}
