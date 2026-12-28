'use client';
import { experienceGalleryPath, sceneBuilderPath, simulationBuilderPath } from '../lib/studio-paths';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Folder,
  FolderOpen,
  FolderPlus,
  Search,
  FileText,
  ChevronRight,
  MoreHorizontal,
  ArrowLeft,
  ArrowRight,
  X,
  MoveRight,
  Plus,
  Home,
  Files,
  Trash2,
  TriangleAlert,
  Boxes,
  FlaskConical,
} from 'lucide-react';
import { apiFetch, API_PUBLIC_BASE } from '../lib/api';
import { useListQuery } from '../lib/use-list-query';
import { folderPath, folderLabel, isFolderWithin, orderFolders } from '../lib/material-folders';
import { useMaterialFolders } from './material-folders';
import { LibraryModelPreview } from './library-model-preview';
import { LessonThumb } from './lesson-cover';
import { SceneThumb } from './scene-thumb';
import { LoadingState } from './orbit-loader';
export interface MaterialFile {
  id: string;
  title: string;
  kind: 'lesson' | 'source';
  mime: string;
  status: string;
  modifiedAt: string;
  folderIds: string[];
  /** Lessons only. */
  publication?: 'draft' | 'published' | null;
  /** Lessons only: who can open the latest published version. */
  audience?: 'private' | 'link' | 'institution' | 'public' | null;
  /** Lessons only: the draft has changes the published version lacks. */
  outdated?: boolean;
  createdAt?: string;
}
const SIMULATION_MIME = 'application/x-lessoncloud-simulation';
/** A saved Scene Builder scene or simulation (stored as a library model). */
const isScene = (f: MaterialFile) =>
  f.mime === SIMULATION_MIME || f.mime === 'application/x-lessoncloud-scene';
const AUDIENCE_LABEL = {
  private: 'Ready · only you',
  link: 'Shared by link',
  institution: 'Institution',
  public: 'Public in Discover',
} as const;
function draftAge(createdAt?: string) {
  if (!createdAt) return '';
  const days = Math.floor((Date.now() - new Date(createdAt).getTime()) / 86_400_000);
  return days < 1 ? 'today' : days === 1 ? '1 day' : `${days} days`;
}
type Edit =
  | { action: 'new' | 'rename' | 'move-folder' | 'delete-folder'; id?: string }
  | { action: 'move' | 'add' | 'delete'; items: MaterialFile[] };
export function MaterialFileBrowser({
  initialKind = 'all',
  actions,
  onOpenModel,
  extraFilters,
  publication = 'all',
  selection,
  onSelection,
  renderSource,
  emptyAction,
}: {
  initialKind?: 'all' | 'lesson' | 'source' | 'model';
  actions?: ReactNode;
  onOpenModel?: (id: string) => void;
  extraFilters?: ReactNode;
  publication?: 'all' | 'drafts' | 'published';
  selection?: string[];
  onSelection?: (ids: string[]) => void;
  renderSource?: (file: MaterialFile) => ReactNode;
  emptyAction?: ReactNode;
}) {
  const view = useMaterialFolders(initialKind),
    client = useQueryClient(),
    { params, update } = useListQuery();
  const folders = orderFolders(view.data?.folders ?? []),
    active =
      view.selected.length === 1 ? folders.find((f) => f.id === view.selected[0]) : undefined;
  const unfiled = params.get('unfiled') === 'true',
    query = params.get('q') ?? '',
    page = Math.max(1, Number(params.get('page')) || 1);
  const kind =
    initialKind !== 'all'
      ? initialKind
      : ['all', 'lesson', 'source', 'model'].includes(params.get('kind') ?? '')
        ? params.get('kind')!
        : initialKind;
  const [navOpen, setNavOpen] = useState(false);
  const [localSelected, setLocalSelected] = useState<string[]>([]),
    [edit, setEdit] = useState<Edit | null>(null),
    [name, setName] = useState(''),
    [destination, setDestination] = useState(''),
    [destinations, setDestinations] = useState<string[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const selected = selection ?? localSelected;
  const setSelected = (ids: string[]) =>
    onSelection ? onSelection(ids.slice(0, 20)) : setLocalSelected(ids);
  const dialog = useRef<HTMLDialogElement>(null),
    browserRoot = useRef<HTMLElement>(null),
    returnFocus = useRef<HTMLElement | null>(null);
  const data = useQuery({
    queryKey: ['material-files', kind, view.selected.join(','), unfiled, query, page, publication],
    queryFn: () =>
      apiFetch<{ items: MaterialFile[]; total: number; page: number }>(
        `/learning/materials?${new URLSearchParams({ kind, folders: view.selected.join(','), unfiled: String(unfiled), q: query, publication, page: String(page) })}`,
      ),
  });
  useEffect(() => {
    if (data.data && page > Math.max(1, Math.ceil(data.data.total / 50)))
      update({ page: String(Math.max(1, Math.ceil(data.data.total / 50))) });
  }, [data.data?.total, page, update]);
  useEffect(() => {
    if (!onSelection) setLocalSelected([]);
  }, [kind, view.selected.join(','), unfiled, query, page, publication]);
  useEffect(() => {
    if (edit) {
      dialog.current?.showModal();
      if (edit.action === 'new' || edit.action === 'rename')
        dialog.current?.querySelector<HTMLInputElement>('input:not([type=checkbox])')?.focus();
    } else if (dialog.current?.open) dialog.current.close();
  }, [edit]);
  const navigate = (id?: string, loose = false) => {
    window.history.pushState(
      null,
      '',
      (() => {
        const u = new URL(location.href);
        u.searchParams.delete('page');
        u.searchParams.delete('q');
        if (id) u.searchParams.set('folders', id);
        else u.searchParams.delete('folders');
        if (loose) u.searchParams.set('unfiled', 'true');
        else u.searchParams.delete('unfiled');
        return u.pathname + u.search;
      })(),
    );
  };
  const refresh = async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['material-folders'] }),
      client.invalidateQueries({ queryKey: ['material-files'] }),
      client.invalidateQueries({ queryKey: ['agent-threads'] }),
    ]);
  };
  const close = () => {
    setEdit(null);
    requestAnimationFrame(() => {
      if (returnFocus.current?.isConnected) returnFocus.current.focus();
      else document.querySelector<HTMLInputElement>('.file-search input')?.focus();
    });
  };
  function open(edit: Edit) {
    const focused = document.activeElement as HTMLElement;
    returnFocus.current =
      focused.closest('details')?.querySelector<HTMLElement>('summary') ?? focused;
    browserRoot.current
      ?.querySelectorAll<HTMLDetailsElement>('.file-folder-menu[open]')
      .forEach((menu) => {
        menu.open = false;
      });
    setName('id' in edit ? (folders.find((f) => f.id === edit.id)?.title ?? '') : '');
    setDestination(active?.id ?? '');
    setDestinations(active ? [active.id] : []);
    setError('');
    setEdit(edit);
  }
  const locationLabel =
    initialKind === 'model'
      ? 'All assets'
      : initialKind === 'source'
        ? 'All sources'
        : initialKind === 'lesson'
          ? 'All lessons'
          : 'All files';
  const files = data.data?.items ?? [],
    chosen = files.filter((f) => selected.includes(f.id));
  const selectable = files.filter((f) => !onSelection || f.status === 'ready');
  const selectedHere = selectable.filter((f) => selected.includes(f.id)).length;
  const atLimit = !!onSelection && selected.length >= 20;
  const allSelected = selectable.length > 0 && selectedHere === selectable.length;
  const children = folders.filter((f) => (f.parentId ?? null) === (active?.id ?? null));
  const folderMenu = (id: string) => (
    <details className="file-folder-menu" data-menu>
      <summary aria-label={`Actions for ${folders.find((f) => f.id === id)?.title}`}>
        <MoreHorizontal size={16} />
      </summary>
      <div>
        <button type="button" onClick={() => open({ action: 'rename', id })}>
          Rename
        </button>
        <button
          type="button"
          onClick={() => {
            open({ action: 'move-folder', id });
            setDestination(folders.find((f) => f.id === id)?.parentId ?? '');
          }}
        >
          Move folder…
        </button>
        <button type="button" onClick={() => open({ action: 'delete-folder', id })}>
          Remove folder…
        </button>
      </div>
    </details>
  );
  return (
    <section ref={browserRoot} className="file-browser" aria-label="Files and folders">
      <button
        className="file-navigation-toggle"
        type="button"
        aria-expanded={navOpen}
        onClick={() => setNavOpen(!navOpen)}
      >
        <Folder size={16} />
        Browse folders
      </button>
      <aside
        className={`file-navigation${navOpen ? ' is-open' : ''}`}
        aria-label="Folder navigation"
      >
        <button
          type="button"
          className={!active && !unfiled && !view.selected.length ? 'is-current' : ''}
          onClick={() => navigate()}
        >
          <Files size={17} />
          {locationLabel}
        </button>
        <button
          type="button"
          className={unfiled ? 'is-current' : ''}
          onClick={() => navigate(undefined, true)}
        >
          <Home size={17} />
          Home
        </button>
        <div className="file-navigation-label">
          <span>Folders</span>
        </div>
        {view.isPending && <LoadingState label="Loading folders…" />}
        {folders.map((f) => (
          <div
            className="file-folder-navigation-row"
            key={f.id}
            style={{
              paddingLeft: Math.min(folderPath(folders, f.id).length - 1, 5) * 12,
            }}
          >
            <button
              type="button"
              className={active?.id === f.id ? 'is-current' : ''}
              aria-current={active?.id === f.id ? 'location' : undefined}
              onClick={() => navigate(f.id)}
            >
              {active?.id === f.id ? <FolderOpen size={16} /> : <Folder size={16} />}
              <span>{f.title}</span>
            </button>
            {folderMenu(f.id)}
          </div>
        ))}
        {!view.isPending && !folders.length && !view.error && <p>Your folders will appear here.</p>}
      </aside>
      <div className="file-main">
        <header className="file-browser-heading">
          <nav aria-label="Folder path">
            <button type="button" onClick={() => navigate()}>
              {locationLabel}
            </button>
            {unfiled && (
              <>
                <ChevronRight size={14} />
                <span>Home</span>
              </>
            )}
            {active &&
              folderPath(folders, active.id).map((f) => (
                <span key={f.id}>
                  <ChevronRight size={14} />
                  <button type="button" onClick={() => navigate(f.id)}>
                    {f.title}
                  </button>
                </span>
              ))}
            {view.selected.length > 1 && (
              <span>
                <ChevronRight size={14} />
                {view.selected.length} working folders
              </span>
            )}
          </nav>
          <div>
            {actions}
            <button
              type="button"
              className="file-new-folder"
              onClick={() => open({ action: 'new' })}
            >
              <FolderPlus size={16} />
              New folder
            </button>
          </div>
        </header>
        <div className="file-browser-tools">
          {extraFilters}
          <label className="file-search">
            <Search size={16} />
            <span className="sr-only">Search files in this location</span>
            <input
              type="search"
              value={query}
              maxLength={200}
              placeholder={active ? `Search in ${active.title}` : 'Search your files'}
              onChange={(e) => update({ q: e.target.value || null, page: null })}
            />
          </label>
          {initialKind === 'all' && (
            <label>
              <span className="sr-only">File type</span>
              <select value={kind} onChange={(e) => update({ kind: e.target.value, page: null })}>
                <option value="all">All types</option>
                <option value="lesson">Lessons</option>
                <option value="model">3D models</option>
                <option value="source">Uploaded material</option>
              </select>
            </label>
          )}
        </div>
        {(view.error || data.error || (!edit && error)) && (
          <div className="file-error" role="alert">
            {error ||
              (view.error
                ? 'We couldn’t load your folders.'
                : 'We couldn’t load files in this location.')}
            <button
              type="button"
              onClick={() => {
                void view.refetch();
                void data.refetch();
              }}
            >
              Retry
            </button>
          </div>
        )}
        {!query && view.selected.length < 2 && children.length > 0 && (
          <div className="file-folder-grid" aria-label="Folders in this location">
            {children.map((f) => (
              <div className="file-folder-tile" key={f.id}>
                <button type="button" onClick={() => navigate(f.id)}>
                  <Folder size={29} strokeWidth={1.5} />
                  <span>
                    <strong>{f.title}</strong>
                    <small>
                      {f.items.length} {f.items.length === 1 ? 'item' : 'items'}
                      {f._count?.children ? ` · ${f._count.children} subfolders` : ''}
                    </small>
                  </span>
                </button>
                {folderMenu(f.id)}
              </div>
            ))}
          </div>
        )}
        {onSelection && (
          <p role="status" className="py-2 text-sm text-ink-dim">
            {selected.length} of 20 files selected.{' '}
            {atLimit ? 'Deselect a file to choose another.' : 'Only ready files can be selected.'}
          </p>
        )}
        {chosen.length > 0 && (
          <div className="file-selection-bar">
            <span>
              {chosen.length} selected
              {selected.length > chosen.length ? ' on this page' : ''}
            </span>
            <button type="button" onClick={() => open({ action: 'move', items: chosen })}>
              <MoveRight size={15} />
              Move…
            </button>
            <button type="button" onClick={() => open({ action: 'add', items: chosen })}>
              <Plus size={15} />
              Add to folders…
            </button>
            <button
              type="button"
              className="file-delete-action"
              disabled={!chosen.some((f) => f.kind === 'lesson' || isScene(f))}
              title={
                chosen.some((f) => f.kind === 'lesson' || isScene(f))
                  ? 'Delete the selected lessons and simulations'
                  : 'Only lessons and simulations can be deleted here'
              }
              onClick={() => open({ action: 'delete', items: chosen })}
            >
              <Trash2 size={15} />
              Delete…
            </button>
            <button type="button" onClick={() => setSelected([])} aria-label="Clear file selection">
              <X size={16} />
            </button>
          </div>
        )}
        {data.isPending && (
          <p className="file-empty" role="status">
            Loading files…
          </p>
        )}
        {!data.isPending && !data.error && files.length === 0 && (
          <div className="file-empty">
            <FolderOpen size={30} strokeWidth={1.4} />
            <h3>
              {query
                ? initialKind === 'lesson'
                  ? 'No lessons match this view'
                  : 'No files match your search'
                : active
                  ? children.length
                    ? 'No files in this folder'
                    : 'This folder is empty'
                  : 'No files in this view'}
            </h3>
            <p>
              {active
                ? 'Move or add files here, or create new material in this folder.'
                : 'Try another location or file type, or add your first material.'}
            </p>
            {(query || (initialKind === 'all' && kind !== 'all') || unfiled) && (
              <button
                type="button"
                onClick={() => update({ q: null, kind: null, page: null, unfiled: null })}
              >
                Clear filters
              </button>
            )}
            {emptyAction ??
              (initialKind === 'model' ? (
                <Link href={experienceGalleryPath}>
                  Find a 3D model <ArrowRight size={14} />
                </Link>
              ) : (
                <Link href={`/workspace/lessons?create=1${active ? `&folders=${active.id}` : ''}`}>
                  Create lesson <ArrowRight size={14} />
                </Link>
              ))}
          </div>
        )}
        {!!files.length && (
          <div className="file-table-scroll">
            <table className="file-table">
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label={
                        onSelection
                          ? 'Select ready files on this page, up to 20 total'
                          : 'Select all files on this page'
                      }
                      ref={(input) => {
                        if (input) input.indeterminate = selectedHere > 0 && !allSelected;
                      }}
                      disabled={!selectable.length || (atLimit && !selectedHere)}
                      checked={allSelected}
                      onChange={(event) =>
                        setSelected(
                          event.target.checked && !atLimit
                            ? [...new Set([...selected, ...selectable.map((f) => f.id)])]
                            : selected.filter((id) => !selectable.some((f) => f.id === id)),
                        )
                      }
                    />
                  </th>
                  <th>Name</th>
                  <th>Type</th>
                  <th>Location</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {files.map((f) => {
                  const model = f.mime === 'model/gltf-binary',
                    scene = isScene(f),
                    type =
                      f.kind === 'lesson'
                        ? 'Lesson'
                        : scene
                          ? f.mime === SIMULATION_MIME
                            ? 'Simulation'
                            : 'Simulation'
                          : model
                          ? '3D model'
                          : f.mime.startsWith('image/')
                            ? 'Image'
                            : 'Document';
                  const href =
                    f.kind === 'lesson'
                      ? `/workspace/drafts/${f.id}`
                      : scene
                        ? `${f.mime === SIMULATION_MIME ? simulationBuilderPath : sceneBuilderPath}${f.mime === SIMULATION_MIME ? '&' : '?'}scene=${f.id}`
                        : model
                        ? `/workspace/library/${f.id}`
                        : `${API_PUBLIC_BASE}/learning/sources/${f.id}/file`;
                  return (
                    <tr key={f.id} className={selected.includes(f.id) ? 'is-selected' : ''}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${f.title}`}
                          disabled={
                            !!onSelection &&
                            (f.status !== 'ready' ||
                              (!selected.includes(f.id) && selected.length >= 20))
                          }
                          checked={selected.includes(f.id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, f.id]
                                : selected.filter((id) => id !== f.id),
                            )
                          }
                        />
                      </td>
                      <td>
                        <div className="file-name">
                          {model ? (
                            <span className="file-model-preview">
                              <LibraryModelPreview
                                title={f.title}
                                src={`${API_PUBLIC_BASE}/learning/library/${f.id}/thumbnail`}
                                modelUrl={`${API_PUBLIC_BASE}/learning/library/${f.id}/file`}
                              />
                            </span>
                          ) : type === 'Image' ? (
                            <img
                              className="file-image-preview"
                              src={`${API_PUBLIC_BASE}/learning/sources/${f.id}/file`}
                              alt=""
                              loading="lazy"
                            />
                          ) : scene ? (
                            <SceneThumb
                              sceneId={f.id}
                              className="file-image-preview file-lesson-cover"
                              fallback={
                                f.mime === SIMULATION_MIME ? <FlaskConical size={20} /> : <Boxes size={20} />
                              }
                            />
                          ) : f.kind === 'lesson' ? (
                            <LessonThumb
                              className="file-image-preview file-lesson-cover"
                              lessonId={f.id}
                              fallback={<FileText size={20} />}
                            />
                          ) : (
                            <FileText size={20} />
                          )}
                          <span>
                            {model && onOpenModel ? (
                              <button type="button" onClick={() => onOpenModel(f.id)}>
                                {f.title}
                              </button>
                            ) : (
                              <Link href={href}>{f.title}</Link>
                            )}
                            {f.kind === 'source' && renderSource?.(f)}
                            {f.status !== 'ready' && (
                              <small>
                                {f.status === 'failed'
                                  ? 'Needs attention'
                                  : f.status === 'extracting'
                                    ? 'Preparing file'
                                    : f.status}
                              </small>
                            )}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className="file-type-cell">
                          {type}
                          {f.kind === 'lesson' && f.publication && (
                            <span
                              className={`file-status-badge is-${f.publication}`}
                              data-audience={f.audience ?? undefined}
                            >
                              {f.publication === 'published'
                                ? AUDIENCE_LABEL[f.audience ?? 'private']
                                : `Draft · ${draftAge(f.createdAt)}`}
                            </span>
                          )}
                          {f.kind === 'lesson' &&
                            (f.publication === 'draft' ||
                              f.outdated ||
                              f.audience === 'private') && (
                              <Link
                                className="file-publish-link"
                                href={`/workspace/drafts/${f.id}?publish=1`}
                                title={
                                  f.publication === 'draft'
                                    ? 'Publish so students can open it'
                                    : f.outdated
                                      ? 'Publish your latest changes'
                                      : 'Share it with students'
                                }
                              >
                                {f.publication === 'draft'
                                  ? 'Publish'
                                  : f.outdated
                                    ? 'Publish changes'
                                    : 'Share'}
                              </Link>
                            )}
                        </span>
                      </td>
                      <td>
                        {f.folderIds.length
                          ? f.folderIds.map((id) => folderLabel(folders, id) || 'Folder').join(', ')
                          : 'Home'}
                      </td>
                      <td>
                        <time dateTime={f.modifiedAt}>
                          {new Intl.DateTimeFormat('en', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          }).format(new Date(f.modifiedAt))}
                        </time>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!!data.data && data.data.total > 50 && (
          <footer className="file-pagination">
            <span>
              {(page - 1) * 50 + 1}–{Math.min(page * 50, data.data.total)} of {data.data.total}
            </span>
            <button
              type="button"
              disabled={page === 1}
              onClick={() => update({ page: String(page - 1) })}
            >
              <ArrowLeft size={15} />
              Previous
            </button>
            <button
              type="button"
              disabled={page * 50 >= data.data.total}
              onClick={() => update({ page: String(page + 1) })}
            >
              Next
              <ArrowRight size={15} />
            </button>
          </footer>
        )}
      </div>
      <dialog
        ref={dialog}
        className="file-action-dialog"
        onCancel={(e) => {
          e.preventDefault();
          if (!busy) close();
        }}
        onClose={() => {
          if (edit && !busy) close();
        }}
        aria-labelledby="file-action-title"
      >
        {edit && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError('');
              try {
                if (edit.action === 'new') {
                  const r = await apiFetch<{ folder: { id: string } }>('/learning/folders', {
                    method: 'POST',
                    body: {
                      title: name,
                      parentId: destination || null,
                      kind: initialKind === 'all' ? 'lesson' : initialKind,
                    },
                  });
                  await refresh();
                  navigate(r.folder.id);
                } else if (edit.action === 'rename')
                  await apiFetch(`/learning/folders/${edit.id}`, {
                    method: 'PATCH',
                    body: { title: name },
                  });
                else if (edit.action === 'move-folder')
                  await apiFetch(`/learning/folders/${edit.id}`, {
                    method: 'PATCH',
                    body: { parentId: destination || null },
                  });
                else if (edit.action === 'delete-folder') {
                  await fetchRemoveFolder(edit.id!);
                  if (active?.id === edit.id) navigate();
                } else if (edit.action === 'delete') {
                  const lessons = edit.items.filter((f) => f.kind === 'lesson');
                  const scenes = edit.items.filter(isScene);
                  const failed: string[] = [];
                  for (const lesson of lessons) {
                    try {
                      await apiFetch(`/learning/lesson-plans/${lesson.id}`, { method: 'DELETE' });
                    } catch (cause) {
                      failed.push(`“${lesson.title}”: ${(cause as Error).message}`);
                    }
                  }
                  // A simulation is only its description: its models stay in the library.
                  for (const scene of scenes) {
                    try {
                      await apiFetch(`/learning/library/${scene.id}`, { method: 'DELETE' });
                    } catch (cause) {
                      failed.push(`“${scene.title}”: ${(cause as Error).message}`);
                    }
                  }
                  await refresh();
                  setSelected([]);
                  if (failed.length) throw new Error(failed.join(' '));
                } else if ('items' in edit)
                  await apiFetch('/learning/folders/organize', {
                    method: 'POST',
                    body: {
                      items: edit.items.map((f) => ({
                        kind: f.kind,
                        itemId: f.id,
                      })),
                      folderIds:
                        edit.action === 'add' ? destinations : destination ? [destination] : [],
                      operation: edit.action,
                    },
                  });
                await refresh();
                if ('items' in edit) setSelected([]);
                close();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <header>
              <h2 id="file-action-title">
                {edit.action === 'new'
                  ? 'New folder'
                  : edit.action === 'rename'
                    ? 'Rename folder'
                    : edit.action === 'move-folder'
                      ? 'Move folder'
                      : edit.action === 'delete-folder'
                        ? 'Remove folder'
                        : edit.action === 'delete'
                          ? 'Delete lessons?'
                          : edit.action === 'move'
                          ? 'Move selected files'
                          : 'Add files to folders'}
              </h2>
              <button
                type="button"
                aria-label="Close folder action"
                disabled={busy}
                onClick={close}
              >
                <X size={18} />
              </button>
            </header>
            {(edit.action === 'new' || edit.action === 'rename') && (
              <label>
                Folder name
                <input
                  autoFocus
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
            )}
            {edit.action === 'delete-folder' ? (
              <p>
                Remove “{folders.find((f) => f.id === edit.id)?.title}”? Files are kept. Subfolders
                and conversations return to the top level.
              </p>
            ) : edit.action === 'delete' ? (
              (() => {
                const lessons = edit.items.filter((f) => f.kind === 'lesson');
                const scenes = edit.items.filter(isScene);
                const others = edit.items.length - lessons.length - scenes.length;
                return (
                  <div className="file-delete-warning">
                    <p className="file-delete-alert">
                      <TriangleAlert size={18} aria-hidden />
                      <span>
                        {lessons.length === 1
                          ? `“${lessons[0]!.title}” will be deleted for good, with its slides, notes and quiz. `
                          : lessons.length > 1
                            ? `${lessons.length} lessons will be deleted for good, with their slides, notes and quizzes. `
                            : ''}
                        {scenes.length === 1
                          ? `The simulation “${scenes[0]!.title}” will be deleted for good. `
                          : scenes.length > 1
                            ? `${scenes.length} simulations will be deleted for good. `
                            : ''}
                        This can’t be undone.
                      </span>
                    </p>
                    {lessons.length + scenes.length > 1 && (
                      <ul>
                        {[...lessons, ...scenes].slice(0, 6).map((l) => (
                          <li key={l.id}>{l.title}</li>
                        ))}
                        {lessons.length + scenes.length > 6 && (
                          <li>and {lessons.length + scenes.length - 6} more</li>
                        )}
                      </ul>
                    )}
                    <p>
                      <strong>Your 3D models and their markers are kept.</strong> The models stay in your
                      library, and markers a lesson added to a model are saved onto that model.
                    </p>
                    {others > 0 && (
                      <p>
                        {others} selected {others === 1 ? 'file is' : 'files are'} not a lesson or simulation
                        and won’t be deleted.
                      </p>
                    )}
                    <p className="file-delete-note">Published lessons must be made private first.</p>
                  </div>
                );
              })()
            ) : edit.action === 'add' ? (
              <fieldset>
                <legend>Choose one or more folders</legend>
                {folders.map((f) => (
                  <label key={f.id}>
                    <input
                      type="checkbox"
                      checked={destinations.includes(f.id)}
                      onChange={(e) =>
                        setDestinations(
                          e.target.checked
                            ? [...destinations, f.id]
                            : destinations.filter((id) => id !== f.id),
                        )
                      }
                    />
                    {folderLabel(folders, f.id)}
                  </label>
                ))}
              </fieldset>
            ) : (
              edit.action !== 'rename' && (
                <label>
                  Location
                  <select value={destination} onChange={(e) => setDestination(e.target.value)}>
                    <option value="">{edit.action === 'move' ? 'Home' : 'Top level'}</option>
                    {folders
                      .filter(
                        (f) =>
                          edit.action !== 'move-folder' || !isFolderWithin(folders, f.id, edit.id!),
                      )
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {folderLabel(folders, f.id)}
                        </option>
                      ))}
                  </select>
                </label>
              )
            )}
            {edit.action === 'move' && (
              <p>
                Moves these files out of their current folders. Use Add to folders to keep existing
                locations.
              </p>
            )}
            {error && (
              <p role="alert" className="file-error">
                {error}
              </p>
            )}
            <footer>
              <button type="button" disabled={busy} onClick={close}>
                Cancel
              </button>
              <button
                className={`file-confirm${edit.action === 'delete' ? ' is-danger' : ''}`}
                disabled={
                  busy ||
                  ((edit.action === 'new' || edit.action === 'rename') && !name.trim()) ||
                  (edit.action === 'add' && !destinations.length)
                }
              >
                {busy
                  ? edit.action === 'delete'
                    ? 'Deleting…'
                    : 'Saving…'
                  : edit.action === 'delete-folder'
                    ? 'Remove folder'
                    : edit.action === 'delete'
                      ? 'Delete for good'
                      : edit.action === 'new'
                      ? 'Create folder'
                      : edit.action === 'rename'
                        ? 'Save name'
                        : edit.action === 'add'
                          ? 'Add to folders'
                          : 'Move'}
              </button>
            </footer>
          </form>
        )}
      </dialog>
    </section>
  );
}
async function fetchRemoveFolder(id: string) {
  await apiFetch(`/learning/folders/${id}`, { method: 'DELETE' });
}
