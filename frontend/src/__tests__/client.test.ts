import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  createPlaybook,
  createPlaybookRun,
  createPrompt,
  deletePlaybook,
  deletePrompt,
  listPlaybookRuns,
  listPlaybooks,
  listPrompts,
  updatePlaybook,
  updatePrompt,
} from "../api/client";
import type { PlaybookItem, PlaybookRunItem, PromptItem } from "../types/api";

const SAMPLE_PROMPT: PromptItem = {
  id: "p-1",
  title: "AuthZ Audit",
  category: "AppSec",
  description: "Review access control checks.",
  template: "Audit {{code}}",
  tags: ["owasp"],
  variables: ["code"],
  is_favorite: false,
  created_at: "2026-12-22T12:00:00",
  updated_at: "2026-12-22T12:00:00",
};

const SAMPLE_PLAYBOOK: PlaybookItem = {
  id: "pb-1",
  title: "PR Security Review",
  category: "AppSec",
  description: "Two-step code review workflow.",
  steps: [
    {
      id: "s-1",
      prompt_id: "p-1",
      position: 0,
      title: "Audit",
      goal: "Find issues.",
      prompt_title: "AuthZ Audit",
      prompt_category: "AppSec",
      prompt_variables: ["code"],
    },
    {
      id: "s-2",
      prompt_id: "p-1",
      position: 1,
      title: "Summary",
      goal: "Write PR comment.",
      prompt_title: "AuthZ Audit",
      prompt_category: "AppSec",
      prompt_variables: ["code"],
    },
  ],
  created_at: "2026-12-22T12:00:00",
  updated_at: "2026-12-22T12:00:00",
};

const SAMPLE_RUN: PlaybookRunItem = {
  id: "run-1",
  playbook_id: "pb-1",
  status: "completed",
  steps_output: { "s-1": "Finding A" },
  markdown_report: "# Playbook Run Report: PR Security Review",
  created_at: "2026-12-22T12:15:00",
  completed_at: "2026-12-22T12:15:00",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("API client", () => {
  it("supports prompt list, create, update, and delete calls", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([SAMPLE_PROMPT]))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_PROMPT, 201))
      .mockResolvedValueOnce(jsonResponse({ ...SAMPLE_PROMPT, is_favorite: true }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    expect(await listPrompts()).toHaveLength(1);

    const created = await createPrompt({
      title: SAMPLE_PROMPT.title,
      category: SAMPLE_PROMPT.category,
      description: SAMPLE_PROMPT.description,
      template: SAMPLE_PROMPT.template,
      tags: SAMPLE_PROMPT.tags,
      is_favorite: false,
    });
    expect(created.id).toBe("p-1");

    const updated = await updatePrompt("p-1", { is_favorite: true });
    expect(updated.is_favorite).toBe(true);

    expect(await deletePrompt("p-1")).toBeUndefined();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/prompts/p-1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("supports playbook CRUD and run history calls", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([SAMPLE_PLAYBOOK]))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_PLAYBOOK, 201))
      .mockResolvedValueOnce(jsonResponse({ ...SAMPLE_PLAYBOOK, title: "Updated PB" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(jsonResponse([SAMPLE_RUN]))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_RUN, 201));
    vi.stubGlobal("fetch", fetchMock);

    expect(await listPlaybooks()).toHaveLength(1);
    const payload = {
      title: "PR Security Review",
      category: "AppSec" as const,
      description: "Two-step workflow.",
      steps: [
        { prompt_id: "p-1", title: "Audit", goal: "Find issues." },
        { prompt_id: "p-1", title: "Summary", goal: "Write summary." },
      ],
    };
    expect((await createPlaybook(payload)).id).toBe("pb-1");
    expect((await updatePlaybook("pb-1", payload)).title).toBe("Updated PB");
    expect(await deletePlaybook("pb-1")).toBeUndefined();
    expect(await listPlaybookRuns("pb-1")).toHaveLength(1);
    expect((await createPlaybookRun("pb-1", { steps_output: { "s-1": "ok" } })).id).toBe("run-1");
  });

  it("maps structured backend error envelopes to ApiError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ error: { code: "PROMPT_IN_USE", message: "Linked to playbook." } }, 409),
      ),
    );

    await expect(deletePrompt("p-1")).rejects.toMatchObject({
      name: "ApiError",
      status: 409,
      code: "PROMPT_IN_USE",
      message: "Linked to playbook.",
    });
  });

  it("maps FastAPI default 422 validation errors and non-JSON proxy failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse({ detail: [{ msg: "field required" }] }, 422))
        .mockResolvedValueOnce(new Response("Bad Gateway", { status: 502 })),
    );

    await expect(listPrompts()).rejects.toMatchObject({
      status: 422,
      code: "VALIDATION_ERROR",
    });

    try {
      await listPrompts();
      expect.unreachable("Expected ApiError for HTTP 502");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toMatchObject({ status: 502, code: "NETWORK_ERROR" });
    }
  });
});
