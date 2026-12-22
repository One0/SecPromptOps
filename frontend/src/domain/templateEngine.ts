/**
 * Safe client-side prompt template helper mirroring backend template_engine.py.
 *
 * Why duplicate this small pure module on the frontend?
 * Instant, zero-latency live preview as the analyst types, plus synchronous
 * clipboard writes that stay inside the click gesture across browsers.
 * No eval(), no HTML injection, and single-pass substitution prevent both
 * template execution and second-order placeholder replacement.
 */

const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_]{1,64})\s*\}\}/g;
const CLOSING_TAG_PATTERN = /<\/\s*untrusted_input/gi;

export const SAFE_INLINE_VARS: ReadonlySet<string> = new Set([
  "language",
  "audience",
  "time_window",
]);

function neutralizeDelimiterBreakout(value: string): string {
  return value.replace(CLOSING_TAG_PATTERN, "&lt;/untrusted_input");
}

export function extractVariables(template: string): string[] {
  const seen = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_PATTERN)) {
    const varName = match[1];
    if (varName) {
      seen.add(varName);
    }
  }
  return Array.from(seen);
}

export function countFilledVariables(
  variables: readonly string[],
  values: Readonly<Record<string, string>>,
): number {
  return variables.filter((name) => Boolean((values[name] ?? "").trim())).length;
}

export function renderTemplate(
  template: string,
  values: Readonly<Record<string, string>>,
  wrapUntrusted: boolean,
): string {
  return template.replace(PLACEHOLDER_PATTERN, (_fullMatch, rawName: string) => {
    const value = (values[rawName] ?? "").trim();
    if (!value) {
      return `{{${rawName}}}`;
    }
    if (wrapUntrusted && !SAFE_INLINE_VARS.has(rawName)) {
      const safeValue = neutralizeDelimiterBreakout(value);
      return `<untrusted_input name="${rawName}">\n${safeValue}\n</untrusted_input>`;
    }
    return value;
  });
}

export function parseTagsInput(rawInput: string): string[] {
  const seen = new Set<string>();
  for (const part of rawInput.split(",")) {
    const normalized = part.trim().toLowerCase();
    if (normalized) {
      seen.add(normalized);
    }
  }
  return Array.from(seen);
}
