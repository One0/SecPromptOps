// Domain categories mirrored 1:1 from backend PromptCategory enum.
export const PROMPT_CATEGORIES = ["SOC", "AppSec", "DFIR", "DevSecOps", "Pentest"] as const;

export type PromptCategory = (typeof PROMPT_CATEGORIES)[number];

export interface PromptItem {
  id: string;
  title: string;
  category: PromptCategory;
  description: string;
  template: string;
  tags: string[];
  variables: string[];
  is_favorite: boolean;
  created_at: string;
  updated_at: string;
}

export interface PromptCreatePayload {
  title: string;
  category: PromptCategory;
  description: string;
  template: string;
  tags: string[];
  is_favorite: boolean;
}

export type PromptUpdatePayload = Partial<PromptCreatePayload>;

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
  detail?: unknown;
}
