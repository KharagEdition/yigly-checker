import type { ReactNode } from "react";
import { SCREENS, type ScreenId } from "../lib/route";

function Card({ children }: { children: ReactNode }) {
  return (
    <div className="center-card">
      <img src="/favicon.svg" alt="" />
      {children}
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <Card>
      <p className="muted" role="status">{what}</p>
    </Card>
  );
}

export function SignIn({ onSignIn, error }: { onSignIn: () => void; error: string | null }) {
  return (
    <Card>
      <h1>Yigly Analytics</h1>
      <p className="muted">Staff only. Sign in with your staff Google account.</p>
      <button className="btn btn-primary" onClick={onSignIn} style={{ justifyContent: "center" }}>
        Sign in with Google
      </button>
      {error && <p role="alert">{error}</p>}
    </Card>
  );
}

export function NoAccess({ message, onSignOut, onRetry, requestId }: { message: string; onSignOut?: () => void; onRetry?: () => void; requestId?: string | null }) {
  return (
    <Card>
      <h1>No access</h1>
      <p>{message}</p>
      {requestId && <p className="hint">Request {requestId}</p>}
      <div style={{ display: "flex", gap: 8, justifyContent: "center" }}>
        {onRetry && (
          <button className="btn" onClick={onRetry}>
            Try again
          </button>
        )}
        {onSignOut && (
          <button className="btn" onClick={onSignOut}>
            Use another account
          </button>
        )}
      </div>
    </Card>
  );
}

export function ConfigError({ problems }: { problems: string[] }) {
  return (
    <Card>
      <h1>Not configured</h1>
      <p className="muted">This build is missing settings (see Analytics/README.md):</p>
      <ul style={{ textAlign: "left", margin: 0 }}>
        {problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </Card>
  );
}

export function ComingSoon({ screen }: { screen: ScreenId }) {
  const label = SCREENS.find((s) => s.id === screen)?.label ?? screen;
  return (
    <div className="page">
      <div className="page-head">
        <h1>{label}</h1>
      </div>
      <section className="section">
        <p className="empty">This screen comes in a later pull request (plan §10 steps 14–15).</p>
      </section>
    </div>
  );
}
