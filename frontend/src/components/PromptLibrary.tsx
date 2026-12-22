import { type RefObject, useMemo, useState } from "react";

import {
  countFilledVariables,
  extractVariables,
  renderTemplate,
} from "../domain/templateEngine";
import { PROMPT_CATEGORIES, type PromptItem } from "../types/api";

const FILTER_OPTIONS = ["All", "Favorites", ...PROMPT_CATEGORIES] as const;
type FilterOption = (typeof FILTER_OPTIONS)[number];

interface PromptLibraryProps {
  prompts: PromptItem[];
  selectedPromptId: string | null;
  searchInputRef: RefObject<HTMLInputElement | null>;
  onSelectPrompt: (promptId: string) => void;
  onEditPrompt: (prompt: PromptItem) => void;
  onToggleFavorite: (prompt: PromptItem) => Promise<void>;
  onDeletePrompt: (prompt: PromptItem) => Promise<void>;
  onCreateClick: () => void;
  onNotify: (message: string, isError?: boolean) => void;
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fallback below handles restricted local clipboard permissions.
    }
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  document.body.appendChild(textarea);
  try {
    textarea.select();
    document.execCommand("copy");
  } finally {
    textarea.remove();
  }
}

export function PromptLibrary({
  prompts,
  selectedPromptId,
  searchInputRef,
  onSelectPrompt,
  onEditPrompt,
  onToggleFavorite,
  onDeletePrompt,
  onCreateClick,
  onNotify,
}: PromptLibraryProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<FilterOption>("All");
  const [wrapUntrusted, setWrapUntrusted] = useState(true);
  const [variableValues, setVariableValues] = useState<Record<string, Record<string, string>>>({});

  const filteredPrompts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return prompts.filter((prompt) => {
      const matchesCategory =
        categoryFilter === "All" ||
        (categoryFilter === "Favorites" && prompt.is_favorite) ||
        prompt.category === categoryFilter;
      const matchesQuery =
        !query ||
        prompt.title.toLowerCase().includes(query) ||
        prompt.description.toLowerCase().includes(query) ||
        prompt.template.toLowerCase().includes(query) ||
        prompt.tags.some((tag) => tag.toLowerCase().includes(query));
      return matchesCategory && matchesQuery;
    });
  }, [prompts, searchQuery, categoryFilter]);

  const selectedPrompt =
    filteredPrompts.find((prompt) => prompt.id === selectedPromptId) ??
    filteredPrompts[0] ??
    null;

  const detectedVars = selectedPrompt ? extractVariables(selectedPrompt.template) : [];
  const currentValues = selectedPrompt ? (variableValues[selectedPrompt.id] ?? {}) : {};
  const filledCount = countFilledVariables(detectedVars, currentValues);
  const renderedText = selectedPrompt
    ? renderTemplate(selectedPrompt.template, currentValues, wrapUntrusted)
    : "";

  function handleVariableChange(promptId: string, varName: string, value: string) {
    setVariableValues((prev) => ({
      ...prev,
      [promptId]: {
        ...(prev[promptId] ?? {}),
        [varName]: value,
      },
    }));
  }

  async function handleCopy(text: string, label: string) {
    try {
      await copyText(text);
      onNotify(`${label} copied to clipboard`);
    } catch {
      onNotify("Clipboard copy failed. Select the text manually.", true);
    }
  }

  return (
    <div className="workspace">
      <aside className="sidebar" aria-label="Prompt list">
        <div className="sidebar-header">
          <div className="search-box">
            <input
              ref={searchInputRef}
              id="prompt-search"
              className="input"
              type="search"
              placeholder="Search prompts or tags..."
              aria-label="Search prompts"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
            <span className="kbd-hint">/</span>
          </div>

          <div className="filter-pills" role="group" aria-label="Filter by category">
            {FILTER_OPTIONS.map((option) => (
              <button
                key={option}
                type="button"
                className={`pill ${categoryFilter === option ? "active" : ""}`}
                onClick={() => setCategoryFilter(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="item-list">
          {filteredPrompts.length === 0 ? (
            <div style={{ padding: "24px", textAlign: "center", color: "var(--text-secondary)", fontSize: "13px" }}>
              No prompts match this filter.
            </div>
          ) : (
            filteredPrompts.map((prompt) => (
              <button
                key={prompt.id}
                type="button"
                className={`list-card ${prompt.id === selectedPrompt?.id ? "selected" : ""}`}
                onClick={() => onSelectPrompt(prompt.id)}
              >
                <div className="list-card-top">
                  <span className="list-card-title">{prompt.title}</span>
                  <span className="tag tag-cat">{prompt.category}</span>
                </div>
                <p className="list-card-desc">{prompt.description}</p>
                <div className="row-start" style={{ marginTop: "2px" }}>
                  {prompt.tags.slice(0, 3).map((tag) => (
                    <span key={tag} className="tag">
                      #{tag}
                    </span>
                  ))}
                </div>
              </button>
            ))
          )}
        </div>
      </aside>

      <section className="main-panel" aria-label="Prompt workbench">
        {!selectedPrompt ? (
          <div className="state-box">
            <h2 style={{ fontSize: "16px" }}>No prompt selected</h2>
            <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
              Clear your search filter or create a new cybersecurity prompt.
            </p>
            <button type="button" className="btn btn-primary" onClick={onCreateClick}>
              + New Prompt
            </button>
          </div>
        ) : (
          <>
            <div className="panel-card">
              <div className="row-between" style={{ alignItems: "flex-start" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px", flex: 1 }}>
                  <div className="row-start">
                    <span className="tag tag-cat">{selectedPrompt.category}</span>
                    {selectedPrompt.tags.map((tag) => (
                      <span key={tag} className="tag">
                        #{tag}
                      </span>
                    ))}
                  </div>
                  <h1 style={{ fontSize: "20px", letterSpacing: "-0.02em" }}>
                    {selectedPrompt.title}
                  </h1>
                  <p style={{ fontSize: "13.5px", color: "var(--text-secondary)" }}>
                    {selectedPrompt.description}
                  </p>
                </div>

                <div className="row-start">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void onToggleFavorite(selectedPrompt)}
                  >
                    {selectedPrompt.is_favorite ? "★ Favorited" : "☆ Favorite"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onEditPrompt(selectedPrompt)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void onDeletePrompt(selectedPrompt)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>

            <div className="panel-card">
              <div className="row-between">
                <span className="section-label">
                  {`Template Variables (${detectedVars.length})`}
                </span>
                <span
                  className={`tag ${
                    filledCount === detectedVars.length ? "tag-var" : "tag-warn"
                  }`}
                >
                  {detectedVars.length === 0
                    ? "No variables required"
                    : `${filledCount}/${detectedVars.length} variables filled`}
                </span>
              </div>

              <div className="hygiene-banner">
                <span>
                  Prompt Injection Hygiene: Wrap untrusted logs/emails in{" "}
                  {"<untrusted_input>"} tags.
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

              {detectedVars.map((varName) => (
                <div key={varName} className="field-group">
                  <label htmlFor={`var-${varName}`} className="field-label">
                    {`{{${varName}}}`}
                  </label>
                  <textarea
                    id={`var-${varName}`}
                    className="textarea"
                    rows={3}
                    placeholder={`Paste value for {{${varName}}}...`}
                    value={currentValues[varName] ?? ""}
                    onChange={(event) =>
                      handleVariableChange(selectedPrompt.id, varName, event.target.value)
                    }
                  />
                </div>
              ))}
            </div>

            <div className="panel-card">
              <div className="row-between">
                <span className="section-label">Rendered Prompt Preview</span>
                <div className="row-start">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleCopy(selectedPrompt.template, "Raw template")}
                  >
                    Copy Raw Template
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void handleCopy(renderedText, "Rendered prompt")}
                  >
                    Copy Rendered Prompt
                  </button>
                </div>
              </div>
              {/* Rendering inside <pre> with plain React text automatically escapes HTML. */}
              <pre className="code-preview" data-testid="rendered-preview">
                {renderedText}
              </pre>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
