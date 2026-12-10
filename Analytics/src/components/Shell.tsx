import type { ReactNode } from "react";
import type { StaffMe } from "../../../shared/analytics-contract";
import { SCREENS, toHash, type ScreenId } from "../lib/route";
import { useTheme, type ThemePref } from "../lib/theme";

/** Screens built in this version; the rest show "coming soon" until their PR lands. */
export const BUILT: ReadonlySet<ScreenId> = new Set<ScreenId>(["overview", "funnel", "sources", "retention", "users", "rules", "where", "bots", "usage", "errors", "payments", "speed", "providers", "waiting"]);

interface Props {
  screen: ScreenId;
  me: StaffMe;
  sample: boolean;
  onSignOut?: () => void;
  children: ReactNode;
}

export function Shell({ screen, me, sample, onSignOut, children }: Props) {
  const { pref, setPref } = useTheme();
  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <img src="/favicon.svg" alt="" />
          Yigly Analytics
        </div>
        <nav className="nav" aria-label="Screens">
          {SCREENS.map((s) => (
            <a key={s.id} href={toHash(s.id)} aria-current={s.id === screen ? "page" : undefined}>
              {s.label}
              {!BUILT.has(s.id) && <span className="soon">soon</span>}
            </a>
          ))}
        </nav>
      </aside>
      <div className="main">
        {sample && (
          <div className="sample-banner" role="status">
            SAMPLE DATA: made-up numbers and people for development. Nothing here is real.
          </div>
        )}
        <header className="topbar">
          <span className="spacer" />
          <label className="hint">
            <span className="sr-only">Theme</span>
            <select value={pref} onChange={(e) => setPref(e.target.value as ThemePref)} aria-label="Theme">
              <option value="system">System theme</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <span className="who">{me.email}</span>
          <span className="role">{me.role}</span>
          {onSignOut && (
            <button className="btn" onClick={onSignOut}>
              Sign out
            </button>
          )}
        </header>
        <main>{children}</main>
      </div>
    </div>
  );
}
