// /wylie-to-tibetan: a free Wylie (EWTS) → Tibetan Unicode converter that runs in the browser
// (src/lib/wylie, the keyboards' converter, tested against shared/keyboard-fixtures). No API call.

import InfoPageView from "@/components/keyboard/InfoPageView";
import WylieConverter from "@/components/keyboard/WylieConverter";
import { getInfoPage, infoMetadata } from "@/data/keyboard-pages";

const SLUG = "wylie-to-tibetan";

export const metadata = infoMetadata(SLUG);

export default function WylieToTibetanPage() {
  return (
    <InfoPageView page={getInfoPage(SLUG)}>
      <WylieConverter />
    </InfoPageView>
  );
}
