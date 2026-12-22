import { type FormEvent, useEffect, useRef, useState } from "react";

import {
  MAX_PLAYBOOK_STEPS,
  MIN_PLAYBOOK_STEPS,
  moveItem,
} from "../domain/playbookUtils";
import {
  PROMPT_CATEGORIES,
  type PlaybookItem,
  type PlaybookPayload,
  type PromptCategory,
  type PromptItem,
} from "../types/api";

interface DraftStep {
  draftKey: string;
  prompt_id: string;
  title: string;
  goal: string;
}

interface PlaybookModalProps {
  existingPlaybook: PlaybookItem | null;
  prompts: PromptItem[];
  onClose: () => void;
  onSubmit: (payload: PlaybookPayload, editId: string | null) => Promise<void>;
}

/**
 * Accessible Playbook Builder modal for creating or editing sequential workflows.
 *
 * Contributor notes:
 * - Each draft row gets a stable monotonic `draftKey` instead of using array
 *   index as React's `key`, so reordering steps moves DOM focus and values reliably.
 * - Initial steps are cloned into local state so canceling never mutates live data.
 */
export function PlaybookModal({
  existingPlaybook,
  prompts,
  onClose,
  onSubmit,
}: PlaybookModalProps) {
  const isEdit = existingPlaybook !== null;
  const titleInputRef = useRef<HTMLInputElement>(null);
  const keyCounterRef = useRef(0);

  const nextDraftKey = () => {
    keyCounterRef.current += 1;
    return `draft-step-${keyCounterRef.current}`;
  };

  const [title, setTitle] = useState(existingPlaybook?.title ?? "");
  const [category, setCategory] = useState<PromptCategory>(
    existingPlaybook?.category ?? "SOC",
  );
  const [description, setDescription] = useState(existingPlaybook?.description ?? "");
  const [steps, setSteps] = useState<DraftStep[]>(() => {
    if (existingPlaybook) {
      return existingPlaybook.steps.map((step, index) => ({
        draftKey: `existing-${index}-${step.id}`,
        prompt_id: step.prompt_id,
        title: step.title,
        goal: step.goal,
      }));
    }
    const firstPromptId = prompts[0]?.id ?? "";
    const secondPromptId = prompts[Math.min(1, Math.max(0, prompts.length - 1))]?.id ?? firstPromptId;
    return [
      {
        draftKey: "initial-1",
        prompt_id: firstPromptId,
        title: "Initial Analysis",
        goal: "Inspect raw input and extract key facts.",
      },
      {
        draftKey: "initial-2",
        prompt_id: secondPromptId,
        title: "Summary & Action Plan",
        goal: "Synthesize {{previous_output}} into concrete next steps.",
      },
    ];
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    titleInputRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function handleStepChange(
    draftKey: string,
    field: "prompt_id" | "title" | "goal",
    value: string,
  ) {
    setSteps((prev) =>
      prev.map((step) => (step.draftKey === draftKey ? { ...step, [field]: value } : step)),
    );
  }

  function handleAddStep() {
    if (steps.length >= MAX_PLAYBOOK_STEPS) {
      return;
    }
    setSteps((prev) => [
      ...prev,
      {
        draftKey: nextDraftKey(),
        prompt_id: prompts[0]?.id ?? "",
        title: `Step ${prev.length + 1}`,
        goal: "",
      },
    ]);
  }

  function handleRemoveStep(index: number) {
    if (steps.length <= MIN_PLAYBOOK_STEPS) {
      return;
    }
    setSteps((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!title.trim() || !description.trim()) {
      setErrorMessage("Playbook name and workflow summary are required.");
      return;
    }

    const hasInvalidStep = steps.some((step) => !step.title.trim() || !step.prompt_id.trim());
    if (hasInvalidStep) {
      setErrorMessage("Every step must have a title and a linked prompt.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(
        {
          title: title.trim(),
          category,
          description: description.trim(),
          steps: steps.map((step) => ({
            prompt_id: step.prompt_id,
            title: step.title.trim(),
            goal: step.goal.trim(),
          })),
        },
        existingPlaybook?.id ?? null,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not save playbook. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="playbook-modal-title"
    >
      <div className="modal">
        <div className="row-between">
          <h2 id="playbook-modal-title" style={{ fontSize: "16px" }}>
            {isEdit ? "Edit Sequential Playbook" : "Build Sequential Playbook"}
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close playbook modal"
          >
            Esc
          </button>
        </div>

        {errorMessage && (
          <div className="error-banner" role="alert">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div className="form-grid-playbook">
            <div className="field-group">
              <label htmlFor="pb-title" className="section-label">
                Playbook Name
              </label>
              <input
                ref={titleInputRef}
                id="pb-title"
                className="input"
                required
                maxLength={120}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g., Incident Containment Chain"
              />
            </div>

            <div className="field-group">
              <label htmlFor="pb-category" className="section-label">
                Category
              </label>
              <select
                id="pb-category"
                className="select"
                value={category}
                onChange={(event) => setCategory(event.target.value as PromptCategory)}
              >
                {PROMPT_CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="pb-desc" className="section-label">
              Workflow Summary
            </label>
            <input
              id="pb-desc"
              className="input"
              required
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Briefly explain the end-to-end sequence..."
            />
          </div>

          <div className="row-between" style={{ marginTop: "4px" }}>
            <span className="section-label">
              {`Ordered Steps (${steps.length}/${MAX_PLAYBOOK_STEPS})`}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleAddStep}
              disabled={steps.length >= MAX_PLAYBOOK_STEPS}
            >
              + Add Step
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
            {steps.map((step, index) => (
              <div key={step.draftKey} className="builder-step-row">
                <div className="builder-step-head">
                  <span className="tag tag-var">{`Step ${index + 1}`}</span>
                  <div className="row-start" style={{ gap: "4px" }}>
                    <button
                      type="button"
                      className="btn btn-icon"
                      aria-label={`Move step ${index + 1} up`}
                      disabled={index === 0}
                      onClick={() => setSteps((prev) => moveItem(prev, index, -1))}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn btn-icon"
                      aria-label={`Move step ${index + 1} down`}
                      disabled={index === steps.length - 1}
                      onClick={() => setSteps((prev) => moveItem(prev, index, 1))}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-icon"
                      aria-label={`Remove step ${index + 1}`}
                      disabled={steps.length <= MIN_PLAYBOOK_STEPS}
                      onClick={() => handleRemoveStep(index)}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="form-grid-2">
                  <input
                    className="input"
                    required
                    maxLength={120}
                    aria-label={`Step ${index + 1} title`}
                    placeholder="Step title (e.g., Extract IOCs)"
                    value={step.title}
                    onChange={(event) => handleStepChange(step.draftKey, "title", event.target.value)}
                  />
                  <select
                    className="select"
                    aria-label={`Step ${index + 1} prompt`}
                    value={step.prompt_id}
                    onChange={(event) =>
                      handleStepChange(step.draftKey, "prompt_id", event.target.value)
                    }
                  >
                    {prompts.map((prompt) => (
                      <option key={prompt.id} value={prompt.id}>
                        {`[${prompt.category}] ${prompt.title}`}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  className="input"
                  maxLength={500}
                  aria-label={`Step ${index + 1} goal`}
                  placeholder="Short operational goal for this step..."
                  value={step.goal}
                  onChange={(event) => handleStepChange(step.draftKey, "goal", event.target.value)}
                />
              </div>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "6px" }}>
            <button type="button" className="btn" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : isEdit ? "Update Playbook" : "Save Playbook"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
