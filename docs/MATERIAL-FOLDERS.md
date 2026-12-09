# Material folders

Implemented locally on `codex/self-hosted-agent-harness`, 5 December 2026. Apply `20261205140000_material_folders`, `20261205150000_folder_tree`, and `20261205152000_folder_workspaces` before deploying the API, worker and web changes. All three migrations are applied to the local development database. Hosted services have not been redeployed in this pass.

## Folder and file model

Folders are account-owned, can contain subfolders, and organize private lesson plans and learning sources (models, documents and images). Membership is many-to-many: Add to folders preserves existing locations; Move replaces them without duplicating files. An item can appear in several selected folders but is listed once. Conversations retain one primary folder.

Names are case-insensitive within a parent. Creation and tree changes serialize per owner. Renaming and moving validate ownership, sibling-name conflicts and ancestor cycles. Removing a folder keeps its materials, promotes its direct subfolders and conversations to the top level, and removes only that folder's memberships. Shared releases owned by another author remain in Shared with me.

`createLearningFolder`, `updateLearningFolder` and `setLearningItemFolders` share validation between the API and worker. Bulk organization locks each owned item before reading its memberships, validates every target, and rolls the complete batch back on failure. Tenant RLS and authenticated owner checks remain in force. Folder operations cannot publish content or change its permissions.

## File workspace

Teaching materials, Library and My sources share the file-browser component with separate fixed content scopes: a folder sidebar, breadcrumbs, subfolder tiles, searchable file rows, pagination and multi-selection. Folder menus provide Rename, Move and Remove. The selection toolbar distinguishes Move from Add to folders. Dialogs support Escape and restore focus; errors retain the user's inputs. Mobile navigation collapses behind Browse folders.

Folder scope, search, type and page use URL parameters. Back/Forward restores locations. Multiple working folders use the existing comma-separated `folders` parameter. Model rows retain a compact preview. Existing model upload, Sketchfab, lesson creation, shared lessons and document upload entry points remain available.

Ask AI uses compact selectors with full nested-folder paths and workspace labels. My sources uses the folder tree with selectable reference rows and expandable passages. New uploads inherit working folders. New conversations started in exactly one working folder use it as their primary folder. Generated lessons/images use selected working folders or the conversation's folder when no explicit scope was selected.

## Agent actions

- `create_folder`: create/reuse a named private folder, optionally inside an owned parent, and use it for the conversation.
- `organize_folder`: add or move selected owned lesson/model/sources into an existing folder or a new named folder.
- `rename_folder`: rename an owned folder.
- `move_folder`: move an owned folder into another owned folder or to the top level.

The coordinator receives owned folder IDs, names and parent IDs for folder requests. A dependent step can reference the folder produced by its predecessor using `previous`. Plan mode proposes these changes for review; Act mode executes authorized private work. Existing manifest, checkpoint, lease and replay protections apply. Tools validate references even when the model supplies them.

## Verification

API coverage includes nested folders, per-parent names, bulk Add/Move, concurrent additions, exact pagination totals, foreign ownership, cycle rejection, whole-batch rollback and removal preserving materials. Worker tests cover folder tools, dependent execution, replay, Plan previews and artifact folder inheritance. BrowserOS checks exercised new folders/subfolders, file selection and Move, rename, Escape, nested navigation and a real model-driven folder creation inside the requested parent. At 375, 768, 1280 and 1920 CSS pixels, the file workspace had no document horizontal overflow. Full screen-reader and browser 200% zoom audits were not performed.

## Workspace separation and 3D-first lessons — 7 December follow-up

Library lists only 3D assets; My sources lists documents, notes, reference links and images; Teaching materials lists lesson plans. A stale `kind` URL cannot switch a fixed workspace into a different content category. The materials API excludes model binaries and view snapshots from `kind=source`.

New folders have `scope=lesson|source|model`. Their trees and item counts are scoped in the API. A parent in a different scoped workspace cannot contain a child from another area. The migration classifies homogeneous legacy trees, puts empty legacy trees into Lessons, and retains mixed legacy projects as `all` to preserve their memberships and conversations.

When a lesson and its supporting image are generated from another area's working folder, shared filing resolves a matching folder path in each artifact's workspace. This preserves project organization without putting source images in the lesson list or lesson drafts in the asset Library. New agent folders accept `folderScope`; the default follows selected material or Lessons.

New AI lessons require a relevant 3D model. Legacy image-only/text-only composer preferences cannot bypass that requirement. The agent can choose a matching owned ready model from the offered catalog; an invented, unavailable or AI-restricted model keeps the gate closed. Missing matches lead to an upload/library/Sketchfab selection, rather than silently substituting an unrelated object. Supporting illustration briefs remain automatic when image service configuration permits, and images never replace scored model activities. Existing manual and published lessons are preserved.
