// ============================================
// Editor decorations: issue underlines and larger Tibetan text.
// Issues are kept by the page (with document positions); this extension only draws them.
// ============================================

import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";

export interface DrawnIssue {
  id: string;
  from: number;
  to: number;
  kind: "correctness" | "clarity";
}

interface HighlightState {
  issues: DrawnIssue[];
  activeId: string | null;
}

export const highlightKey = new PluginKey<DecorationSet>("yigly-highlights");
const tibetanKey = new PluginKey<DecorationSet>("yigly-tibetan");
const TIBETAN_RUN = /[ༀ-࿿]+(?:[\sༀ-࿿]*[ༀ-࿿])?/g;

function issueDecorations(doc: PMNode, { issues, activeId }: HighlightState): DecorationSet {
  const decos: Decoration[] = [];
  for (const issue of issues) {
    if (issue.from < 0 || issue.to > doc.content.size) continue;
    const cls = `yg-issue${issue.kind === "clarity" ? " clarity" : ""}${issue.id === activeId ? " active" : ""}`;
    if (issue.to > issue.from) {
      decos.push(Decoration.inline(issue.from, issue.to, { class: cls, "data-issue": issue.id }));
    } else {
      // Something to insert (e.g. a missing comma): a small marker at that point.
      decos.push(
        Decoration.widget(issue.from, () => {
          const el = document.createElement("span");
          el.className = "yg-insert";
          el.dataset.issue = issue.id;
          return el;
        }, { key: `ins-${issue.id}-${issue.id === activeId}` }),
      );
    }
  }
  return DecorationSet.create(doc, decos);
}

function tibetanDecorations(doc: PMNode): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    for (const m of node.text.matchAll(TIBETAN_RUN)) {
      const from = pos + (m.index ?? 0);
      decos.push(Decoration.inline(from, from + m[0].length, { class: "yg-bo" }));
    }
  });
  return DecorationSet.create(doc, decos);
}

export interface HighlightOptions {
  onIssueClick: (id: string) => void;
}

export const Highlights = Extension.create<HighlightOptions>({
  name: "yiglyHighlights",

  addOptions() {
    return { onIssueClick: () => {} };
  },

  addProseMirrorPlugins() {
    const onIssueClick = () => this.options.onIssueClick;
    return [
      new Plugin<DecorationSet>({
        key: highlightKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, set) {
            const next = tr.getMeta(highlightKey) as HighlightState | undefined;
            if (next) return issueDecorations(tr.doc, next);
            return set.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations(state) {
            return highlightKey.getState(state);
          },
          handleClick(_view, _pos, event) {
            const el = (event.target as HTMLElement | null)?.closest?.("[data-issue]") as HTMLElement | null;
            if (el?.dataset.issue) {
              onIssueClick()(el.dataset.issue);
              return false;
            }
            return false;
          },
        },
      }),
      new Plugin<DecorationSet>({
        key: tibetanKey,
        state: {
          init: (_config, state) => tibetanDecorations(state.doc),
          apply: (tr, set) => (tr.docChanged ? tibetanDecorations(tr.doc) : set),
        },
        props: {
          decorations(state) {
            return tibetanKey.getState(state);
          },
        },
      }),
    ];
  },
});
