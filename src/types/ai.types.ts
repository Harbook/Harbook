export type AiAction = "continue" | "rewrite" | "summarize" | "titles" | "outline" | "expand";
export type AiTone = "neutral" | "vivid" | "formal" | "friendly" | "academic" | "persuasive";
export type AiLength = "short" | "medium" | "long";

export interface AiQuota {
  periodStart: string;
  requestsUsed: number;
  requestsLimit: number;
  tokensUsed: number;
  tokensLimit: number;
  requestsRemaining: number;
  tokensRemaining: number;
  planKey: string | null;
  planName: string | null;
  provider: string;
  enabled: boolean;
  resetAt: string;
}

export interface AiSuggestRequest {
  action: AiAction;
  text: string;
  title?: string;
  tone?: AiTone;
  length?: AiLength;
  language?: string;
  instruction?: string;
}

export interface AiSuggestResult {
  usageId: string;
  action: AiAction;
  text: string;
  provider: string;
  model: string;
  tokens: {
    prompt: number;
    completion: number;
    total: number;
    estimated: boolean;
  };
  quota: {
    requestsRemaining: number;
    tokensRemaining: number;
  };
}

export interface AiFeedbackRequest {
  usageId?: string | null;
  rating: -1 | 1;
  comment?: string | null;
}

export interface CoverStyle {
  key:
    "literary" | "noir" | "fantasy" | "scifi" | "minimal" | "botanical" | "editorial" | "abstract";
  label: string;
}

export interface CoverMood {
  key: "warm" | "cool" | "moody" | "bright" | "monochrome" | "saturated";
  label: string;
}

export interface CoverGenerateRequest {
  title: string;
  subtitle?: string;
  excerpt?: string;
  category?: string;
  style?: CoverStyle["key"];
  mood?: CoverMood["key"];
  prompt?: string;
  negativePrompt?: string;
  width?: number;
  height?: number;
  steps?: number;
  guidanceScale?: number;
  seed?: number;
}

export interface CoverGenerateResult {
  usageId: string;
  coverUrl: string;
  thumbnailUrl: string;
  assetId: string;
  thumbnailAssetId: string;
  prompt: string;
  negativePrompt: string;
  seed: number;
  width: number;
  height: number;
  model: string;
  latencyMs: number;
  quota: {
    requestsRemaining: number;
    tokensRemaining: number;
  };
}
