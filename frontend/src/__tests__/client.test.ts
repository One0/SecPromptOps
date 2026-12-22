import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  createPrompt,
  deletePrompt,
  listPrompts,
  updatePrompt,
} from "../api/client";
import type { PromptItem } from "../types/api";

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
  it("supports list, create, update, and delete calls", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse([SAMPLE_PROMPT]))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_PROMPT, 201))
      .mockResolvedValueOnce(jsonResponse({ ...SAMPLE_PROMPT, is_favorite: true }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    const items = await listPrompts();
    expect(items).toHaveLength(1);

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

    const deleted = await deletePrompt("p-1");
    expect(deleted).toBeUndefined();
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/v1/prompts/p-1",
      expect.objectContaining({ method: "DELETE" }),
    );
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
