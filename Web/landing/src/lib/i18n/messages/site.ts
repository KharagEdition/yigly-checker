// ============================================
// Website text (navigation, home page, pricing, FAQ, footer, sign-in).
// Keys are "area.name". Tibetan needs a native speaker's review before it is final.
// ============================================

const en = {
  "nav.writing": "Writing",
};

const bo: Record<keyof typeof en, string> = {
  "nav.writing": "ཡིག་རྩོམ།",
};

export const siteMessages = { en, bo };
