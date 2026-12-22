import { useEffect, useMemo, useState } from "react";

import { listPlaybookRuns } from "../api/client";
import { calculateProgressPercent, formatUtcTimestamp } from "../domain/playbookUtils";
import { extractVariables, renderTemplate } from "../domain/templateEngine";
import type { PlaybookItem, PlaybookRunItem, PromptItem } from "../types/api";

interface PlaybookRunnerProps {
  playbooks: PlaybookItem[];
  prompts: PromptItem[];
  selectedPlaybookId: string | null;
  onSelectPlaybook: (playbookId: string) => void;
  onCreatePlaybook: () => void;
  onEditPlaybook: (playbook: PlaybookItem) => void;
  onDeletePlaybook: (playbook: PlaybookItem) => Promise<void>;
  onSaveRun: (playbookId: string, stepsOutput: Record<string, string>) => Promise<PlaybookRunItem>;
  onNotify: (message: string, isError?: boolean) => void;
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fallback handles restricted local clipboard permissions.
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand("copy");
  textarea.remove();
}

/**
 * Interactive sequential Playbook Runner with live context chaining and Run History.
 *
 * Contributor note: App.tsx keys this component by the active playbook ID (plus
 * an edit revision counter), so switching or editing a playbook starts cleanly
 * without stale step outputs or mismatched step IDs.
 */
export function PlaybookRunner({
  playbooks,
  prompts,
  selectedPlaybookId,
  onSelectPlaybook,
  onCreatePlaybook,
  onEditPlaybook,
  onDeletePlaybook,
  onSaveRun,
  onNotify,
}: PlaybookRunnerProps) {
  const selectedPlaybook =
    playbooks.find((item) => item.id === selectedPlaybookId) ?? playbooks[0] ?? null;

  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [wrapUntrusted, setWrapUntrusted] = useState(true);
  const [stepVariables, setStepVariables] = useState<Record<string, Record<string, string>>>({});
  const [stepOutputs, setStepOutputs] = useState<Record<string, string>>({});
  const [completedRun, setCompletedRun] = useState<PlaybookRunItem | null>(null);
  const [isSavingRun, setIsSavingRun] = useState(false);

  const [runs, setRuns] = useState<PlaybookRunItem[]>([]);
  const [isLoadingRuns, setIsLoadingRuns] = useState(Boolean(selectedPlaybook));
  const [runsError, setRunsError] = useState<string | null>(null);

  const promptsById = useMemo(
    () => new Map(prompts.map((prompt) => [prompt.id, prompt])),
    [prompts],
  );

  useEffect(() => {
    if (!selectedPlaybook) {
      setIsLoadingRuns(false);
      return;
    }
    const controller = new AbortController();
    setIsLoadingRuns(true);
    setRunsError(null);

    async function fetchRuns() {
      try {
        const items = await listPlaybookRuns(selectedPlaybook!.id, controller.signal);
        setRuns(items);
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setRunsError(
          error instanceof Error ? error.message : "Could not load run history.",
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingRuns(false);
        }
      }
    }

    void fetchRuns();
    return () => controller.abort();
  }, [selectedPlaybook]);

  async function handleCopy(text: string, label: string) {
    try {
      await copyText(text);
      onNotify(`${label} copied to clipboard`);
    } catch {
      onNotify("Clipboard copy failed. Select the text manually.", true);
    }
  }

  function handleResetRun() {
    setActiveStepIndex(0);
    setStepVariables({});
    setStepOutputs({});
    setCompletedRun(null);
    onNotify("Playbook run reset");
  }

  async function handleFinishRun() {
    if (!selectedPlaybook) {
      return;
    }
    // Filter strictly to current playbook step IDs so backend validation succeeds.
    const validOutputs: Record<string, string> = {};
    for (const step of selectedPlaybook.steps) {
      const value = stepOutputs[step.id];
      if (value !== undefined && value.trim() !== "") {
        validOutputs[step.id] = value;
      }
    }

    setIsSavingRun(true);
    try {
      const savedRun = await onSaveRun(selectedPlaybook.id, validOutputs);
      setCompletedRun(savedRun);
      setRuns((prev) => [savedRun, ...prev]);
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : "Could not save playbook run.",
        true,
      );
    } finally {
      setIsSavingRun(false);
    }
  }

  function renderMainContent() {
    if (!selectedPlaybook) {
      return (
        <div className="state-box" style={{ margin: "24px auto" }}>
          <h1 style={{ fontSize: "16px" }}>No playbooks yet</h1>
          <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
            Chain repeatable cybersecurity prompts into an ordered step-by-step workflow.
          </p>
          <button type="button" className="btn btn-primary" onClick={onCreatePlaybook}>
            + Build First Playbook
          </button>
        </div>
      );
    }

    const totalSteps = selectedPlaybook.steps.length;
    const completedStepsCount = selectedPlaybook.steps.filter((step) =>
      Boolean(stepOutputs[step.id]?.trim()),
    ).length;
    const progressPercent = calculateProgressPercent(completedStepsCount, totalSteps);
    const activeStep = selectedPlaybook.steps[activeStepIndex] ?? selectedPlaybook.steps[0];
    const linkedPrompt = activeStep ? promptsById.get(activeStep.prompt_id) : undefined;
    const isLastStep = activeStepIndex === totalSteps - 1;

    const prevStep = activeStepIndex > 0 ? selectedPlaybook.steps[activeStepIndex - 1] : undefined;
    const prevOutput = prevStep ? (stepOutputs[prevStep.id] ?? "").trim() : "";

    const detectedVars = linkedPrompt ? extractVariables(linkedPrompt.template) : [];
    const rawStepValues = activeStep ? (stepVariables[activeStep.id] ?? {}) : {};

    // Automatic context chaining: populate {{previous_output}} from Step N-1
    // unless the analyst explicitly typed an override for the current step.
    const effectiveValues: Record<string, string> = {};
    for (const varName of detectedVars) {
      if (Object.prototype.hasOwnProperty.call(rawStepValues, varName)) {
        effectiveValues[varName] = rawStepValues[varName];
      } else if (varName === "previous_output" && prevOutput) {
        effectiveValues[varName] = prevOutput;
      } else {
        effectiveValues[varName] = "";
      }
    }

    const renderedStepPrompt = linkedPrompt
      ? renderTemplate(linkedPrompt.template, effectiveValues, wrapUntrusted)
      : "";

    return (
      <>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div className="row-between">
            <div className="row-start">
              <h1 style={{ fontSize: "20px", letterSpacing: "-0.02em" }}>
                {selectedPlaybook.title}
              </h1>
              <span className="tag tag-cat">{selectedPlaybook.category}</span>
            </div>

            <div className="row-start">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onEditPlaybook(selectedPlaybook)}
              >
                Edit Steps
              </button>
              <button type="button" className="btn btn-sm" onClick={handleResetRun}>
                Reset Run
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => void onDeletePlaybook(selectedPlaybook)}
              >
                Delete
              </button>
            </div>
          </div>

          <div
            className="progress-track"
            role="progressbar"
            aria-label="Playbook progress"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
          </div>

          <div className="stepper" role="tablist" aria-label="Playbook steps">
            {selectedPlaybook.steps.map((step, index) => {
              const isDone = Boolean(stepOutputs[step.id]?.trim());
              const isActive = completedRun === null && index === activeStepIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  className={`step-pill ${isActive ? "active" : ""} ${isDone ? "done" : ""}`}
                  onClick={() => {
                    setCompletedRun(null);
                    setActiveStepIndex(index);
                  }}
                >
                  <span className="step-num">{isDone ? "✓" : String(index + 1)}</span>
                  <div>
                    <div style={{ fontSize: "12.5px", fontWeight: 600 }}>{step.title}</div>
                    <div style={{ fontSize: "11px", color: "var(--text-secondary)" }}>
                      {isDone ? "Output saved" : `Step ${index + 1} of ${totalSteps}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {completedRun ? (
          <div className="panel-card">
            <div className="row-between">
              <div>
                <span className="tag tag-var">PLAYBOOK COMPLETED • SAVED TO RUN HISTORY</span>
                <h2 style={{ fontSize: "17px", marginTop: "6px" }}>
                  Markdown Run Summary Ready
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleCopy(completedRun.markdown_report, "Markdown report")}
              >
                Copy Markdown Report
              </button>
            </div>
            <pre className="code-preview" data-testid="run-markdown-report">
              {completedRun.markdown_report}
            </pre>
          </div>
        ) : !activeStep || !linkedPrompt ? (
          <div className="state-box error" role="alert">
            <p>
              The prompt linked to this step could not be found in your library. Edit the
              playbook steps to link an available prompt.
            </p>
            <button
              type="button"
              className="btn"
              onClick={() => onEditPlaybook(selectedPlaybook)}
            >
              Edit Steps
            </button>
          </div>
        ) : (
          <>
            <div className="panel-card">
              <div>
                <span className="section-label">
                  {`Step ${activeStepIndex + 1} • Linked Prompt: ${linkedPrompt.title}`}
                </span>
                <h2 style={{ fontSize: "17px", marginTop: "4px" }}>{activeStep.title}</h2>
                {activeStep.goal && (
                  <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                    {activeStep.goal}
                  </p>
                )}
              </div>

              <div className="hygiene-banner">
                <span>
                  Prompt Injection Hygiene: Wrap untrusted data in {"<untrusted_input>"} tags.
                </span>
                <label className="row-start" style={{ fontWeight: 600, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={wrapUntrusted}
                    onChange={(event) => setWrapUntrusted(event.target.checked)}
                  />
                  <span>Enabled</span>
                </label>
              </div>

              {detectedVars.includes("previous_output") && prevStep && (
                <div className="chained-notice">
                  {prevOutput
                    ? `Context Chained: {{previous_output}} is populated from Step ${activeStepIndex} (${prevStep.title}).`
                    : `Context Chaining: Record Step ${activeStepIndex} output first (or type manually) to populate {{previous_output}}.`}
                </div>
              )}

              {detectedVars.map((varName) => (
                <div key={`${activeStep.id}-${varName}`} className="field-group">
                  <label
                    htmlFor={`step-var-${activeStep.id}-${varName}`}
                    className="field-label"
                  >
                    {`{{${varName}}}`}
                  </label>
                  <textarea
                    id={`step-var-${activeStep.id}-${varName}`}
                    className="textarea"
                    rows={varName === "previous_output" ? 4 : 3}
                    placeholder={`Enter value for {{${varName}}}...`}
                    value={effectiveValues[varName] ?? ""}
                    onChange={(event) =>
                      setStepVariables((prev) => ({
                        ...prev,
                        [activeStep.id]: {
                          ...(prev[activeStep.id] ?? {}),
                          [varName]: event.target.value,
                        },
                      }))
                    }
                  />
                </div>
              ))}

              <div className="row-between">
                <span className="section-label">1. Copy Prompt to Your LLM</span>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() =>
                    void handleCopy(renderedStepPrompt, `Step ${activeStepIndex + 1} prompt`)
                  }
                >
                  Copy Step Prompt
                </button>
              </div>
              <pre className="code-preview" data-testid="step-rendered-preview">
                {renderedStepPrompt}
              </pre>
            </div>

            <div className="panel-card">
              <span className="section-label">2. Record Step Output (Feeds Next Step)</span>
              <textarea
                id={`step-output-${activeStep.id}`}
                aria-label="Step output"
                className="textarea"
                rows={4}
                placeholder="Paste the LLM response here to pass it to the next step..."
                value={stepOutputs[activeStep.id] ?? ""}
                onChange={(event) =>
                  setStepOutputs((prev) => ({
                    ...prev,
                    [activeStep.id]: event.target.value,
                  }))
                }
              />

              <div className="row-between">
                <button
                  type="button"
                  className="btn"
                  disabled={activeStepIndex === 0 || isSavingRun}
                  onClick={() => setActiveStepIndex((idx) => Math.max(0, idx - 1))}
                >
                  ← Previous
                </button>

                {isLastStep ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={isSavingRun}
                    onClick={() => void handleFinishRun()}
                  >
                    {isSavingRun ? "Saving..." : "Finish & Save Run ✓"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setActiveStepIndex((idx) => Math.min(totalSteps - 1, idx + 1))}
                  >
                    Save &amp; Next Step →
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </>
    );
  }

  return (
    <div className="workspace">
      <aside className="sidebar" aria-label="Playbooks list">
        <div className="sidebar-header">
          <div className="row-between">
            <span className="section-label">Sequential Playbooks</span>
            <button type="button" className="btn btn-sm" onClick={onCreatePlaybook}>
              + Build
            </button>
          </div>
          <p style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
            Chain repeatable prompts so Step N output automatically feeds Step N+1.
          </p>
        </div>

        <div className="item-list">
          {playbooks.length === 0 ? (
            <div style={{ padding: "20px", textAlign: "center", color: "var(--text-secondary)", fontSize: "13px" }}>
              No playbooks created yet.
            </div>
          ) : (
            playbooks.map((playbook) => (
              <button
                key={playbook.id}
                type="button"
                className={`list-card ${playbook.id === selectedPlaybook?.id ? "selected" : ""}`}
                onClick={() => onSelectPlaybook(playbook.id)}
              >
                <div className="list-card-top">
                  <span className="list-card-title">{playbook.title}</span>
                  <span className="tag tag-cat">{`${playbook.steps.length} steps`}</span>
                </div>
                <p className="list-card-desc">{playbook.description}</p>
              </button>
            ))
          )}
        </div>

        <div className="sidebar-section-divider">
          <span className="section-label">{`Run History (${runs.length})`}</span>
        </div>

        <div className="history-list" aria-label="Run history">
          {isLoadingRuns ? (
            <div style={{ fontSize: "12px", color: "var(--text-muted)", padding: "4px" }}>
              Loading run history...
            </div>
          ) : runsError ? (
            <div style={{ fontSize: "12px", color: "var(--danger)", padding: "4px" }}>
              {runsError}
            </div>
          ) : runs.length === 0 ? (
            <div style={{ fontSize: "12px", color: "var(--text-muted)", padding: "4px" }}>
              Completed runs appear here.
            </div>
          ) : (
            runs.map((run) => (
              <button
                key={run.id}
                type="button"
                className="list-card"
                style={{ padding: "8px 10px" }}
                onClick={() =>
                  void handleCopy(
                    run.markdown_report,
                    `Run report (${formatUtcTimestamp(run.created_at)})`,
                  )
                }
              >
                <div className="list-card-top">
                  <span style={{ fontSize: "12px", fontWeight: 600 }}>
                    {formatUtcTimestamp(run.created_at)}
                  </span>
                  <span className="tag tag-var">Copy MD</span>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>

      <section className="main-panel" aria-label="Playbook execution">
        {renderMainContent()}
      </section>
    </div>
  );
}
