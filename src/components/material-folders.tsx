"use client";
import { useCallback, useRef, useState } from "react";
import { ChevronDown, Folder, Plus } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "../lib/api";
import { useListQuery } from "../lib/use-list-query";
import { folderLabel, orderFolders } from "../lib/material-folders";
import { useDismissable } from "../lib/use-light-dismiss";
import { LoadingState } from "./orbit-loader";
export interface MaterialFolder {
  id: string;
  title: string;
  parentId?: string | null;
  scope?: string;
  _count?: { children?: number; threads?: number };
  items: { planId: string | null; sourceId: string | null }[];
}
export function useMaterialFolders(
  kind: "all" | "lesson" | "model" | "source" = "all",
) {
  const { params, update } = useListQuery();
  const selected = (params.get("folders") ?? "").split(",").filter(Boolean);
  const query = useQuery({
    queryKey: ["material-folders", kind],
    queryFn: () =>
      apiFetch<{ folders: MaterialFolder[] }>(`/learning/folders?kind=${kind}`),
  });
  return {
    ...query,
    kind,
    selected,
    select: (ids: string[]) =>
      update({ folders: ids.length ? ids.join(",") : null }),
    matches: (id: string, kind: "lesson" | "source") =>
      !selected.length ||
      !!query.data?.folders.some(
        (f) =>
          selected.includes(f.id) &&
          f.items.some(
            (i) => (kind === "lesson" ? i.planId : i.sourceId) === id,
          ),
      ),
  };
}
export function MaterialFolders({
  view,
}: {
  view: ReturnType<typeof useMaterialFolders>;
}) {
  const [creating, setCreating] = useState(false),
    [title, setTitle] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const client = useQueryClient();
  return (
    <section className="material-folders" aria-label="Material folders">
      <div className="material-folder-bar">
        <button
          type="button"
          aria-pressed={!view.selected.length}
          onClick={() => view.select([])}
        >
          All materials
        </button>
        <details data-menu>
          <summary>
            <Folder size={15} />
            {view.selected.length
              ? `${view.selected.length} ${view.selected.length === 1 ? "folder" : "folders"} selected`
              : "Folders"}
          </summary>
          <div className="material-folder-options">
            {view.isPending && <LoadingState label="Loading folders…" />}
            {view.data?.folders.map((f) => (
              <label key={f.id}>
                <input
                  type="checkbox"
                  checked={view.selected.includes(f.id)}
                  onChange={(e) =>
                    view.select(
                      e.target.checked
                        ? [...view.selected, f.id]
                        : view.selected.filter((id) => id !== f.id),
                    )
                  }
                />
                {folderLabel(
                  view.data?.folders ?? [],
                  f.id,
                  view.kind === "all",
                )}
              </label>
            ))}
            {view.data && !view.data.folders.length && (
              <p>Create a folder to organize this workspace.</p>
            )}
          </div>
        </details>
        <button
          type="button"
          aria-expanded={creating}
          onClick={() => setCreating(!creating)}
        >
          <Plus size={15} />
          New folder
        </button>
      </div>
      {!!view.selected.length && (
        <div className="material-folder-selection">
          {view.data?.folders
            .filter((f) => view.selected.includes(f.id))
            .map((f) => (
              <button
                type="button"
                key={f.id}
                onClick={() =>
                  view.select(view.selected.filter((id) => id !== f.id))
                }
                aria-label={`Remove ${f.title} from view`}
              >
                {folderLabel(
                  view.data?.folders ?? [],
                  f.id,
                  view.kind === "all",
                )}{" "}
                ×
              </button>
            ))}
        </div>
      )}
      {creating && (
        <form
          className="material-folder-create"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError("");
            try {
              const r = await apiFetch<{ folder: MaterialFolder }>(
                "/learning/folders",
                {
                  method: "POST",
                  body: {
                    title,
                    kind: view.kind === "all" ? "lesson" : view.kind,
                  },
                },
              );
              await client.invalidateQueries({
                queryKey: ["material-folders"],
              });
              await client.invalidateQueries({ queryKey: ["agent-threads"] });
              view.select([r.folder.id]);
              setTitle("");
              setCreating(false);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Folder name
            <input
              required
              maxLength={120}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Human anatomy"
            />
          </label>
          <button disabled={busy || !title.trim()}>Create folder</button>
        </form>
      )}
      {(error || view.error) && (
        <p role="alert">
          {error || view.error?.message}{" "}
          {view.error && (
            <button type="button" onClick={() => void view.refetch()}>
              Retry
            </button>
          )}
        </p>
      )}
    </section>
  );
}

/** Lesson destination picker; visible beside the composer so folder context is easy to change. */
export function AgentFolderPicker({
  view,
}: {
  view: ReturnType<typeof useMaterialFolders>;
}) {
  const [open, setOpen] = useState(false),
    [creating, setCreating] = useState(false),
    [title, setTitle] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const client = useQueryClient();
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismissable(root, open, close);
  const folders = orderFolders(view.data?.folders ?? []);
  const selectedNames = folders.filter((folder) =>
    view.selected.includes(folder.id),
  );
  return (
    <div className="agent-folder-picker" ref={root}>
      <button
        type="button"
        className="agent-folder-picker-trigger"
        aria-expanded={open}
        aria-controls="agent-folder-picker-options"
        onClick={() => setOpen(!open)}
      >
        <Folder size={15} aria-hidden="true" />
        <span>
          Save lesson to{" "}
          {selectedNames.length
            ? selectedNames.length === 1
              ? folderLabel(folders, selectedNames[0]!.id, true)
              : `${selectedNames.length} folders`
            : "folders"}
        </span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div
          id="agent-folder-picker-options"
          className="agent-folder-picker-menu"
        >
          <p>Choose one or more folders. The lesson will appear in each one.</p>
          {view.isPending ? (
            <LoadingState label="Loading folders…" />
          ) : view.error ? (
            <p role="alert">{view.error.message}</p>
          ) : folders.length ? (
            <div role="group" aria-label="Lesson folders">
              {folders.map((folder) => (
                <label key={folder.id}>
                  <input
                    type="checkbox"
                    checked={view.selected.includes(folder.id)}
                    onChange={(event) =>
                      view.select(
                        event.target.checked
                          ? [...view.selected, folder.id].slice(0, 20)
                          : view.selected.filter((id) => id !== folder.id),
                      )
                    }
                  />
                  <span>{folderLabel(folders, folder.id, true)}</span>
                </label>
              ))}
            </div>
          ) : (
            <p>No lesson folders yet. Create one to organize this lesson.</p>
          )}
          {creating ? (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                if (!title.trim()) return;
                setBusy(true);
                setError("");
                try {
                  const result = await apiFetch<{ folder: MaterialFolder }>(
                    "/learning/folders",
                    {
                      method: "POST",
                      body: {
                        title: title.trim(),
                        kind: view.kind === "all" ? "lesson" : view.kind,
                      },
                    },
                  );
                  await client.invalidateQueries({
                    queryKey: ["material-folders"],
                  });
                  view.select(
                    [...view.selected, result.folder.id].slice(0, 20),
                  );
                  setTitle("");
                  setCreating(false);
                } catch (cause) {
                  setError((cause as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <label>
                Folder name
                <input
                  autoFocus
                  required
                  maxLength={120}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Human anatomy"
                />
              </label>
              <button type="submit" disabled={busy || !title.trim()}>
                {busy ? "Creating…" : "Create folder"}
              </button>
              <button type="button" onClick={() => setCreating(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              className="agent-folder-picker-create"
              onClick={() => setCreating(true)}
            >
              <Plus size={14} aria-hidden="true" /> New lesson folder
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
export async function fileInFolders(
  kind: "lesson" | "source",
  itemId: string,
  folderIds: string[],
) {
  await apiFetch("/learning/folders/items", {
    method: "POST",
    body: { kind, itemId, folderIds },
  });
}
export function FileFolders({
  kind,
  itemId,
}: {
  kind: "lesson" | "source";
  itemId: string;
}) {
  const view = useMaterialFolders(),
    client = useQueryClient();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <details className="material-file-folders" data-menu>
      <summary>
        <Folder size={14} />
        Organize
      </summary>
      <div className="material-folder-options">
        {view.data?.folders.map((f) => {
          const selected = view
            .data!.folders.filter((f) =>
              f.items.some(
                (i) => (kind === "lesson" ? i.planId : i.sourceId) === itemId,
              ),
            )
            .map((f) => f.id);
          return (
            <label key={f.id}>
              <input
                type="checkbox"
                disabled={busy}
                checked={selected.includes(f.id)}
                onChange={async (e) => {
                  const ids = e.target.checked
                    ? [...selected, f.id]
                    : selected.filter((id) => id !== f.id);
                  setBusy(true);
                  setError("");
                  try {
                    await fileInFolders(kind, itemId, ids);
                    await client.invalidateQueries({
                      queryKey: ["material-folders"],
                    });
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              />
              {folderLabel(view.data?.folders ?? [], f.id, view.kind === "all")}
            </label>
          );
        })}
        {view.data && !view.data.folders.length && (
          <p>Create a folder using New folder above.</p>
        )}
        {view.error && <p role="alert">{view.error.message}</p>}
        {error && <p role="alert">{error}</p>}
      </div>
    </details>
  );
}
