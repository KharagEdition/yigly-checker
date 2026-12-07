/**
 * My tones, grammar notes and My assistants (A4, A5; Premium): what a user saves with the account.
 * Stored at users/{uid}/settings/ai (deleted with the account by account.service's recursive delete).
 *
 * Everything here is user-written text that later goes into prompts. The server treats it as data:
 * it is length-limited, single-line where it is a name, fenced in the prompt, and always placed BELOW
 * our own rules (modules/assist/custom.prompt.ts).
 */
export const AI_PREFERENCE_LIMITS = {
  tones: 10,
  toneName: 30,
  instruction: 300,
  grammarNotes: 300,
  assistants: 20,
  assistantName: 30,
  assistantInstruction: 500,
} as const;

export const ASSISTANT_ICONS = ['sparkle', 'caption', 'letter', 'notes', 'mail', 'summary', 'explain', 'pen', 'list', 'chat'] as const;
export type AssistantIcon = (typeof ASSISTANT_ICONS)[number];

export interface CustomTone {
  id: string;
  name: string;
  instruction: string;
}

export interface CustomAssistant {
  id: string;
  name: string;
  icon: AssistantIcon;
  /** The user's own instruction; empty when the assistant is one of our presets. */
  instruction: string;
  presetId?: PresetId;
}

export interface AiPreferences {
  tones: CustomTone[];
  grammarNotes: string;
  assistants: CustomAssistant[];
  updatedAt?: string;
}

export const EMPTY_AI_PREFERENCES: AiPreferences = { tones: [], grammarNotes: '', assistants: [] };

/**
 * Our ready list (owner, 2026-12-07): our own names only, never another product's. Summary and
 * Explain run the More tab's prompts; the others run with our instruction below.
 */
export const PRESET_IDS = ['caption', 'formal_tibetan_letter', 'study_notes', 'email_reply', 'summary', 'explain'] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export interface Preset {
  id: PresetId;
  name: string;
  icon: AssistantIcon;
  description: string;
  /** Languages the preset writes in: a Tibetan-only preset follows the Tibetan flag. */
  languages: readonly ('en' | 'bo')[];
  /** Our instruction (server-side only, never sent to the apps). Null: runs a More-tab action. */
  instruction: string | null;
  /** Output language: the text's own, or always this one. */
  outputLanguage?: 'bo';
}

export const PRESETS: readonly Preset[] = [
  {
    id: 'caption',
    name: 'Caption',
    icon: 'caption',
    description: 'A short caption for a photo or post from your notes.',
    languages: ['en', 'bo'],
    instruction: 'Write a short social media caption (one or two lines) from the text: lively, natural, at most two emoji, no hashtags unless the text has them. Keep every name and fact.',
  },
  {
    id: 'formal_tibetan_letter',
    name: 'Formal Tibetan letter',
    icon: 'letter',
    description: 'Turns your notes into a formal letter in Tibetan.',
    languages: ['bo'],
    instruction: 'Write a formal Tibetan letter from the notes: a respectful opening to the addressee, the points of the notes in order, a respectful closing. Use the honorific register (ཞེ་ས།) for the addressee and humble forms for the writer. Do not invent names, dates or facts; leave the letter general where the notes are.',
    outputLanguage: 'bo',
  },
  {
    id: 'study_notes',
    name: 'Study notes',
    icon: 'notes',
    description: 'Short study notes with the key points of a text.',
    languages: ['en', 'bo'],
    instruction: 'Turn the text into short study notes: the key points as short lines, each starting with "- ", in the order of the text, then one line with the main idea. Keep terms, names and numbers exactly. Add nothing that is not in the text.',
  },
  {
    id: 'email_reply',
    name: 'Email reply',
    icon: 'mail',
    description: 'A polite email reply to the email you paste.',
    languages: ['en'],
    instruction: 'The text is an email the writer received. Write the writer\'s polite reply: a greeting, a short answer to each question or request in the email, and a short closing. Agree to nothing and invent no dates, prices or facts; where the answer needs a fact only the writer knows, keep it general.',
  },
  {
    id: 'summary',
    name: 'Summary',
    icon: 'summary',
    description: 'A long message in a few short lines.',
    languages: ['en', 'bo'],
    instruction: null,
  },
  {
    id: 'explain',
    name: 'Explain',
    icon: 'explain',
    description: 'Explains a word or sentence simply.',
    languages: ['en', 'bo'],
    instruction: null,
  },
];

export function presetById(id: string): Preset | undefined {
  return PRESETS.find((p) => p.id === id);
}

/** What the apps see of a preset: never our instruction. */
export function publicPreset(p: Preset) {
  return { id: p.id, name: p.name, icon: p.icon, description: p.description, languages: p.languages };
}
