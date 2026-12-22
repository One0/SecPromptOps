import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import type { PromptItem } from "../types/api";

const SAMPLE_PROMPTS: PromptItem[] = [
  {
    id: "p-1",
    title: "Phishing Header Extractor",
    category: "SOC",
    description: "Inspect SPF/DKIM alignment and extract IOCs.",
    template: "Lang: {{language}}\nHeaders:\n{{raw_headers}}",
    tags: ["phishing", "ioc"],
    variables: ["language", "raw_headers"],
    is_favorite: true,
    created_at: "2026-12-22T12:00:00",
    updated_at: "2026-12-22T12:00:00",
  },
  {
    id: "p-2",
    title: "OWASP API Audit",
    category: "AppSec",
    description: "Review endpoints for BOLA and injection.",
    template: "Audit {{endpoint_code}}",
    tags: ["owasp"],
    variables: ["endpoint_code"],
    is_favorite: false,
    created_at: "2026-12-22T12:05:00",
    updated_at: "2026-12-22T12:05:00",
  },
];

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

describe("SecPromptOps App — Prompt Library", () => {
  it("loads prompts, filters categories, fills variables, and toggles hygiene wrapper", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse(SAMPLE_PROMPTS)));

    render(<App />);

    expect(await screen.findByRole("heading", { name: "Phishing Header Extractor" })).toBeInTheDocument();
    expect(screen.getByText("0/2 variables filled")).toBeInTheDocument();

    await user.type(screen.getByLabelText("{{language}}"), "English");
    await user.type(screen.getByLabelText("{{raw_headers}}"), "From: alert@example.com");

    expect(screen.getByText("2/2 variables filled")).toBeInTheDocument();
    const preview = screen.getByTestId("rendered-preview");
    expect(preview.textContent).toContain('<untrusted_input name="raw_headers">');

    await user.click(screen.getByRole("checkbox", { name: "Enabled" }));
    expect(preview.textContent).not.toContain("<untrusted_input");

    await user.click(screen.getByRole("button", { name: "AppSec" }));
    expect(screen.getByRole("heading", { name: "OWASP API Audit" })).toBeInTheDocument();
  });

  it("creates a new prompt through the modal and displays detected variables", async () => {
    const user = userEvent.setup();
    const created: PromptItem = {
      id: "p-3",
      title: "Dockerfile Hardening Check",
      category: "DevSecOps",
      description: "Check container privileges and base images.",
      template: "Audit {{dockerfile}}",
      tags: ["docker", "ci"],
      variables: ["dockerfile"],
      is_favorite: false,
      created_at: "2026-12-22T12:10:00",
      updated_at: "2026-12-22T12:10:00",
    };

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return Promise.resolve(jsonResponse(created, 201));
      }
      return Promise.resolve(jsonResponse(SAMPLE_PROMPTS));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Phishing Header Extractor" });

    await user.click(screen.getByRole("button", { name: "+ New Prompt" }));
    await user.type(screen.getByLabelText("Title"), "Dockerfile Hardening Check");
    await user.selectOptions(screen.getByLabelText("Category"), "DevSecOps");
    await user.type(screen.getByLabelText("Tags (comma-separated)"), "Docker, ci");
    await user.type(
      screen.getByLabelText("Short Description"),
      "Check container privileges and base images.",
    );
    await user.type(screen.getByLabelText(/Prompt Template/), "Audit {{{{dockerfile}}}}");

    expect(screen.getByText("{{dockerfile}}")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save Prompt" }));

    expect(
      await screen.findByRole("heading", { name: "Dockerfile Hardening Check" }),
    ).toBeInTheDocument();
  });

  it("shows PROMPT_IN_USE error when deleting a prompt linked to a playbook", async () => {
    const user = userEvent.setup();
    vi.spyOn(window, "confirm").mockReturnValue(true);

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === "DELETE") {
        return Promise.resolve(
          jsonResponse(
            {
              error: {
                code: "PROMPT_IN_USE",
                message: "Cannot delete this prompt because it is referenced by one or more playbook steps.",
              },
            },
            409,
          ),
        );
      }
      return Promise.resolve(jsonResponse(SAMPLE_PROMPTS));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Phishing Header Extractor" });

    await user.click(screen.getByRole("button", { name: "Delete" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Cannot delete this prompt because it is referenced by one or more playbook steps.",
      );
    });
  });

  it("renders error state and retries when API fails", async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("Down", { status: 502 }))
      .mockResolvedValueOnce(jsonResponse(SAMPLE_PROMPTS));
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(await screen.findByText("Local API Connection Failed")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry Connection" }));
    expect(await screen.findByRole("heading", { name: "Phishing Header Extractor" })).toBeInTheDocument();
  });
});
