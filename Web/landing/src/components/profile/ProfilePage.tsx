"use client";

// ============================================
// Profile & plan — account, plan usage, about you, writing preferences, privacy.
// Same design on web, Android and iOS: docs/design/PROFILE.md.
// ============================================

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { apiClient } from "@/lib/api-client";
import type { Me, ProfilePatch, RewriteStyle, WordUsage } from "@/lib/api-types";
import { useLocale, useT, type MessageKey } from "@/lib/i18n";
import { LANGUAGES } from "@/lib/languages";
import { planName } from "@/lib/plan-display";
import { useProfile, type SaveStatus } from "@/lib/profile-store";
import { formatNumber } from "@/lib/words";
import { LanguageToggle } from "@/components/LanguageToggle";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ReportProblem } from "@/components/feedback/FeedbackThumbs";
import { markPaywallTrigger } from "@/lib/analytics";

const AGES = ["under_18", "18_24", "25_34", "35_44", "45_54", "55_plus", "undisclosed"];
const GENDERS = ["female", "male", "non_binary", "undisclosed"];
const OCCUPATIONS = ["student", "teacher", "monastic", "writer", "translator", "office", "other"];
const LEVELS = ["beginner", "learning", "fluent", "native"];
const WRITES = ["school", "work", "social", "religious", "publishing", "personal"];
const HEARD = ["friend", "school", "facebook_instagram", "youtube", "google", "play_store", "app_store", "other"];
const COUNTRIES = ["IN", "NP", "BT", "CN", "US", "CA", "CH", "GB", "FR", "DE", "BE", "NL", "AU", "TW", "JP", "KR", "SG", "MN", "RU"];
const STYLES: RewriteStyle[] = ["simple", "formal", "standard", "shorter", "longer", "academic", "funny"];
const SUPPORT = "support@yiglychecker.com";

// Same order as Settings in the apps (docs/design/COLORS.md): who you are, writing, then account.
/** Typed to confirm Delete account, so it is never done by a stray click. */
const DELETE_WORD = "DELETE";

const SECTIONS = [
  { id: "account", key: "profile.nav.account" },
  { id: "prefs", key: "profile.nav.prefs" },
  { id: "plan", key: "profile.nav.plan" },
  { id: "about", key: "profile.nav.about" },
  { id: "privacy", key: "profile.nav.privacy" },
] as const;

function Status({ status }: { status: SaveStatus | undefined }) {
  const t = useT();
  if (!status || status === "idle") return null;
  const key: MessageKey = status === "saving" ? "profile.saving" : status === "saved" ? "profile.saved" : "profile.saveError";
  return (
    <span className={`pf-status${status === "error" ? " err" : ""}`} aria-live="polite">
      {t(key)}
    </span>
  );
}

function Chips({ options, value, onToggle, label }: { options: { v: string; label: string }[]; value: string[]; onToggle: (v: string) => void; label: string }) {
  return (
    <div className="pf-chips" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.v} type="button" className="pf-chip" aria-pressed={value.includes(o.v)} onClick={() => onToggle(o.v)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" className="pf-sw" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

function Stat({ value, label, left, caption }: { value: string; label: string; left?: number; caption: string }) {
  return (
    <div className="pf-stat">
      <b>{value}</b>
      <span>{label}</span>
      {left !== undefined ? (
        <div className="pf-bar" aria-hidden>
          <i style={{ width: `${Math.round(Math.max(0, Math.min(1, left)) * 100)}%` }} />
        </div>
      ) : (
        <div className="pf-gap" />
      )}
      <div className="pf-muted">{caption}</div>
    </div>
  );
}

function PlanCards({ usage, plan }: { usage: WordUsage | null; plan: "free" | "starter" | "premium" }) {
  const t = useT();
  const { locale } = useLocale();
  if (!usage) return <p className="pf-muted">{t("profile.plan.loading")}</p>;
  const reset = new Date(usage.resetAt);
  const dateFmt = reset.toLocaleDateString(locale === "bo" ? "en" : undefined, { month: "short", day: "numeric" });
  const share = (u: number, l: number) => (l > 0 ? (l - u) / l : 0);

  if (plan === "premium" || usage.limit === null) {
    return (
      <div className="pf-usage">
        <Stat value={t("profile.plan.unlimited")} label={t("profile.plan.words")} caption={t("profile.plan.usedMonth", { n: formatNumber(usage.used) })} />
        <Stat value={formatNumber(usage.maxChars ?? 5000)} label={t("profile.plan.charsPerCheck")} caption={t("profile.plan.humanizeChars")} />
      </div>
    );
  }
  if (usage.period === "month") {
    return (
      <div className="pf-usage">
        <Stat
          value={formatNumber(usage.remaining ?? 0)}
          label={t("profile.plan.leftMonth")}
          left={share(usage.used, usage.limit)}
          caption={t("profile.plan.ofMonth", { n: formatNumber(usage.limit), date: dateFmt })}
        />
        <Stat value={formatNumber(usage.maxChars ?? 2000)} label={t("profile.plan.charsPerCheck")} caption={t("profile.plan.nextPlanChars", { plan: "Premium", n: "5,000" })} />
      </div>
    );
  }
  return (
    <div className="pf-usage">
      <Stat
        value={formatNumber(usage.remaining ?? 0)}
        label={t("profile.plan.leftToday")}
        left={share(usage.used, usage.limit)}
        caption={t("profile.plan.ofDay", { n: formatNumber(usage.limit) })}
      />
      {usage.extras && (
        <Stat
          value={formatNumber(usage.extras.remaining)}
          label={t("profile.plan.extras")}
          left={share(usage.extras.used, usage.extras.limit)}
          caption={t("profile.plan.ofDay", { n: formatNumber(usage.extras.limit) })}
        />
      )}
      <Stat value={formatNumber(usage.maxChars ?? 500)} label={t("profile.plan.charsPerCheck")} caption={t("profile.plan.nextPlanChars", { plan: "Starter", n: "2,000" })} />
    </div>
  );
}

export function ProfilePage() {
  const t = useT();
  const { locale, setLocale } = useLocale();
  const { user, plan, wordUsage, refreshQuota, signOut } = useAuth();
  const { profile, status, prefs, save, savePrefs } = useProfile();
  const [deleting, setDeleting] = useState(false);
  const [deleteTyped, setDeleteTyped] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [region, setRegion] = useState("");
  const [voice, setVoice] = useState("");
  const [active, setActive] = useState("account");

  useEffect(() => {
    apiClient.getMe().then(setMe).catch(() => {});
    refreshQuota().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once on open
  }, []);
  useEffect(() => setRegion(profile?.region ?? ""), [profile?.region]);
  useEffect(() => setVoice(prefs.voiceSample ?? ""), [prefs.voiceSample]);

  // Highlight the section in view.
  useEffect(() => {
    const onScroll = () => {
      let cur: string = SECTIONS[0].id;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        if (el && el.getBoundingClientRect().top < 120) cur = s.id;
      }
      setActive(cur);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const countries = useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      /* old browser: codes only */
    }
    return COUNTRIES.map((c) => ({ code: c, name: names?.of(c) ?? c }));
  }, []);

  const about = (patch: ProfilePatch) => save(patch, "about");
  const writes = profile?.writesFor ?? [];
  const consent = profile?.consent ?? { analytics: true, research: false, marketing: false };
  const name = me?.name || user?.name || "";
  const initial = (name || user?.email || "?").trim().charAt(0).toUpperCase();
  const picture = me?.picture || user?.picture;
  const memberSince = me?.memberSince ? new Date(me.memberSince).toLocaleDateString(locale === "bo" ? "en" : undefined, { month: "long", year: "numeric" }) : null;
  const resetTime = wordUsage ? new Date(wordUsage.resetAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  const resetDate = wordUsage ? new Date(wordUsage.resetAt).toLocaleDateString(locale === "bo" ? "en" : undefined, { month: "short", day: "numeric" }) : "";
  const mail = (subject: string) => `mailto:${SUPPORT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`Account: ${user?.email ?? ""}`)}`;

  return (
    <div className="pf">
      <header className="pf-top">
        <Link href="/" className="pf-logo" aria-label="Yigly Checker">
          YC
        </Link>
        <Link href="/writing" className="pf-back">
          <ArrowLeft size={15} aria-hidden /> <span>{t("profile.back")}</span>
        </Link>
        <span className="pf-sp" />
        <LanguageToggle className="pf-lang" onChange={(l) => savePrefs({ interfaceLanguage: l })} />
        <ThemeToggle />
      </header>

      <div className="pf-wrap">
        <nav className="pf-nav" aria-label={t("profile.title")}>
          {SECTIONS.map((s) => (
            <a key={s.id} href={`#${s.id}`} className={active === s.id ? "on" : undefined}>
              {t(s.key)}
            </a>
          ))}
        </nav>

        <main>
          <section id="account" aria-label={t("profile.nav.account")}>
            <div className="pf-who">
              <div className="pf-photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- Google photo, any host */}
                {picture ? <img src={picture} alt="" referrerPolicy="no-referrer" /> : initial}
              </div>
              <div style={{ minWidth: 0 }}>
                <h1>
                  {name || user?.email}
                  <span className="pf-badge">{planName(plan, t).toUpperCase()}</span>
                </h1>
                <div className="pf-muted">
                  {user?.email} · {t("profile.signedInGoogle")}
                  {memberSince ? ` · ${t("profile.memberSince", { date: memberSince })}` : ""}
                </div>
                <div className="pf-row" style={{ marginTop: 10 }}>
                  <button type="button" className="pf-btn" onClick={() => signOut()}>
                    {t("profile.signOut")}
                  </button>
                  <ReportProblem className="pf-btn" />
                </div>
              </div>
            </div>
          </section>

          <section id="prefs" aria-label={t("profile.nav.prefs")}>
            <div className="pf-sh">
              <h2>{t("profile.nav.prefs")}</h2>
              {status.prefs ? <Status status={status.prefs} /> : <span className="pf-status">{t("profile.prefs.caption")}</span>}
            </div>
            <div className="pf-grid">
              <div className="pf-field">
                <span className="pf-lbl">{t("profile.prefs.language")}</span>
                <Chips
                  label={t("profile.prefs.language")}
                  options={[
                    { v: "en", label: "English" },
                    { v: "bo", label: "བོད་ཡིག" },
                  ]}
                  value={[prefs.interfaceLanguage ?? locale]}
                  onToggle={(v) => {
                    setLocale(v as "en" | "bo");
                    savePrefs({ interfaceLanguage: v as "en" | "bo" });
                  }}
                />
              </div>
              <div className="pf-field">
                <label htmlFor="pf-style">{t("profile.prefs.rewrite")}</label>
                <select id="pf-style" value={prefs.rewriteStyle ?? "simple"} onChange={(e) => savePrefs({ rewriteStyle: e.target.value as RewriteStyle })}>
                  {STYLES.map((s) => (
                    <option key={s} value={s}>
                      {t(`editor.tone.${s}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pf-field">
                <label htmlFor="pf-to">{t("profile.prefs.translate")}</label>
                <select id="pf-to" value={prefs.translateTo ?? "tibetan"} onChange={(e) => savePrefs({ translateTo: e.target.value })}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <div className="pf-hint">{t("profile.prefs.translateHint")}</div>
              </div>
              <div className="pf-field">
                <span className="pf-lbl">{t("profile.prefs.autoCheck")}</span>
                <div className="pf-toggle" style={{ padding: "4px 0" }}>
                  <p className="pf-muted">{t("profile.prefs.autoCheckHint")}</p>
                  <Switch on={prefs.autoCheck ?? true} label={t("profile.prefs.autoCheck")} onChange={(v) => savePrefs({ autoCheck: v })} />
                </div>
              </div>
              <div className="pf-field pf-full">
                <label htmlFor="pf-voice">{t("profile.prefs.voice")}</label>
                <textarea
                  id="pf-voice"
                  rows={4}
                  maxLength={1500}
                  value={voice}
                  placeholder={t("profile.prefs.voicePlaceholder")}
                  onChange={(e) => setVoice(e.target.value)}
                  onBlur={() => voice !== (prefs.voiceSample ?? "") && savePrefs({ voiceSample: voice })}
                />
                <div className="pf-hint">{t("profile.prefs.voiceHint", { n: voice.trim().length })}</div>
              </div>
            </div>
          </section>

          <section id="plan" aria-label={t("profile.nav.plan")}>
            <div className="pf-sh">
              <h2>{t("profile.nav.plan")}</h2>
              {wordUsage && wordUsage.limit !== null && (
                <span className="pf-muted">
                  {wordUsage.period === "day" ? t("profile.plan.resetsDaily", { time: resetTime }) : t("profile.plan.resetsOn", { date: resetDate })}
                </span>
              )}
            </div>
            <PlanCards usage={wordUsage} plan={plan} />
            {plan !== "premium" && (
              <div className="pf-row" style={{ marginTop: 16 }}>
                <Link className="pf-btn pri" href="/#pricing" onClick={() => markPaywallTrigger("menu")}>
                  {t("profile.plan.upgrade")}
                </Link>
                <Link className="pf-btn" href="/#pricing" onClick={() => markPaywallTrigger("menu")}>
                  {t("profile.plan.compare")}
                </Link>
              </div>
            )}
          </section>

          <section id="about" aria-label={t("profile.nav.about")}>
            <div className="pf-sh">
              <h2>{t("profile.nav.about")}</h2>
              <Status status={status.about} />
            </div>
            <p className="pf-why">{t("profile.about.why")}</p>
            <div className="pf-grid">
              <div className="pf-field">
                <label htmlFor="pf-age">{t("profile.age")}</label>
                <select id="pf-age" value={profile?.ageGroup ?? ""} onChange={(e) => about({ ageGroup: e.target.value })}>
                  <option value="" disabled>
                    {t("profile.choose")}
                  </option>
                  {AGES.map((a) => (
                    <option key={a} value={a}>
                      {t(`profile.age.${a}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pf-field">
                <label htmlFor="pf-gender">{t("profile.gender")}</label>
                <select id="pf-gender" value={profile?.gender ?? ""} onChange={(e) => about({ gender: e.target.value })}>
                  <option value="" disabled>
                    {t("profile.choose")}
                  </option>
                  {GENDERS.map((g) => (
                    <option key={g} value={g}>
                      {t(`profile.gender.${g}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pf-field">
                <label htmlFor="pf-country">{t("profile.country")}</label>
                <select id="pf-country" value={profile?.country ?? ""} onChange={(e) => about({ country: e.target.value })}>
                  <option value="" disabled>
                    {t("profile.choose")}
                  </option>
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pf-field">
                <label htmlFor="pf-region">{t("profile.region")}</label>
                <input
                  id="pf-region"
                  type="text"
                  maxLength={80}
                  value={region}
                  placeholder={t("profile.regionPlaceholder")}
                  onChange={(e) => setRegion(e.target.value)}
                  onBlur={() => region.trim() !== (profile?.region ?? "") && region.trim() && about({ region: region.trim() })}
                />
              </div>
              <div className="pf-field">
                <label htmlFor="pf-occ">{t("profile.occupation")}</label>
                <select id="pf-occ" value={profile?.occupation ?? ""} onChange={(e) => about({ occupation: e.target.value })}>
                  <option value="" disabled>
                    {t("profile.choose")}
                  </option>
                  {OCCUPATIONS.map((o) => (
                    <option key={o} value={o}>
                      {t(`profile.occ.${o}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="pf-field">
                <span className="pf-lbl">{t("profile.level")}</span>
                <Chips
                  label={t("profile.level")}
                  options={LEVELS.map((l) => ({ v: l, label: t(`profile.level.${l}` as MessageKey) }))}
                  value={profile?.tibetanLevel ? [profile.tibetanLevel] : []}
                  onToggle={(v) => about({ tibetanLevel: v })}
                />
              </div>
              <div className="pf-field pf-full">
                <span className="pf-lbl">{t("profile.writes")}</span>
                <Chips
                  label={t("profile.writes")}
                  options={WRITES.map((w) => ({ v: w, label: t(`profile.writes.${w}` as MessageKey) }))}
                  value={writes}
                  onToggle={(v) => about({ writesFor: writes.includes(v) ? writes.filter((x) => x !== v) : [...writes, v] })}
                />
                <div className="pf-hint">{t("profile.writesHint")}</div>
              </div>
              <div className="pf-field pf-full">
                <label htmlFor="pf-heard">{t("profile.heard")}</label>
                <select id="pf-heard" value={profile?.heardFrom ?? ""} onChange={(e) => about({ heardFrom: e.target.value })}>
                  <option value="" disabled>
                    {t("profile.choose")}
                  </option>
                  {HEARD.map((h) => (
                    <option key={h} value={h}>
                      {t(`profile.heard.${h}` as MessageKey)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <section id="privacy" aria-label={t("profile.nav.privacy")}>
            <div className="pf-sh">
              <h2>{t("profile.nav.privacy")}</h2>
              <Status status={status.privacy} />
            </div>
            {(
              [
                ["analytics", "profile.privacy.analytics", "profile.privacy.analyticsHint"],
                ["research", "profile.privacy.research", "profile.privacy.researchHint"],
                ["marketing", "profile.privacy.marketing", "profile.privacy.marketingHint"],
              ] as const
            ).map(([k, title, hint]) => (
              <div key={k} className="pf-toggle">
                <p>
                  {t(title)}
                  <small>{t(hint)}</small>
                </p>
                <Switch on={!!consent[k]} label={t(title)} onChange={(v) => save({ consent: { [k]: v } }, "privacy")} />
              </div>
            ))}
            <h2 style={{ fontSize: 16, margin: "22px 0 10px" }}>{t("profile.devices")}</h2>
            <div className="pf-devices">
              <div className="pf-dev">
                <b>{t("profile.device.web")}</b>
                <span className="pf-muted">{t("profile.device.thisBrowser")}</span>
              </div>
              <div className="pf-dev">
                <b>{t("profile.device.android")}</b>
                <span className="pf-muted">
                  <a href="https://play.google.com/store/apps/details?id=com.kharagedition.yiglychecker">{t("profile.device.getApp")}</a>
                </span>
              </div>
              <div className="pf-dev">
                <b>{t("profile.device.iphone")}</b>
                <span className="pf-muted">—</span>
              </div>
            </div>
            <div className="pf-row" style={{ marginTop: 22 }}>
              <a className="pf-btn" href={mail("Data export request")}>
                {t("profile.download")}
              </a>
              <button type="button" className="pf-btn danger" onClick={() => setDeleting(true)}>
                {t("profile.delete")}
              </button>
            </div>
            {deleting && (
              <div className="pf-confirm" role="alertdialog" aria-labelledby="pf-del-title">
                <b id="pf-del-title">{t("profile.deleteTitle")}</b>
                <p>{t("profile.deleteBody", { word: DELETE_WORD })}</p>
                <input
                  id="pf-del-word"
                  type="text"
                  value={deleteTyped}
                  onChange={(e) => setDeleteTyped(e.target.value)}
                  placeholder={DELETE_WORD}
                  autoComplete="off"
                  aria-label={t("profile.deleteTitle")}
                />
                <div className="pf-row">
                  <button type="button" className="pf-btn" onClick={() => { setDeleting(false); setDeleteTyped(""); }}>
                    {t("profile.cancel")}
                  </button>
                  {deleteTyped.trim().toUpperCase() === DELETE_WORD ? (
                    <a className="pf-btn danger" href={mail("Account deletion request")}>
                      {t("profile.delete")}
                    </a>
                  ) : (
                    <button type="button" className="pf-btn danger" disabled>
                      {t("profile.delete")}
                    </button>
                  )}
                </div>
              </div>
            )}
            <p className="pf-hint">{t("profile.byEmailHint")}</p>
          </section>
        </main>
      </div>
    </div>
  );
}
