import { type FormEvent, useEffect, useRef, useState } from "react";

import { extractVariables, parseTagsInput } from "../domain/templateEngine";
import {
  PROMPT_CATEGORIES,
  type PromptCategory,
  type PromptCreatePayload,
  type PromptItem,
} from "../types/api";

interface PromptModalProps {
  existingPrompt: PromptItem | null;
  onClose: () => void;
  onSubmit: (payload: PromptCreatePayload, editId: string | null) => Promise<void>;
}

/**
 * Accessible modal for creating or editing a cybersecurity prompt.
 *
 * Contributor note: App.tsx renders this component with a `key` tied to the
 * edited prompt ID, so React resets form state cleanly without extra effects.
 */
export function PromptModal({ existingPrompt, onClose, onSubmit }: PromptModalProps) {
  const isEdit = existingPrompt !== null;
  const titleInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState(existingPrompt?.title ?? "");
  const [category, setCategory] = useState<PromptCategory>(
    existingPrompt?.category ?? "SOC",
  );
  const [tagsInput, setTagsInput] = useState(existingPrompt?.tags.join(", ") ?? "");
  const [description, setDescription] = useState(existingPrompt?.description ?? "");
  const [template, setTemplate] = useState(existingPrompt?.template ?? "");
  const [isFavorite, setIsFavorite] = useState(existingPrompt?.is_favorite ?? false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const detectedVars = extractVariables(template);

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

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!title.trim() || !description.trim() || !template.trim()) {
      setErrorMessage("Title, short description, and prompt template are required.");
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(
        {
          title: title.trim(),
          category,
          description: description.trim(),
          template,
          tags: parseTagsInput(tagsInput),
          is_favorite: isFavorite,
        },
        existingPrompt?.id ?? null,
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Could not save prompt. Please try again.",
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
      aria-labelledby="prompt-modal-title"
    >
      <div className="modal">
        <div className="row-between">
          <h2 id="prompt-modal-title" style={{ fontSize: "16px" }}>
            {isEdit ? "Edit Cybersecurity Prompt" : "Create Cybersecurity Prompt"}
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close prompt modal"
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
          <div className="field-group">
            <label htmlFor="pm-title" className="section-label">
              Title
            </label>
            <input
              ref={titleInputRef}
              id="pm-title"
              className="input"
              required
              maxLength={120}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g., FastAPI AuthZ Audit"
            />
          </div>

          <div className="form-grid-2">
            <div className="field-group">
              <label htmlFor="pm-category" className="section-label">
                Category
              </label>
              <select
                id="pm-category"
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
            <div className="field-group">
              <label htmlFor="pm-tags" className="section-label">
                Tags (comma-separated)
              </label>
              <input
                id="pm-tags"
                className="input"
                value={tagsInput}
                onChange={(event) => setTagsInput(event.target.value)}
                placeholder="owasp, python, triage"
              />
            </div>
          </div>

          <div className="field-group">
            <label htmlFor="pm-desc" className="section-label">
              Short Description
            </label>
            <input
              id="pm-desc"
              className="input"
              required
              maxLength={500}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="When and why to use this prompt..."
            />
          </div>

          <div className="field-group">
            <label htmlFor="pm-body" className="section-label">
              {"Prompt Template (use {{variable_name}})"}
            </label>
            <textarea
              id="pm-body"
              className="textarea"
              required
              value={template}
              onChange={(event) => setTemplate(event.target.value)}
              placeholder={"Analyze the following {{artifact_type}}:\n\n{{artifact_content}}"}
            />
          </div>

          <div className="row-start" style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
            <span>Detected variables:</span>
            {detectedVars.length === 0 ? (
              <em>none yet</em>
            ) : (
              detectedVars.map((varName) => (
                <span key={varName} className="tag tag-var">
                  {`{{${varName}}}`}
                </span>
              ))
            )}
          </div>

          <label className="row-start" style={{ fontSize: "12.5px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={isFavorite}
              onChange={(event) => setIsFavorite(event.target.checked)}
            />
            <span>Pin to Favorites</span>
          </label>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "6px" }}>
            <button type="button" className="btn" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? "Saving..." : isEdit ? "Update Prompt" : "Save Prompt"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
