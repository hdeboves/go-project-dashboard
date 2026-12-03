"use client";

import { Pin, Plus, StickyNote, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import {
  STICKY_NOTE_COLORS,
  type ProjectStickyNote,
  type StickyNoteColor,
} from "@/lib/projects/fiche";
import { showToast } from "@/lib/toast";

interface ProjectStickyNotesCardProps {
  projectId: string;
  initialNotes: ProjectStickyNote[];
  currentUserLabel: string;
  canEdit: boolean;
}

const COLOR_STYLES: Record<
  StickyNoteColor,
  {
    label: string;
    card: string;
    dot: string;
    topBar: string;
    text: string;
    meta: string;
  }
> = {
  amber: {
    label: "Jaune Post-it",
    card: "border-amber-300/80 bg-[#FEF9C3] shadow-[0_6px_18px_-12px_rgba(180,83,9,0.45)] dark:border-amber-400/25 dark:bg-amber-500/[0.11]",
    dot: "bg-amber-400",
    topBar: "bg-amber-400/70 dark:bg-amber-400/40",
    text: "text-amber-950 dark:text-amber-50",
    meta: "text-amber-800/75 dark:text-amber-200/70",
  },
  sky: {
    label: "Bleu ciel",
    card: "border-sky-300/80 bg-[#E0F2FE] shadow-[0_6px_18px_-12px_rgba(3,105,161,0.4)] dark:border-sky-400/25 dark:bg-sky-500/[0.11]",
    dot: "bg-sky-400",
    topBar: "bg-sky-400/70 dark:bg-sky-400/40",
    text: "text-sky-950 dark:text-sky-50",
    meta: "text-sky-800/75 dark:text-sky-200/70",
  },
  emerald: {
    label: "Vert menthe",
    card: "border-emerald-300/80 bg-[#DCFCE7] shadow-[0_6px_18px_-12px_rgba(4,120,87,0.4)] dark:border-emerald-400/25 dark:bg-emerald-500/[0.11]",
    dot: "bg-emerald-400",
    topBar: "bg-emerald-400/70 dark:bg-emerald-400/40",
    text: "text-emerald-950 dark:text-emerald-50",
    meta: "text-emerald-800/75 dark:text-emerald-200/70",
  },
  violet: {
    label: "Lavande",
    card: "border-violet-300/80 bg-[#F3E8FF] shadow-[0_6px_18px_-12px_rgba(109,40,217,0.4)] dark:border-violet-400/25 dark:bg-violet-500/[0.11]",
    dot: "bg-violet-400",
    topBar: "bg-violet-400/70 dark:bg-violet-400/40",
    text: "text-violet-950 dark:text-violet-50",
    meta: "text-violet-800/75 dark:text-violet-200/70",
  },
  rose: {
    label: "Corail",
    card: "border-rose-300/80 bg-[#FFE4E6] shadow-[0_6px_18px_-12px_rgba(190,18,60,0.4)] dark:border-rose-400/25 dark:bg-rose-500/[0.11]",
    dot: "bg-rose-400",
    topBar: "bg-rose-400/70 dark:bg-rose-400/40",
    text: "text-rose-950 dark:text-rose-50",
    meta: "text-rose-800/75 dark:text-rose-200/70",
  },
};

function uid(): string {
  return `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function formatShortDate(iso: string | undefined): string {
  if (!iso) return "";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
  }).format(dt);
}

function shortAuthor(raw: string | undefined): string {
  const clean = (raw ?? "").trim();
  if (!clean) return "Équipe";
  if (clean.includes("@")) {
    const first = clean.split("@")[0].split(/[._-]+/)[0] ?? clean;
    return first.charAt(0).toUpperCase() + first.slice(1);
  }
  const first = clean.split(/\s+/)[0] ?? clean;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

export function ProjectStickyNotesCard({
  projectId,
  initialNotes,
  currentUserLabel,
  canEdit,
}: ProjectStickyNotesCardProps) {
  const [notes, setNotes] = useState<ProjectStickyNote[]>(initialNotes);
  const [draft, setDraft] = useState("");
  const [selectedColor, setSelectedColor] = useState<StickyNoteColor>("amber");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [saving, setSaving] = useState(false);

  const sortedNotes = useMemo(() => {
    return [...notes].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      return (b.updatedAt || "").localeCompare(a.updatedAt || "");
    });
  }, [notes]);

  async function persistNotes(
    nextNotes: ProjectStickyNote[],
    toastMsg?: string
  ) {
    if (!canEdit) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/projects/${projectId}/fiche`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stickyNotes: nextNotes }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        fiche?: { stickyNotes?: ProjectStickyNote[] };
        error?: string;
      };
      if (!res.ok) {
        showToast(
          json.error ?? "Impossible d'enregistrer le post-it.",
          "error"
        );
        return;
      }
      if (json.fiche?.stickyNotes) {
        setNotes(json.fiche.stickyNotes);
      }
      if (toastMsg) showToast(toastMsg);
    } catch {
      showToast("Erreur réseau lors de l'enregistrement.", "error");
    } finally {
      setSaving(false);
    }
  }

  function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !canEdit) return;
    const nextNote: ProjectStickyNote = {
      id: uid(),
      content,
      color: selectedColor,
      pinned: false,
      author: currentUserLabel,
      updatedAt: new Date().toISOString(),
    };
    const next = [nextNote, ...notes];
    setNotes(next);
    setDraft("");
    void persistNotes(next, "Post-it ajouté.");
  }

  function handleTogglePin(id: string) {
    if (!canEdit) return;
    const next = notes.map((n) =>
      n.id === id ? { ...n, pinned: !n.pinned } : n
    );
    setNotes(next);
    void persistNotes(next);
  }

  function handleChangeColor(id: string, color: StickyNoteColor) {
    if (!canEdit) return;
    const next = notes.map((n) => (n.id === id ? { ...n, color } : n));
    setNotes(next);
    void persistNotes(next);
  }

  function handleDeleteNote(id: string) {
    if (!canEdit) return;
    const next = notes.filter((n) => n.id !== id);
    setNotes(next);
    if (editingId === id) setEditingId(null);
    void persistNotes(next);
  }

  function handleCommitEdit(id: string) {
    const trimmed = editingValue.trim();
    setEditingId(null);
    if (!trimmed) {
      handleDeleteNote(id);
      return;
    }
    const current = notes.find((n) => n.id === id);
    if (!current || current.content === trimmed) return;
    const next = notes.map((n) =>
      n.id === id
        ? {
            ...n,
            content: trimmed,
            author: currentUserLabel,
            updatedAt: new Date().toISOString(),
          }
        : n
    );
    setNotes(next);
    void persistNotes(next);
  }

  return (
    <section
      data-testid="project-sticky-notes-card"
      className="go-card rounded-2xl p-5 sm:p-6"
    >
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-400/20 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
            <StickyNote className="h-4 w-4" />
          </span>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold tracking-tight text-zinc-950 dark:text-white">
              Post-it &amp; Mémos
            </h2>
            <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-zinc-600 dark:bg-white/[0.07] dark:text-zinc-300">
              {notes.length}
            </span>
          </div>
        </div>

        {/* Color picker for new sticky note */}
        {canEdit && (
          <div className="flex items-center gap-1.5">
            <span className="mr-1 text-[11px] text-zinc-500 dark:text-zinc-400">
              Couleur :
            </span>
            {STICKY_NOTE_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedColor(c)}
                title={COLOR_STYLES[c].label}
                aria-label={`Couleur ${COLOR_STYLES[c].label}`}
                className={`h-4.5 w-4.5 rounded-full border transition-transform hover:scale-110 ${COLOR_STYLES[c].dot} ${
                  selectedColor === c
                    ? "scale-110 border-zinc-900 ring-2 ring-zinc-900/20 dark:border-white dark:ring-white/30"
                    : "border-black/10 opacity-75 hover:opacity-100"
                }`}
              />
            ))}
          </div>
        )}
      </div>

      {/* Inline Quick Sticky Note Composer */}
      {canEdit && (
        <form
          onSubmit={handleAddNote}
          className="mb-4 flex items-center gap-2 rounded-xl border border-zinc-200/90 bg-zinc-50/70 px-3 py-2 focus-within:border-indigo-400 focus-within:bg-white dark:border-white/[0.08] dark:bg-white/[0.03] dark:focus-within:border-indigo-400/50 dark:focus-within:bg-[#15171E]"
        >
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${COLOR_STYLES[selectedColor].dot}`}
          />
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Coller un post-it rapide (rappel client, idée, contact...) — Entrée"
            className="min-w-0 flex-1 bg-transparent text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none dark:text-white dark:placeholder:text-zinc-500"
          />
          <button
            type="submit"
            disabled={!draft.trim() || saving}
            data-testid="add-sticky-note-btn"
            className="go-btn-primary go-tactile inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Coller
          </button>
        </form>
      )}

      {/* Sticky Notes Board */}
      {sortedNotes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-amber-300/70 bg-amber-50/40 px-4 py-6 text-center text-xs text-amber-900/80 dark:border-amber-400/20 dark:bg-amber-500/[0.05] dark:text-amber-200/80">
          Aucun post-it sur ce projet. Notez ici vos mémos volants, relances ou
          infos utiles à garder sous les yeux.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sortedNotes.map((note) => {
            const style = COLOR_STYLES[note.color] ?? COLOR_STYLES.amber;
            const isEditing = editingId === note.id;
            return (
              <article
                key={note.id}
                data-testid={`sticky-note-${note.id}`}
                className={`group relative flex min-h-[124px] flex-col justify-between overflow-hidden rounded-xl border p-3.5 transition-all duration-150 hover:-translate-y-0.5 ${style.card}`}
              >
                {/* Top tape / accent bar */}
                <div
                  aria-hidden="true"
                  className={`absolute inset-x-0 top-0 h-1 ${style.topBar}`}
                />

                {/* Top right controls */}
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {note.pinned && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-black/8 px-1.5 py-0.5 text-[11px] font-semibold dark:bg-white/10">
                        <Pin className="h-2.5 w-2.5" />
                        Épinglé
                      </span>
                    )}
                  </div>

                  {canEdit && (
                    <div className="flex items-center gap-1 opacity-75 transition-opacity group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => handleTogglePin(note.id)}
                        aria-label={
                          note.pinned
                            ? "Désépingler le post-it"
                            : "Épingler le post-it"
                        }
                        title={note.pinned ? "Désépingler" : "Épingler"}
                        className={`rounded-md p-1 transition-colors hover:bg-black/10 dark:hover:bg-white/10 ${
                          note.pinned ? "text-zinc-900 dark:text-white" : style.meta
                        }`}
                      >
                        <Pin className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note.id)}
                        aria-label="Supprimer le post-it"
                        title="Supprimer"
                        className={`rounded-md p-1 transition-colors hover:bg-rose-500/20 hover:text-rose-700 dark:hover:text-rose-300 ${style.meta}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Note Body (Click to edit inline) */}
                {isEditing ? (
                  <textarea
                    autoFocus
                    rows={3}
                    value={editingValue}
                    onChange={(e) => setEditingValue(e.target.value)}
                    onBlur={() => handleCommitEdit(note.id)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                        e.preventDefault();
                        handleCommitEdit(note.id);
                      } else if (e.key === "Escape") {
                        setEditingId(null);
                      }
                    }}
                    className={`w-full resize-none rounded-lg bg-white/70 p-1.5 text-xs leading-relaxed focus:outline-none dark:bg-black/25 ${style.text}`}
                  />
                ) : (
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => {
                      if (!canEdit) return;
                      setEditingId(note.id);
                      setEditingValue(note.content);
                    }}
                    className={`flex-1 text-left whitespace-pre-wrap text-[13px] leading-snug font-medium ${style.text}`}
                  >
                    {note.content}
                  </button>
                )}

                {/* Footer: author + date + quick color dots on hover */}
                <div className="mt-3 flex items-center justify-between gap-2 pt-2 text-[11px]">
                  <span className={`truncate ${style.meta}`}>
                    {shortAuthor(note.author)}
                    {note.updatedAt ? ` · ${formatShortDate(note.updatedAt)}` : ""}
                  </span>

                  {canEdit && (
                    <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                      {STICKY_NOTE_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => handleChangeColor(note.id, c)}
                          aria-label={`Changer en ${COLOR_STYLES[c].label}`}
                          className={`h-3 w-3 rounded-full border border-black/15 ${COLOR_STYLES[c].dot} ${
                            note.color === c ? "ring-1 ring-zinc-900 dark:ring-white" : ""
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
