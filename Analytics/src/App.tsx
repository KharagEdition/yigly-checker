import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { shouldRetry } from "./api/hooks";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { BUILT, Shell } from "./components/Shell";
import type { ConfigResult } from "./config";
import { useRoute } from "./lib/useRoute";
import { FunnelScreen } from "./screens/Funnel";
import { ComingSoon, ConfigError, Loading, NoAccess, SignIn } from "./screens/Gates";
import { Overview } from "./screens/Overview";
import { UsersScreen } from "./screens/Users";
import { BotsScreen, ErrorsScreen, PaymentsScreen, UsageScreen } from "./screens/Ops";
import { RetentionScreen } from "./screens/Retention";
import { RulesVsAiScreen } from "./screens/RulesVsAi";
import { VisitSourcesScreen } from "./screens/VisitSources";
import { WhoWhereScreen } from "./screens/WhoWhere";
import { ProvidersScreen, SpeedScreen, WaitingScreen } from "./screens/Speed";

function Screens() {
  const { state, sample, signIn, signOut, retry } = useAuth();
  const qc = useQueryClient();
  const [route, go] = useRoute();
  const out = async () => {
    await signOut();
    qc.clear(); // also cleared by AuthProvider when the user becomes null
  };

  if (state.phase === "loading") return <Loading what="Loading…" />;
  if (state.phase === "signed_out") return <SignIn onSignIn={() => void signIn()} error={state.error} />;
  if (state.phase === "checking") return <Loading what="Checking your staff access…" />;
  const access = state.access;
  if (access.kind === "signed_out") return <SignIn onSignIn={() => void signIn()} error={null} />;
  if (access.kind === "not_staff") return <NoAccess message={access.message} onSignOut={sample ? undefined : () => void out()} />;
  if (access.kind === "error") {
    return <NoAccess message={access.message} requestId={access.requestId} onRetry={retry} onSignOut={sample ? undefined : () => void out()} />;
  }

  const screen = route.screen;
  return (
    <Shell screen={screen} me={access.me} sample={sample} onSignOut={sample ? undefined : () => void out()}>
      {screen === "overview" && <Overview />}
      {screen === "funnel" && <FunnelScreen route={route} go={(p) => go("funnel", p)} />}
      {screen === "sources" && <VisitSourcesScreen route={route} go={(p) => go("sources", p)} />}
      {screen === "retention" && <RetentionScreen route={route} go={(p) => go("retention", p)} />}
      {screen === "users" && <UsersScreen route={route} />}
      {screen === "rules" && <RulesVsAiScreen route={route} go={(p) => go("rules", p)} />}
      {screen === "where" && <WhoWhereScreen />}
      {screen === "bots" && <BotsScreen />}
      {screen === "usage" && <UsageScreen />}
      {screen === "errors" && <ErrorsScreen />}
      {screen === "payments" && <PaymentsScreen />}
      {screen === "speed" && <SpeedScreen route={route} go={(p) => go("speed", p)} />}
      {screen === "providers" && <ProvidersScreen route={route} go={(p) => go("providers", p)} />}
      {screen === "waiting" && <WaitingScreen route={route} go={(p) => go("waiting", p)} />}
      {!BUILT.has(screen) && <ComingSoon screen={screen} />}
    </Shell>
  );
}

export function App({ config }: { config: ConfigResult }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: shouldRetry, staleTime: 5 * 60_000, refetchOnWindowFocus: false },
        },
      }),
  );
  if (!config.ok) return <ConfigError problems={config.problems} />;
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider config={config.config}>
        <Screens />
      </AuthProvider>
    </QueryClientProvider>
  );
}
