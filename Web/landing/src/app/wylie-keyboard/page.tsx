// /wylie-keyboard: what Wylie is, and how typing Wylie on the Yigly keyboard gives Tibetan script.

import InfoPageView from "@/components/keyboard/InfoPageView";
import { getInfoPage, infoMetadata } from "@/data/keyboard-pages";

const SLUG = "wylie-keyboard";

export const metadata = infoMetadata(SLUG);

export default function WylieKeyboardPage() {
  return <InfoPageView page={getInfoPage(SLUG)} />;
}
