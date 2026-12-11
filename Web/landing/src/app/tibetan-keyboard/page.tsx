// /tibetan-keyboard: the Yigly keyboard (Tibetan, Wylie, English) on Android and, soon, iPhone.

import InfoPageView from "@/components/keyboard/InfoPageView";
import { getInfoPage, infoMetadata } from "@/data/keyboard-pages";

const SLUG = "tibetan-keyboard";

export const metadata = infoMetadata(SLUG);

export default function TibetanKeyboardPage() {
  return <InfoPageView page={getInfoPage(SLUG)} />;
}
