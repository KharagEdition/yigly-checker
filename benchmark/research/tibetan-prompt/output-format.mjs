// The JSON answer the app parses (grammar.service.ts): fixed_text and honorific_register. Shared by every variant.
export const OUTPUT = `Return ONLY a JSON object, no markdown, no code fences, no other text:
{"fixed_text": "the whole corrected text", "honorific_register": "honorific | standard | casual | mixed | unknown"}
fixed_text is the complete text in Tibetan. If nothing is wrong, return the input unchanged.`;
