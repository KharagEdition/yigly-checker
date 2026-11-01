// ============================================
// Writing editor text. Keys are "editor.name". Tibetan needs a native speaker's review.
// ============================================

const en = {
  "editor.review": "Review",
};

const bo: Record<keyof typeof en, string> = {
  "editor.review": "བསྐྱར་ཞིབ།",
};

export const editorMessages = { en, bo };
