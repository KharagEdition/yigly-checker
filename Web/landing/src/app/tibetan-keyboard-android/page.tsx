// /tibetan-keyboard-android: the Yigly keyboard on Android (live on Google Play).

import InfoPageView from "@/components/keyboard/InfoPageView";
import { getInfoPage, infoMetadata } from "@/data/keyboard-pages";

const SLUG = "tibetan-keyboard-android";

export const metadata = infoMetadata(SLUG);

export default function TibetanKeyboardAndroidPage() {
  return <InfoPageView page={getInfoPage(SLUG)} />;
}
