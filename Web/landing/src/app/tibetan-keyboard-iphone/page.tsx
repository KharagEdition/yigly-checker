// /tibetan-keyboard-iphone: the Yigly keyboard for iPhone (built, coming to the App Store).

import InfoPageView from "@/components/keyboard/InfoPageView";
import { getInfoPage, infoMetadata } from "@/data/keyboard-pages";

const SLUG = "tibetan-keyboard-iphone";

export const metadata = infoMetadata(SLUG);

export default function TibetanKeyboardIphonePage() {
  return <InfoPageView page={getInfoPage(SLUG)} />;
}
