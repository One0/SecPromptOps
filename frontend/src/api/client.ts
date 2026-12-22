import type {
  ApiErrorEnvelope,
  PlaybookItem,
  PlaybookPayload,
  PlaybookRunCreatePayload,
  PlaybookRunItem,
  PromptCreatePayload,
  PromptItem,
  PromptUpdatePayload,
} from "../types/api";

const API_BASE = "/api/v1";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function parseError(response: Response): Promise<ApiError> {
  try {
    const data = (await response.json()) as ApiErrorEnvelope;
    if (data.error?.message) {
      return new ApiError(
        response.status,
        data.error.code ?? "API_ERROR",
        data.error.message,
      );
    }
    if (response.status === 422) {
      return new ApiError(
        422,
        "VALIDATION_ERROR",
        "Request validation failed. Check required fields and length limits.",
      );
    }
  } catch {
    // Non-JSON response (for example, Vite proxy error when FastAPI is stopped).
  }

  return new ApiError(
    response.status,
    "NETWORK_ERROR",
    `Could not complete request (HTTP ${response.status}). Ensure FastAPI is running on 127.0.0.1:8000.`,
  );
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init.headers,
    },
  });

  if (!response.ok) {
    throw await parseError(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export function listPrompts(signal?: AbortSignal): Promise<PromptItem[]> {
  return requestJson<PromptItem[]>("/prompts", { signal });
}

export function createPrompt(payload: PromptCreatePayload): Promise<PromptItem> {
  return requestJson<PromptItem>("/prompts", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updatePrompt(
  promptId: string,
  payload: PromptUpdatePayload,
): Promise<PromptItem> {
  return requestJson<PromptItem>(`/prompts/${encodeURIComponent(promptId)}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function deletePrompt(promptId: string): Promise<void> {
  return requestJson<void>(`/prompts/${encodeURIComponent(promptId)}`, {
    method: "DELETE",
  });
}

export function listPlaybooks(signal?: AbortSignal): Promise<PlaybookItem[]> {
  return requestJson<PlaybookItem[]>("/playbooks", { signal });
}

export function createPlaybook(payload: PlaybookPayload): Promise<PlaybookItem> {
  return requestJson<PlaybookItem>("/playbooks", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updatePlaybook(
  playbookId: string,
  payload: PlaybookPayload,
): Promise<PlaybookItem> {
  return requestJson<PlaybookItem>(`/playbooks/${encodeURIComponent(playbookId)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function deletePlaybook(playbookId: string): Promise<void> {
  return requestJson<void>(`/playbooks/${encodeURIComponent(playbookId)}`, {
    method: "DELETE",
  });
}

export function listPlaybookRuns(
  playbookId: string,
  signal?: AbortSignal,
): Promise<PlaybookRunItem[]> {
  return requestJson<PlaybookRunItem[]>(
    `/playbooks/${encodeURIComponent(playbookId)}/runs`,
    { signal },
  );
}

export function createPlaybookRun(
  playbookId: string,
  payload: PlaybookRunCreatePayload,
): Promise<PlaybookRunItem> {
  return requestJson<PlaybookRunItem>(
    `/playbooks/${encodeURIComponent(playbookId)}/runs`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}
