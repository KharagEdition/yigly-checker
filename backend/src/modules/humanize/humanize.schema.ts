import { z } from 'zod';
import { languageField } from '../../utils/language-names';

export const HUMANIZE_VOICES = ['natural', 'scholar', 'storyteller', 'concise', 'custom'] as const;
export type HumanizeVoice = (typeof HUMANIZE_VOICES)[number];

/** A shorter sample gives the model too little style to copy. */
export const MIN_VOICE_SAMPLE_LENGTH = 50;

export const humanizeSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(1, 'text is required')
      .max(3000, 'text must not exceed 3000 characters'),
    voice: z
      .enum(HUMANIZE_VOICES, {
        errorMap: () => ({ message: `voice must be one of: ${HUMANIZE_VOICES.join(', ')}` }),
      })
      .default('natural'),
    voiceSample: z
      .string()
      .trim()
      .max(1500, 'voiceSample must not exceed 1500 characters')
      .optional(),
    language: languageField({ allowAuto: true }).default('auto'),
  })
  .refine((d) => d.voice !== 'custom' || (d.voiceSample?.length ?? 0) >= MIN_VOICE_SAMPLE_LENGTH, {
    message: `voiceSample of at least ${MIN_VOICE_SAMPLE_LENGTH} characters is required when voice is "custom"`,
    path: ['voiceSample'],
  });

export type HumanizeDto = z.infer<typeof humanizeSchema>;
