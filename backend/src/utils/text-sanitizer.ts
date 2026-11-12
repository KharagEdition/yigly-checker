/**
 * Text input sanitization utilities.
 *
 * Provides security-focused text cleaning to prevent:
 * - Null byte injection attacks
 * - Unicode normalization issues
 * - Control character breaking
 * - Excessive line lengths
 */

import { AppError } from '../middleware/error.middleware';

export interface SanitizeOptions {
  maxLength: number;
  maxLineLength?: number;
}

/**
 * Sanitize user-provided text input.
 */
export function sanitizeInput(
  text: string,
  options: SanitizeOptions
): string {
  const {
    maxLength,
    maxLineLength = 10000,
  } = options;

  let cleaned = text;

  // Remove null bytes
  cleaned = cleaned.replace(/\0/g, '');

  // Normalize unicode to NFC
  cleaned = cleaned.normalize('NFC');

  // Remove control characters except newlines, tabs, and carriage returns
  // eslint-disable-next-line no-control-regex -- stripping control chars is the point
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  // Limit line length
  if (maxLineLength > 0) {
    const lines = cleaned.split('\n');
    const truncatedLines = lines.map((line) => {
      if (line.length > maxLineLength) {
        return `${line.slice(0, maxLineLength)}... [truncated]`;
      }
      return line;
    });
    cleaned = truncatedLines.join('\n');
  }

  // Enforce maximum length
  if (cleaned.length > maxLength) {
    throw new AppError(
      'INVALID_INPUT',
      `Text exceeds maximum length of ${maxLength} characters. Provided: ${cleaned.length} characters.`,
      400
    );
  }

  return cleaned;
}

/**
 * Sanitize text for AI processing.
 */
export function sanitizeForAi(text: string, maxLength: number): string {
  return sanitizeInput(text, {
    maxLength,
    maxLineLength: 10000,
  });
}

/**
 * Sanitize single-line text (e.g., titles, names).
 */
export function sanitizeSingleLine(text: string, maxLength: number): string {
  let cleaned = sanitizeInput(text, {
    maxLength,
    maxLineLength: maxLength,
  });

  cleaned = cleaned.replace(/[\n\r]/g, ' ').trim();
  return cleaned;
}

/**
 * Detect if text contains suspicious patterns.
 */
export function detectSuspiciousPatterns(text: string): string[] {
  const patterns: string[] = [];

  // A 10+ char chunk immediately repeated 5+ more times.
  if (/(.{10,}?)\1{5,}/.test(text)) {
    patterns.push('excessive_repetition');
  }

  if (/\0/.test(text)) {
    patterns.push('null_bytes');
  }

  // eslint-disable-next-line no-control-regex -- counting control chars is the point
  const controlCharCount = (text.match(/[\x00-\x1F\x7F]/g) || []).length;
  if (controlCharCount > text.length * 0.1) {
    patterns.push('excessive_control_chars');
  }

  return patterns;
}
