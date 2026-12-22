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

export interface PlaybookStepInput {
  prompt_id: string;
  title: string;
  goal: string;
}

export interface PlaybookPayload {
  title: string;
  category: PromptCategory;
  description: string;
  steps: PlaybookStepInput[];
}

export interface PlaybookStep {
  id: string;
  prompt_id: string;
  position: number;
  title: string;
  goal: string;
  prompt_title: string;
  prompt_category: PromptCategory;
  prompt_variables: string[];
}

export interface PlaybookItem {
  id: string;
  title: string;
  category: PromptCategory;
  description: string;
  steps: PlaybookStep[];
  created_at: string;
  updated_at: string;
}

export type PlaybookRunStatus = "in_progress" | "completed";

export interface PlaybookRunCreatePayload {
  steps_output: Record<string, string>;
}

export interface PlaybookRunItem {
  id: string;
  playbook_id: string;
  status: PlaybookRunStatus;
  steps_output: Record<string, string>;
  markdown_report: string;
  created_at: string;
  completed_at: string | null;
}

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
  detail?: unknown;
}
