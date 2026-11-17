// Content script: field detection, pill, underlines (plan §5.1). Filled in by later PRs.
export default defineContentScript({
  matches: ["https://*/*", "http://*/*"],
  allFrames: true,
  runAt: "document_idle",
  main() {
    // Nothing yet.
  },
});
