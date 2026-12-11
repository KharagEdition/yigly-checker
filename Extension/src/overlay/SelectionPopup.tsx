// Selection assist's button, highlight and popup (docs/engineering/SELECTION-ASSIST.md §1). State
// lives in content/assist.ts; this only draws it. Every press inside keeps the page's focus and
// selection (rule 7: mousedown + preventDefault).

import type { AssistActions, AssistPopupView, AssistToolTab, AssistView } from "../content/assist";
import { ASSIST_TABS, type AssistTab } from "../core/selection-tabs";
import { t, type MessageKey } from "../i18n";
import { BetaPill, betaName, isBeta } from "./Beta";
import { keepFocus, PossibleCard, SuggestionCard } from "./Cards";
import { HumanizePanel, RewritePanel, TranslatePanel, type PanelText } from "./Tools";

function AssistTabs({ v, a }: { v: AssistPopupView; a: AssistActions }) {
  return (
    <div class="tabs" role="tablist" aria-label={t("assist.tabsAria")}>
      {ASSIST_TABS.map((id) => {
        const name = t(`tab.${id}` as MessageKey);
        return (
          <button
            key={id}
            type="button"
            role="tab"
            class="tab"
            aria-selected={!v.upgrade && v.tab === id}
            aria-label={isBeta(id) ? betaName(name) : undefined}
            disabled={v.upgrade}
            onClick={() => a.setTab(id)}
          >
            {name}
            {isBeta(id) ? <BetaPill /> : null}
          </button>
        );
      })}
    </div>
  );
}

/**
 * "Applied." on the tab that wrote last (rule 3), and Undo on the tab whose step is on top of the
 * stack (also after a later step was undone, when the tab's own result may have been re-run).
 */
function Applied({ v, a, applied }: { v: AssistPopupView; a: AssistActions; applied: boolean }) {
  if (!applied && !v.canUndo) return null;
  return (
    <div class="row">
      {applied ? (
        <span class="note applied" role="status">
          {t("assist.applied")}
        </span>
      ) : null}
      {v.canUndo ? (
        <button type="button" class="btn" disabled={v.busy} onClick={(e) => a.undo(e)}>
          {t("card.undo")}
        </button>
      ) : null}
    </div>
  );
}

function FixTab({ v, a }: { v: AssistPopupView; a: AssistActions }) {
  const f = v.fix;
  const sure = f.cards.filter((c) => !c.options).length;
  return (
    <div class="stack">
      <Applied v={v} a={a} applied={f.applied} />
      {f.status === "loading" ? <p class="empty muted">{t("assist.checking")}</p> : null}
      {f.status === "error" ? (
        <>
          <p class="note" role="alert">
            {f.error}
          </p>
          <div class="row">
            {f.retry ? (
              <button type="button" class="btn" onClick={(e) => a.retry(e)}>
                {t("assist.tryAgain")}
              </button>
            ) : null}
            {f.planLimit ? (
              <button type="button" class="link" onClick={a.plans}>
                {t("card.seePlans")}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
      {f.status === "done" && f.cards.length === 0 && !f.applied ? <p class="empty">{t("assist.noMistakes")}</p> : null}
      {f.status === "done" && sure > 1 && !v.stale ? (
        <div class="row">
          <button type="button" class="btn pri" disabled={v.busy} onClick={(e) => a.acceptAll(e)}>
            {t("card.acceptAll", { n: sure })}
          </button>
        </div>
      ) : null}
      {f.cards.map((c) =>
        c.options ? (
          <PossibleCard key={c.id} card={c} busy={v.busy || v.stale} onPick={(e, option) => a.accept(c.id, e, option)} onKeep={() => a.dismiss(c.id)} />
        ) : (
          <SuggestionCard key={c.id} card={c} busy={v.busy || v.stale} onAccept={(e) => a.accept(c.id, e)} onDismiss={() => a.dismiss(c.id)} />
        ),
      )}
    </div>
  );
}

const PANEL_TEXT: Record<AssistToolTab, () => PanelText> = {
  rewrite: () => ({ intro: t("assist.rewriteIntro"), use: t("assist.replace") }),
  translate: () => ({ intro: t("assist.translateIntro"), use: t("assist.replace") }),
  humanize: () => ({ intro: t("assist.humanizeIntro"), use: t("assist.replace") }),
};

function ToolTab({ tab, v, a }: { tab: AssistToolTab; v: AssistPopupView; a: AssistActions }) {
  const s = v.tools[tab];
  const text = PANEL_TEXT[tab]();
  const Panel = tab === "rewrite" ? RewritePanel : tab === "translate" ? TranslatePanel : HumanizePanel;
  return (
    <div class="stack">
      <Applied v={v} a={a} applied={s.applied} />
      <Panel s={s} a={a} text={text} locked={v.stale || v.busy} />
      {s.error && !s.loading ? (
        <div class="row">
          <button type="button" class="btn" onClick={(e) => a.retry(e)}>
            {t("assist.tryAgain")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function Body({ v, a }: { v: AssistPopupView; a: AssistActions }) {
  if (v.signedOut) {
    return (
      <>
        <p class="empty">{t("assist.signIn")}</p>
        <div class="row">
          <button type="button" class="btn pri" onClick={a.signIn}>
            {t("card.signIn")}
          </button>
        </div>
      </>
    );
  }
  if (v.upgrade) {
    // §1.3: one message and "See plans"; no request was sent.
    return (
      <div class="stack upgrade">
        <p class="empty">
          <span aria-hidden="true">👑 </span>
          {t("assist.premium")}
        </p>
        <div class="row">
          <button type="button" class="btn pri" onClick={a.plans}>
            {t("card.seePlans")}
          </button>
        </div>
      </div>
    );
  }
  const tab: AssistTab = v.tab;
  return (
    <>
      {v.stale ? (
        <div class="row stale" role="alert">
          <span class="note">{t("assist.changed")}</span>
          <button type="button" class="btn pri" onClick={(e) => a.recheck(e)}>
            {t("assist.checkAgain")}
          </button>
        </div>
      ) : null}
      {tab === "fix" ? <FixTab v={v} a={a} /> : <ToolTab tab={tab} v={v} a={a} />}
      {v.note ? <p class="note">{v.note}</p> : null}
    </>
  );
}

export function SelectionLayer({ v, a }: { v: AssistView; a: AssistActions }) {
  const p = v.popup;
  return (
    <>
      {v.highlight.map((b, i) => (
        <div key={`hl-${i}-${b.left}-${b.top}`} class="sel-hl" style={{ left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` }} />
      ))}
      {v.button ? (
        <button
          type="button"
          class={v.button.crown ? "sel-btn crown" : "sel-btn"}
          style={{ left: `${v.button.at.x}px`, top: `${v.button.at.y}px` }}
          aria-label={v.button.crown ? t("assist.buttonPremium") : t("assist.button")}
          title={v.button.crown ? t("assist.buttonPremium") : t("assist.button")}
          onMouseDown={keepFocus}
          onClick={a.buttonClick}
        >
          <span class="pill-y">Y</span>
          {v.button.crown ? (
            <span class="sel-crown" aria-hidden="true">
              👑
            </span>
          ) : null}
        </button>
      ) : null}
      {p ? (
        <section class="panel sel-pop" role="dialog" aria-label={t("assist.popupAria")} style={{ left: `${p.at.x}px`, top: `${p.at.y}px` }} onMouseDown={keepFocus}>
          <header class="panel-head">
            <span>Yigly</span>
            <AssistTabs v={p} a={a} />
            <button type="button" class="icon" aria-label={t("card.close")} onClick={a.close}>
              ×
            </button>
          </header>
          <div class="panel-body">
            <Body v={p} a={a} />
          </div>
        </section>
      ) : null}
    </>
  );
}
