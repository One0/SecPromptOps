import { render, screen, waitFor, within } from "@testing-library/react";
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

function defaultFetchMock(url: string): Promise<Response> {
  if (url.includes("/playbooks")) {
    return Promise.resolve(jsonResponse([]));
  }
  return Promise.resolve(jsonResponse(SAMPLE_PROMPTS));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  document.documentElement.setAttribute("data-theme", "dark");
});

describe("SecPromptOps App — Prompt Library", () => {
  it("loads prompts, filters categories, fills variables, and toggles hygiene wrapper", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(defaultFetchMock));

    render(<App />);

    expect(
      await screen.findByRole("heading", { name: "Phishing Header Extractor" }),
    ).toBeInTheDocument();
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

  it("supports search, '/' shortcut, favorites filter, card selection, and empty filter state", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(defaultFetchMock));

    render(<App />);
    await screen.findByRole("heading", { name: "Phishing Header Extractor" });

    await user.click(screen.getByRole("button", { name: /OWASP API Audit/ }));
    expect(screen.getByRole("heading", { name: "OWASP API Audit" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Favorites" }));
    expect(screen.getByRole("heading", { name: "Phishing Header Extractor" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All" }));

    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard("/");
    const searchInput = screen.getByLabelText("Search prompts");
    expect(searchInput).toHaveFocus();

    await user.type(searchInput, "owasp");
    expect(screen.getByRole("heading", { name: "OWASP API Audit" })).toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, "no-match-xyz");
    expect(screen.getByText("No prompts match this filter.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No prompt selected" })).toBeInTheDocument();

    const workbench = screen.getByRole("region", { name: "Prompt workbench" });
    await user.click(within(workbench).getByRole("button", { name: "+ New Prompt" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("copies raw template and rendered prompt, including fallback and error toast", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.spyOn(navigator.clipboard, "writeText");
    vi.stubGlobal("fetch", vi.fn(defaultFetchMock));

    render(<App />);
    await screen.findByRole("heading", { name: "Phishing Header Extractor" });

    await user.click(screen.getByRole("button", { name: "Copy Raw Template" }));
    expect(writeTextSpy).toHaveBeenCalledWith(SAMPLE_PROMPTS[0].template);
    expect(await screen.findByText("Raw template copied to clipboard")).toBeInTheDocument();

    writeTextSpy.mockRejectedValueOnce(new Error("Clipboard denied"));
    const originalDescriptor = Object.getOwnPropertyDescriptor(document, "execCommand");
    const execMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", { value: execMock, configurable: true });

    try {
      await user.click(screen.getByRole("button", { name: "Copy Rendered Prompt" }));
      expect(execMock).toHaveBeenCalledWith("copy");
      expect(await screen.findByText("Rendered prompt copied to clipboard")).toBeInTheDocument();

      writeTextSpy.mockRejectedValueOnce(new Error("Clipboard denied"));
      execMock.mockImplementationOnce(() => {
        throw new Error("execCommand unavailable");
      });
      await user.click(screen.getByRole("button", { name: "Copy Rendered Prompt" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Clipboard copy failed. Select the text manually.",
      );
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(document, "execCommand", originalDescriptor);
      } else {
        Reflect.deleteProperty(document, "execCommand");
      }
    }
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
      is_favorite: true,
      created_at: "2026-12-22T12:10:00",
      updated_at: "2026-12-22T12:10:00",
    };

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes("/playbooks")) {
        return Promise.resolve(jsonResponse([]));
      }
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
    await user.click(screen.getByRole("checkbox", { name: "Pin to Favorites" }));

    expect(screen.getByText("{{dockerfile}}")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save Prompt" }));

    expect(
      await screen.findByRole("heading", { name: "Dockerfile Hardening Check" }),
    ).toBeInTheDocument();
  });

  it("edits an existing prompt, validates blank input, handles save failure, and closes with Esc", async () => {
    const user = userEvent.setup();
    const updated: PromptItem = {
      ...SAMPLE_PROMPTS[0],
      title: "Updated Header Extractor",
    };

    let patchAttempts = 0;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes("/playbooks")) {
        return Promise.resolve(jsonResponse([]));
      }
      if (init?.method === "PATCH") {
        patchAttempts += 1;
        if (patchAttempts === 1) {
          return Promise.resolve(
            jsonResponse({ error: { code: "INTERNAL_ERROR", message: "Save failed." } }, 500),
          );
        }
        return Promise.resolve(jsonResponse(updated));
      }
      return Promise.resolve(jsonResponse(SAMPLE_PROMPTS));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Phishing Header Extractor" });

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("heading", { name: "Edit Cybersecurity Prompt" })).toBeInTheDocument();

    const titleInput = screen.getByLabelText("Title");
    await user.clear(titleInput);
    await user.type(titleInput, "   ");
    await user.click(screen.getByRole("button", { name: "Update Prompt" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Title, short description, and prompt template are required.",
    );

    await user.clear(titleInput);
    await user.type(titleInput, "Updated Header Extractor");
    await user.click(screen.getByRole("button", { name: "Update Prompt" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Save failed.");

    await user.click(screen.getByRole("button", { name: "Update Prompt" }));
    expect(
      await screen.findByRole("heading", { name: "Updated Header Extractor" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("toggles favorite status and handles favorite update error", async () => {
    const user = userEvent.setup();
    let patchAttempts = 0;
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes("/playbooks")) {
        return Promise.resolve(jsonResponse([]));
      }
      if (init?.method === "PATCH") {
        patchAttempts += 1;
        if (patchAttempts === 1) {
          return Promise.resolve(jsonResponse({ ...SAMPLE_PROMPTS[0], is_favorite: false }));
        }
        return Promise.resolve(
          jsonResponse({ error: { code: "INTERNAL_ERROR", message: "Favorite failed." } }, 500),
        );
      }
      return Promise.resolve(jsonResponse(SAMPLE_PROMPTS));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Phishing Header Extractor" });

    await user.click(screen.getByRole("button", { name: "★ Favorited" }));
    expect(await screen.findByRole("button", { name: "☆ Favorite" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "☆ Favorite" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Favorite failed.");
  });

  it("handles delete cancel, confirmed delete, and PROMPT_IN_USE conflict", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm");
    let deleteAttempts = 0;

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.includes("/playbooks")) {
        return Promise.resolve(jsonResponse([]));
      }
      if (init?.method === "DELETE") {
        deleteAttempts += 1;
        if (deleteAttempts === 1) {
          return Promise.resolve(
            jsonResponse(
              {
                error: {
                  code: "PROMPT_IN_USE",
                  message:
                    "Cannot delete this prompt because it is referenced by one or more playbook steps.",
                },
              },
              409,
            ),
          );
        }
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      return Promise.resolve(jsonResponse(SAMPLE_PROMPTS));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Phishing Header Extractor" });

    confirmSpy.mockReturnValueOnce(false);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(deleteAttempts).toBe(0);

    confirmSpy.mockReturnValueOnce(true);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Cannot delete this prompt because it is referenced by one or more playbook steps.",
      );
    });

    confirmSpy.mockReturnValueOnce(true);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("heading", { name: "OWASP API Audit" })).toBeInTheDocument();
  });

  it("renders empty prompt and playbook states, blocks playbook creation without prompts, and toggles theme", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse([]))),
    );

    render(<App />);
    expect(await screen.findByText("No prompts in your local library yet")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Light Mode" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect(window.localStorage.getItem("secpromptops-theme")).toBe("light");
    await user.click(screen.getByRole("button", { name: "Dark Mode" }));
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

    await user.click(screen.getByRole("button", { name: "+ New Playbook" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Create at least one prompt before building a playbook.",
    );

    await user.click(screen.getByRole("button", { name: /Playbook Runner/ }));
    expect(screen.getByRole("heading", { name: "No playbooks yet" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Prompt Library/ }));
    expect(screen.getByText("No prompts in your local library yet")).toBeInTheDocument();
  });

  it("renders error state and retries when API fails", async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    const fetchMock = vi.fn((url: string) => {
      if (shouldFail) {
        return Promise.resolve(new Response("Down", { status: 502 }));
      }
      if (url.includes("/playbooks")) {
        return Promise.resolve(jsonResponse([]));
      }
      return Promise.resolve(jsonResponse(SAMPLE_PROMPTS));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(await screen.findByText("Local API Connection Failed")).toBeInTheDocument();
    shouldFail = false;
    await user.click(screen.getByRole("button", { name: "Retry Connection" }));
    expect(
      await screen.findByRole("heading", { name: "Phishing Header Extractor" }),
    ).toBeInTheDocument();
  });
});
