// /download: every way to use Yigly Checker, with its status. "Coming soon" turns into a button by
// itself once the store link or installer is configured (src/data/apps.ts, src/lib/config.ts).

import InfoPageView from "@/components/keyboard/InfoPageView";
import AppsList from "@/components/keyboard/AppsList";
import { WindowsAppStructuredData } from "@/components/seo/StructuredData";
import { appChannels } from "@/data/apps";
import { getInfoPage, infoMetadata } from "@/data/keyboard-pages";
import { APP_STORE_URL, CHROME_EXTENSION_URL, PLAY_STORE_URL, WINDOWS_DOWNLOAD_URL, WINDOWS_INSTALLER } from "@/lib/config";

const SLUG = "download";

export const metadata = infoMetadata(SLUG);

export default function DownloadPage() {
  const channels = appChannels({
    playStoreUrl: PLAY_STORE_URL,
    appStoreUrl: APP_STORE_URL,
    windowsDownloadUrl: WINDOWS_DOWNLOAD_URL,
    chromeExtensionUrl: CHROME_EXTENSION_URL,
  });
  return (
    <>
      <WindowsAppStructuredData href={WINDOWS_DOWNLOAD_URL} installer={WINDOWS_INSTALLER} />
      <InfoPageView page={getInfoPage(SLUG)}>
        <AppsList channels={channels} installer={WINDOWS_INSTALLER} />
      </InfoPageView>
    </>
  );
}
