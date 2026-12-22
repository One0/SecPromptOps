import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "../App";
import type { PlaybookItem, PlaybookRunItem, PromptItem } from "../types/api";

const PROMPTS: PromptItem[] = [
  {
    id: "p-1",
    title: "Header Extractor",
    category: "SOC",
    description: "Inspect raw email headers.",
    template: "Headers:\n{{raw_headers}}",
    tags: ["phishing"],
    variables: ["raw_headers"],
    is_favorite: true,
    created_at: "2026-12-22T12:00:00",
    updated_at: "2026-12-22T12:00:00",
  },
  {
    id: "p-2",
    title: "Executive Brief",
    category: "SOC",
    description: "Summarize findings.",
    template: "Audience: {{audience}}\nPrior:\n{{previous_output}}",
    tags: ["reporting"],
    variables: ["audience", "previous_output"],
    is_favorite: false,
    created_at: "2026-12-22T12:05:00",
    updated_at: "2026-12-22T12:05:00",
  },
];

const PLAYBOOK: PlaybookItem = {
  id: "pb-1",
  title: "Phishing Triage Chain",
  category: "SOC",
  description: "Header extraction followed by summary.",
  steps: [
    {
      id: "s-1",
      prompt_id: "p-1",
      position: 0,
      title: "Extract Headers",
      goal: "Verify SPF/DKIM.",
      prompt_title: "Header Extractor",
      prompt_category: "SOC",
      prompt_variables: ["raw_headers"],
    },
    {
      id: "s-2",
      prompt_id: "p-2",
      position: 1,
      title: "Write Brief",
      goal: "Summarize for leadership.",
      prompt_title: "Executive Brief",
      prompt_category: "SOC",
      prompt_variables: ["audience", "previous_output"],
    },
  ],
  created_at: "2026-12-22T12:10:00",
  updated_at: "2026-12-22T12:10:00",
};

const SAVED_RUN: PlaybookRunItem = {
  id: "run-1",
  playbook_id: "pb-1",
  status: "completed",
  steps_output: {
    "s-1": "SPF FAIL from 203.0.113.45",
    "s-2": "Verdict: Confirmed Phishing",
  },
  markdown_report:
    "# Playbook Run Report: Phishing Triage Chain\n\n## Step 1: Extract Headers\nSPF FAIL from 203.0.113.45\n",
  created_at: "2026-12-22T12:30:00",
  completed_at: "2026-12-22T12:30:00",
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

describe("SecPromptOps App — Playbook Builder & Runner", () => {
  it("chains Step 1 output into Step 2, saves run history, and copies Markdown report", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.spyOn(navigator.clipboard, "writeText");

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith("/prompts")) return Promise.resolve(jsonResponse(PROMPTS));
      if (url.endsWith("/playbooks")) return Promise.resolve(jsonResponse([PLAYBOOK]));
      if (url.includes("/runs") && init?.method === "POST") {
        return Promise.resolve(jsonResponse(SAVED_RUN, 201));
      }
      if (url.includes("/runs")) return Promise.resolve(jsonResponse([]));
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Header Extractor" });
    await user.click(screen.getByRole("button", { name: /Playbook Runner/ }));

    expect(
      await screen.findByRole("heading", { name: "Phishing Triage Chain" }),
    ).toBeInTheDocument();

    // Fill Step 1 variable and copy prompt.
    await user.type(screen.getByLabelText("{{raw_headers}}"), "From: spoof@example.com");
    expect(screen.getByTestId("step-rendered-preview").textContent).toContain(
      '<untrusted_input name="raw_headers">',
    );
    await user.click(screen.getByRole("button", { name: "Copy Step Prompt" }));
    expect(await screen.findByText("Step 1 prompt copied to clipboard")).toBeInTheDocument();

    // Disable hygiene wrapper and verify tags disappear.
    await user.click(screen.getByRole("checkbox", { name: "Enabled" }));
    expect(screen.getByTestId("step-rendered-preview").textContent).not.toContain(
      "<untrusted_input",
    );

    // Record Step 1 output and advance.
    await user.type(screen.getByLabelText("Step output"), "SPF FAIL from 203.0.113.45");
    await user.click(screen.getByRole("button", { name: /Save & Next Step/ }));

    // Step 2 automatically chains {{previous_output}}.
    expect(
      screen.getByText(/Context Chained: \{\{previous_output\}\} is populated from Step 1/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("{{previous_output}}")).toHaveValue(
      "SPF FAIL from 203.0.113.45",
    );

    await user.type(screen.getByLabelText("{{audience}}"), "SOC Lead");
    await user.type(screen.getByLabelText("Step output"), "Verdict: Confirmed Phishing");
    await user.click(screen.getByRole("button", { name: /Finish & Save Run/ }));

    expect(await screen.findByTestId("run-markdown-report")).toHaveTextContent(
      "SPF FAIL from 203.0.113.45",
    );

    await user.click(screen.getByRole("button", { name: "Copy Markdown Report" }));
    expect(writeTextSpy).toHaveBeenCalledWith(SAVED_RUN.markdown_report);

    // Newly saved run appears in Run History sidebar and can be copied.
    const copyHistoryBtn = screen.getByRole("button", { name: /Copy MD/ });
    await user.click(copyHistoryBtn);
    expect(writeTextSpy).toHaveBeenCalledTimes(3);

    // Reset returns to Step 1 cleanly.
    await user.click(screen.getByRole("button", { name: "Reset Run" }));
    expect(await screen.findByText("Playbook run reset")).toBeInTheDocument();
  });

  it("creates, edits/reorders steps, and deletes a playbook", async () => {
    const user = userEvent.setup();
    const confirmSpy = vi.spyOn(window, "confirm");
    const created: PlaybookItem = { ...PLAYBOOK, id: "pb-2", title: "AppSec Chain" };
    const updated: PlaybookItem = {
      ...created,
      title: "AppSec Chain Reordered",
      steps: [
        { ...PLAYBOOK.steps[1], position: 0 },
        { ...PLAYBOOK.steps[0], position: 1 },
      ],
    };

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith("/prompts")) return Promise.resolve(jsonResponse(PROMPTS));
      if (url.endsWith("/playbooks") && init?.method === "POST") {
        return Promise.resolve(jsonResponse(created, 201));
      }
      if (url.endsWith("/playbooks/pb-2") && init?.method === "PUT") {
        return Promise.resolve(jsonResponse(updated));
      }
      if (url.endsWith("/playbooks/pb-2") && init?.method === "DELETE") {
        return Promise.resolve(new Response(null, { status: 204 }));
      }
      if (url.endsWith("/playbooks")) return Promise.resolve(jsonResponse([]));
      if (url.includes("/runs")) return Promise.resolve(jsonResponse([]));
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Header Extractor" });

    // Create playbook with 3 steps, then remove the 3rd step, validate blank title, and submit.
    await user.click(screen.getByRole("button", { name: "+ New Playbook" }));
    await user.type(screen.getByLabelText("Playbook Name"), "   ");
    await user.type(screen.getByLabelText("Workflow Summary"), "End-to-end review.");
    await user.click(screen.getByRole("button", { name: "Save Playbook" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Playbook name and workflow summary are required.",
    );

    await user.clear(screen.getByLabelText("Playbook Name"));
    await user.type(screen.getByLabelText("Playbook Name"), "AppSec Chain");
    await user.click(screen.getByRole("button", { name: "+ Add Step" }));
    expect(screen.getByText("Ordered Steps (3/20)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove step 3" }));
    expect(screen.getByText("Ordered Steps (2/20)")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save Playbook" }));
    expect(await screen.findByRole("heading", { name: "AppSec Chain" })).toBeInTheDocument();

    // Edit playbook: reorder Step 2 up and save.
    await user.click(screen.getByRole("button", { name: "Edit Steps" }));
    await user.clear(screen.getByLabelText("Playbook Name"));
    await user.type(screen.getByLabelText("Playbook Name"), "AppSec Chain Reordered");
    await user.click(screen.getByRole("button", { name: "Move step 2 up" }));
    await user.click(screen.getByRole("button", { name: "Update Playbook" }));
    expect(
      await screen.findByRole("heading", { name: "AppSec Chain Reordered" }),
    ).toBeInTheDocument();

    // Cancel delete then confirm delete.
    confirmSpy.mockReturnValueOnce(false);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(screen.getByRole("heading", { name: "AppSec Chain Reordered" })).toBeInTheDocument();

    confirmSpy.mockReturnValueOnce(true);
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("heading", { name: "No playbooks yet" })).toBeInTheDocument();
  });

  it("handles missing linked prompt, run history load failure, and run save error", async () => {
    const user = userEvent.setup();
    const brokenPlaybook: PlaybookItem = {
      ...PLAYBOOK,
      id: "pb-broken",
      title: "Broken Link Playbook",
      steps: [
        { ...PLAYBOOK.steps[0], prompt_id: "missing-id" },
        PLAYBOOK.steps[1],
      ],
    };

    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (url.endsWith("/prompts")) return Promise.resolve(jsonResponse(PROMPTS));
      if (url.endsWith("/playbooks")) return Promise.resolve(jsonResponse([PLAYBOOK, brokenPlaybook]));
      if (url.includes("/pb-1/runs") && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse({ error: { code: "INTERNAL_ERROR", message: "Run save failed." } }, 500),
        );
      }
      if (url.includes("/runs")) {
        return Promise.resolve(new Response("Unavailable", { status: 503 }));
      }
      return Promise.resolve(jsonResponse([]));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    await screen.findByRole("heading", { name: "Header Extractor" });
    await user.click(screen.getByRole("button", { name: /Playbook Runner/ }));

    expect(
      await screen.findByText(/Could not complete request \(HTTP 503\)/),
    ).toBeInTheDocument();

    // Jump to last step and trigger save failure toast.
    await user.click(screen.getByRole("tab", { name: /Write Brief/ }));
    await user.click(screen.getByRole("button", { name: /Finish & Save Run/ }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Run save failed.");
    });

    // Switch to broken playbook to verify graceful fallback message.
    await user.click(screen.getByRole("button", { name: /Broken Link Playbook/ }));
    expect(
      await screen.findByText(/The prompt linked to this step could not be found/),
    ).toBeInTheDocument();
  });
});
