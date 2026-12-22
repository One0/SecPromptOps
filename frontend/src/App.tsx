import { useCallback, useEffect, useRef, useState } from "react";

import {
  ApiError,
  createPlaybook,
  createPlaybookRun,
  createPrompt,
  deletePlaybook,
  deletePrompt,
  listPlaybooks,
  listPrompts,
  updatePlaybook,
  updatePrompt,
} from "./api/client";
import { PlaybookModal } from "./components/PlaybookModal";
import { PlaybookRunner } from "./components/PlaybookRunner";
import { PromptLibrary } from "./components/PromptLibrary";
import { PromptModal } from "./components/PromptModal";
import type {
  PlaybookItem,
  PlaybookPayload,
  PlaybookRunItem,
  PromptCreatePayload,
  PromptItem,
} from "./types/api";

type ActiveTab = "prompts" | "playbooks";
type ThemeMode = "dark" | "light";

interface ToastState {
  message: string;
  isError: boolean;
}

function readInitialTheme(): ThemeMode {
  try {
    return window.localStorage.getItem("secpromptops-theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("prompts");
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [prompts, setPrompts] = useState<PromptItem[]>([]);
  const [playbooks, setPlaybooks] = useState<PlaybookItem[]>([]);
  const [selectedPromptId, setSelectedPromptId] = useState<string | null>(null);
  const [selectedPlaybookId, setSelectedPlaybookId] = useState<string | null>(null);
  const [playbookResetToken, setPlaybookResetToken] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [promptModalOpen, setPromptModalOpen] = useState(false);
  const [editingPrompt, setEditingPrompt] = useState<PromptItem | null>(null);
  const [playbookModalOpen, setPlaybookModalOpen] = useState(false);
  const [editingPlaybook, setEditingPlaybook] = useState<PlaybookItem | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem("secpromptops-theme", theme);
    } catch {
      // Ignore storage failures in restricted browsing modes.
    }
  }, [theme]);

  const fetchWorkspaceData = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [loadedPrompts, loadedPlaybooks] = await Promise.all([
        listPrompts(signal),
        listPlaybooks(signal),
      ]);
      setPrompts(loadedPrompts);
      setPlaybooks(loadedPlaybooks);
      setSelectedPromptId((current) => current ?? loadedPrompts[0]?.id ?? null);
      setSelectedPlaybookId((current) => current ?? loadedPlaybooks[0]?.id ?? null);
    } catch (error) {
      // React StrictMode aborts the first dev request intentionally.
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setLoadError(
        error instanceof Error
          ? error.message
          : "Could not reach the local FastAPI backend on 127.0.0.1:8000.",
      );
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchWorkspaceData(controller.signal);
    return () => controller.abort();
  }, [fetchWorkspaceData]);

  // Global "/" shortcut jumps directly to the Prompt Library search box.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName ?? "").toUpperCase();
      if (
        event.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(tag) &&
        !promptModalOpen &&
        !playbookModalOpen &&
        activeTab === "prompts"
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [promptModalOpen, playbookModalOpen, activeTab]);

  function openCreatePromptModal() {
    setEditingPrompt(null);
    setPromptModalOpen(true);
  }

  function openEditPromptModal(prompt: PromptItem) {
    setEditingPrompt(prompt);
    setPromptModalOpen(true);
  }

  function openCreatePlaybookModal() {
    if (prompts.length === 0) {
      showToast("Create at least one prompt before building a playbook.", true);
      return;
    }
    setEditingPlaybook(null);
    setPlaybookModalOpen(true);
  }

  function openEditPlaybookModal(playbook: PlaybookItem) {
    setEditingPlaybook(playbook);
    setPlaybookModalOpen(true);
  }

  async function handleSavePrompt(payload: PromptCreatePayload, editId: string | null) {
    if (editId) {
      const updated = await updatePrompt(editId, payload);
      setPrompts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      // Keep embedded prompt titles/variables inside cached playbooks in sync.
      try {
        const refreshedPlaybooks = await listPlaybooks();
        setPlaybooks(refreshedPlaybooks);
      } catch {
        // Non-fatal: prompt save already succeeded.
      }
      showToast(`Updated "${updated.title}"`);
    } else {
      const created = await createPrompt(payload);
      setPrompts((prev) => [created, ...prev]);
      setSelectedPromptId(created.id);
      setActiveTab("prompts");
      showToast(`Created "${created.title}"`);
    }
    setPromptModalOpen(false);
  }

  async function handleToggleFavorite(prompt: PromptItem) {
    try {
      const updated = await updatePrompt(prompt.id, { is_favorite: !prompt.is_favorite });
      setPrompts((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : "Could not update favorite status.",
        true,
      );
    }
  }

  async function handleDeletePrompt(prompt: PromptItem) {
    if (!window.confirm(`Delete prompt "${prompt.title}"? This cannot be undone.`)) {
      return;
    }

    try {
      await deletePrompt(prompt.id);
      setPrompts((prev) => {
        const next = prev.filter((item) => item.id !== prompt.id);
        setSelectedPromptId((current) => (current === prompt.id ? (next[0]?.id ?? null) : current));
        return next;
      });
      showToast(`Deleted "${prompt.title}"`);
    } catch (error) {
      if (error instanceof ApiError && error.code === "PROMPT_IN_USE") {
        showToast(error.message, true);
        return;
      }
      showToast(error instanceof Error ? error.message : "Could not delete prompt.", true);
    }
  }

  async function handleSavePlaybook(payload: PlaybookPayload, editId: string | null) {
    if (editId) {
      const updated = await updatePlaybook(editId, payload);
      setPlaybooks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setPlaybookResetToken((token) => token + 1);
      showToast(`Updated playbook "${updated.title}"`);
    } else {
      const created = await createPlaybook(payload);
      setPlaybooks((prev) => [created, ...prev]);
      setSelectedPlaybookId(created.id);
      setPlaybookResetToken((token) => token + 1);
      setActiveTab("playbooks");
      showToast(`Created playbook "${created.title}"`);
    }
    setPlaybookModalOpen(false);
  }

  async function handleDeletePlaybook(playbook: PlaybookItem) {
    if (!window.confirm(`Delete playbook "${playbook.title}"?`)) {
      return;
    }

    try {
      await deletePlaybook(playbook.id);
      setPlaybooks((prev) => {
        const next = prev.filter((item) => item.id !== playbook.id);
        setSelectedPlaybookId((current) =>
          current === playbook.id ? (next[0]?.id ?? null) : current,
        );
        return next;
      });
      setPlaybookResetToken((token) => token + 1);
      showToast(`Deleted playbook "${playbook.title}"`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not delete playbook.", true);
    }
  }

  async function handleSaveRun(
    playbookId: string,
    stepsOutput: Record<string, string>,
  ): Promise<PlaybookRunItem> {
    const saved = await createPlaybookRun(playbookId, { steps_output: stepsOutput });
    showToast("Playbook completed and saved to Run History");
    return saved;
  }

  function renderMainContent() {
    if (isLoading) {
      return (
        <div className="workspace-single">
          <div className="panel-card" style={{ maxWidth: "680px", width: "100%" }} aria-busy="true">
            <div className="section-label">Loading local SQLite workspace...</div>
            <div className="skeleton-line" style={{ width: "45%" }} />
            <div className="skeleton-line" style={{ width: "85%" }} />
            <div className="skeleton-line" style={{ width: "65%", height: "90px" }} />
          </div>
        </div>
      );
    }

    if (loadError) {
      return (
        <div className="workspace-single">
          <div className="state-box error" role="alert">
            <h1 style={{ fontSize: "16px", color: "var(--danger)" }}>
              Local API Connection Failed
            </h1>
            <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>{loadError}</p>
            <button type="button" className="btn" onClick={() => void fetchWorkspaceData()}>
              Retry Connection
            </button>
          </div>
        </div>
      );
    }

    if (activeTab === "playbooks") {
      return (
        <PlaybookRunner
          key={`${selectedPlaybookId ?? "none"}-${playbookResetToken}`}
          playbooks={playbooks}
          prompts={prompts}
          selectedPlaybookId={selectedPlaybookId}
          onSelectPlaybook={setSelectedPlaybookId}
          onCreatePlaybook={openCreatePlaybookModal}
          onEditPlaybook={openEditPlaybookModal}
          onDeletePlaybook={handleDeletePlaybook}
          onSaveRun={handleSaveRun}
          onNotify={showToast}
        />
      );
    }

    if (prompts.length === 0) {
      return (
        <div className="workspace-single">
          <div className="state-box">
            <h1 style={{ fontSize: "16px" }}>No prompts in your local library yet</h1>
            <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
              {"Create your first cybersecurity prompt with {{variables}} to get started."}
            </p>
            <button type="button" className="btn btn-primary" onClick={openCreatePromptModal}>
              + Create Prompt
            </button>
          </div>
        </div>
      );
    }

    return (
      <PromptLibrary
        prompts={prompts}
        selectedPromptId={selectedPromptId}
        searchInputRef={searchInputRef}
        onSelectPrompt={setSelectedPromptId}
        onEditPrompt={openEditPromptModal}
        onToggleFavorite={handleToggleFavorite}
        onDeletePrompt={handleDeletePrompt}
        onCreateClick={openCreatePromptModal}
        onNotify={showToast}
      />
    );
  }

  return (
    <div className="app-shell">
      <header className="topbar" role="banner">
        <div className="brand">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 2L4 5.5V11.5C4 16.8 7.4 21.3 12 22.5C16.6 21.3 20 16.8 20 11.5V5.5L12 2Z"
              stroke="var(--accent)"
              strokeWidth="1.8"
              fill="var(--accent-soft)"
            />
            <path
              d="M8.5 10.5L11 12.5L8.5 14.5M12.5 14.5H15.5"
              stroke="var(--accent)"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>SecPromptOps</span>
          <span className="local-pill" title="Connected to local FastAPI backend on 127.0.0.1">
            LOCAL
          </span>
        </div>

        <nav className="nav-tabs" aria-label="Main workspace views">
          <button
            type="button"
            className={`nav-tab ${activeTab === "prompts" ? "active" : ""}`}
            aria-current={activeTab === "prompts" ? "page" : undefined}
            onClick={() => setActiveTab("prompts")}
          >
            Prompt Library <span className="badge-count">{prompts.length}</span>
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "playbooks" ? "active" : ""}`}
            aria-current={activeTab === "playbooks" ? "page" : undefined}
            onClick={() => setActiveTab("playbooks")}
          >
            Playbook Runner <span className="badge-count">{playbooks.length}</span>
          </button>
        </nav>

        <div className="topbar-actions">
          <button
            type="button"
            className="btn btn-sm"
            aria-pressed={theme === "dark"}
            onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
          >
            {theme === "dark" ? "Light Mode" : "Dark Mode"}
          </button>
          <button type="button" className="btn btn-sm" onClick={openCreatePlaybookModal}>
            + New Playbook
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreatePromptModal}>
            + New Prompt
          </button>
        </div>
      </header>

      <main role="main" style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {renderMainContent()}
      </main>

      {promptModalOpen && (
        <PromptModal
          key={editingPrompt?.id ?? "new-prompt"}
          existingPrompt={editingPrompt}
          onClose={() => setPromptModalOpen(false)}
          onSubmit={handleSavePrompt}
        />
      )}

      {playbookModalOpen && (
        <PlaybookModal
          key={editingPlaybook?.id ?? "new-playbook"}
          existingPlaybook={editingPlaybook}
          prompts={prompts}
          onClose={() => setPlaybookModalOpen(false)}
          onSubmit={handleSavePlaybook}
        />
      )}

      {toast && (
        <div
          className={`toast ${toast.isError ? "toast-error" : ""}`}
          role={toast.isError ? "alert" : "status"}
          aria-live="polite"
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

export default App;
