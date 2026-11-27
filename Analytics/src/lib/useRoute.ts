import { useCallback, useEffect, useState } from "react";
import { parseHash, toHash, type Route, type ScreenId } from "./route";

export function useRoute(): [Route, (screen: ScreenId, params?: Record<string, string | undefined>, rest?: string[]) => void] {
  const [route, setRoute] = useState<Route>(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const go = useCallback((screen: ScreenId, params: Record<string, string | undefined> = {}, rest: string[] = []) => {
    location.hash = toHash(screen, params, rest);
  }, []);
  return [route, go];
}
