/**
 * Token accounting for AI providers.
 *
 * Providers report exact usage on completion; while streaming (or when a
 * provider omits usage) we fall back to a deterministic estimate so quota
 * enforcement never depends on the network behaving perfectly.
 *
 * The estimator is intentionally conservative for non-Latin scripts: Arabic,
 * CJK and emoji tokenise far denser than English prose.
 */

const LATIN_CHARS_PER_TOKEN = 4;
const DENSE_CHARS_PER_TOKEN = 1.6;

const DENSE_SCRIPT =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF]/;

export function estimateTokens(text: string): number {
  if (!text) return 0;

  let latin = 0;
  let dense = 0;

  for (const char of text) {
    if (DENSE_SCRIPT.test(char)) dense += 1;
    else latin += 1;
  }

  const estimated = latin / LATIN_CHARS_PER_TOKEN + dense / DENSE_CHARS_PER_TOKEN;
  return Math.max(1, Math.ceil(estimated));
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimated: boolean;
}

export function buildUsage(input: {
  promptText: string;
  completionText: string;
  reportedPrompt?: number | null;
  reportedCompletion?: number | null;
}): TokenUsage {
  const promptTokens =
    typeof input.reportedPrompt === "number" && input.reportedPrompt > 0
      ? input.reportedPrompt
      : estimateTokens(input.promptText);

  const completionTokens =
    typeof input.reportedCompletion === "number" && input.reportedCompletion > 0
      ? input.reportedCompletion
      : estimateTokens(input.completionText);

  const estimated =
    !(typeof input.reportedPrompt === "number" && input.reportedPrompt > 0) ||
    !(typeof input.reportedCompletion === "number" && input.reportedCompletion > 0);

  return {
    promptTokens,
    completionTokens,
    totalTokens: promptTokens + completionTokens,
    estimated,
  };
}

/** Trims input to the model context budget without cutting mid-word. */
export function clampContext(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const slice = text.slice(0, maxChars);
  const lastBreak = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(" "));
  return (lastBreak > maxChars * 0.6 ? slice.slice(0, lastBreak) : slice).trimEnd();
}
