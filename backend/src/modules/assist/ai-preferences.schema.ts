import { z } from 'zod';
import { languageField } from '../../utils/language-names';
import { AI_PREFERENCE_LIMITS as L, ASSISTANT_ICONS, PRESET_IDS } from '../../domain/ai-preferences';

/** Names are one line; control characters and fence marks are refused rather than silently changed. */
// eslint-disable-next-line no-control-regex -- refusing control characters is the point
const NO_CONTROL = /^[^\u0000-\u001f\u007f]*$/;
const NO_FENCE = /^(?![\s\S]*(<<<|>>>))/;
const id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, 'id must be 1-40 letters, digits, - or _');
const name = (max: number) =>
  z.string().trim().min(1, 'name is required').max(max, `name must not exceed ${max} characters`)
    .regex(NO_CONTROL, 'name must be one line');
const instruction = (max: number, required: boolean) => {
  const s = z.string().trim().max(max, `instruction must not exceed ${max} characters`)
    .regex(NO_FENCE, 'instruction must not contain <<< or >>>');
  return required ? s.min(1, 'instruction is required') : s;
};

export const customToneSchema = z.object({
  id: id.optional(),
  name: name(L.toneName),
  instruction: instruction(L.instruction, true),
}).strict();

export const customAssistantSchema = z.object({
  id: id.optional(),
  name: name(L.assistantName),
  icon: z.enum(ASSISTANT_ICONS).default('sparkle'),
  instruction: instruction(L.assistantInstruction, false).default(''),
  presetId: z.enum(PRESET_IDS).optional(),
}).strict().refine((a) => a.presetId !== undefined || a.instruction.length > 0, {
  message: 'an assistant needs an instruction or a presetId',
  path: ['instruction'],
});

export const updateAiPreferencesSchema = z.object({
  tones: z.array(customToneSchema).max(L.tones, `at most ${L.tones} tones`).optional(),
  grammarNotes: instruction(L.grammarNotes, false).optional(),
  assistants: z.array(customAssistantSchema).max(L.assistants, `at most ${L.assistants} assistants`).optional(),
}).strict().refine((b) => b.tones !== undefined || b.grammarNotes !== undefined || b.assistants !== undefined, {
  message: 'send tones, grammarNotes or assistants',
}).refine((b) => !b.tones || new Set(b.tones.filter((t) => t.id).map((t) => t.id)).size === b.tones.filter((t) => t.id).length, {
  message: 'tone ids must be unique', path: ['tones'],
}).refine((b) => !b.assistants || new Set(b.assistants.filter((a) => a.id).map((a) => a.id)).size === b.assistants.filter((a) => a.id).length, {
  message: 'assistant ids must be unique', path: ['assistants'],
});

export type UpdateAiPreferencesDto = z.infer<typeof updateAiPreferencesSchema>;

/** POST /v1/tone/custom */
export const customToneRunSchema = z.object({
  text: z.string().trim().min(1, 'text is required').max(3000, 'text must not exceed 3000 characters'),
  toneId: id,
  variations: z.number().int().min(1).max(5).default(3),
  fresh: z.boolean().default(false),
});
export type CustomToneRunDto = z.infer<typeof customToneRunSchema>;

/** POST /v1/assist/run */
export const assistantRunSchema = z.object({
  text: z.string().trim().min(1, 'text is required').max(3000, 'text must not exceed 3000 characters'),
  assistantId: id.optional(),
  presetId: z.enum(PRESET_IDS).optional(),
  language: languageField({ allowAuto: true }).default('auto'),
}).refine((b) => (b.assistantId === undefined) !== (b.presetId === undefined), {
  message: 'send exactly one of assistantId or presetId',
});
export type AssistantRunDto = z.infer<typeof assistantRunSchema>;
