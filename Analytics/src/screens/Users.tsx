import { useEffect, useState } from "react";
import { useUsers } from "../api/hooks";
import { Section } from "../components/Section";
import { countryName, formatAgo, formatDay } from "../lib/format";
import { toHash, type Route } from "../lib/route";
import { UserDetailScreen } from "./UserDetail";

interface Props {
  route: Route;
  go: (params: Record<string, string | undefined>, rest?: string[]) => void;
}

/** `#/users?q=…` lists, `#/users/<uid>` shows one person. */
export function UsersScreen({ route, go }: Props) {
  const uid = route.rest[0];
  if (uid) return <UserDetailScreen uid={uid} backHref={toHash("users", { q: route.params.q })} />;
  return <UserSearch q={route.params.q ?? ""} setQ={(q) => go({ q: q || undefined })} />;
}

function UserSearch({ q, setQ }: { q: string; setQ: (q: string) => void }) {
  const [text, setText] = useState(q);
  // Type freely; the URL (and the query) follow 300 ms after the last key.
  useEffect(() => {
    if (text === q) return;
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text, q, setQ]);
  const r = useUsers(q);
  const users = r.data?.data.users ?? [];
  return (
    <div className="page">
      <div className="page-head">
        <h1>Users</h1>
        <p className="muted">Search by email, name or user id. Users who turned analytics off are not listed (they are counted, not named).</p>
      </div>
      <label className="search">
        <span className="sr-only">Search users</span>
        <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Email, name or uid" autoComplete="off" spellCheck={false} />
      </label>
      <Section id="users" title={q ? `Matches for “${q}”` : "Recently active"} meta={r.data?.meta} loading={r.isLoading} error={r.error} onRetry={() => void r.refetch()}>
        {users.length === 0 ? (
          <p className="empty">No users match.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Plan</th>
                  <th>Country (IP)</th>
                  <th>Joined</th>
                  <th>Last seen</th>
                  <th className="r">Risk flags</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td>
                      <a href={toHash("users", { q: q || undefined }, [u.uid])}>{u.displayName ?? u.email ?? u.uid}</a>
                      <div className="hint">{u.email ?? u.uid}</div>
                    </td>
                    <td>{u.plan}</td>
                    <td>{countryName(u.country)}</td>
                    <td className="num">{formatDay(u.createdAt)}</td>
                    <td className="num">{u.lastSeenAt ? formatAgo(u.lastSeenAt) : "never"}</td>
                    <td className="r num">{u.riskFlags ? <strong>{u.riskFlags}</strong> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
