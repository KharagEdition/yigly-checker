// Content script (plan §5.1): field detection, pill, underlines, card. Runs in every frame, because
// many editors live in iframes. Never holds a token; asks the worker through named actions only.
import { browser } from "wxt/browser";
import { Controller } from "../src/content/controller";
import { ask } from "../src/ui/ask";

export default defineContentScript({
  matches: ["https://*/*", "http://*/*"],
  allFrames: true,
  runAt: "document_idle",
  async main() {
    const settings = await browser.storage.local.get("settings.autoCheck");
    const controller = new Controller({
      ask,
      openPlans: () => window.open(`${__YIGLY_WEBSITE__}/#pricing`, "_blank", "noopener"),
      autoCheck: () => settings["settings.autoCheck"] === true,
    });
    controller.start();
  },
});
