'use client';

/**
 * Permission gate for console screens (SRS §3.6).
 *
 * The API is the authority: every request is re-checked server-side against the §3.6 matrix, and a
 * role that lacks a permission gets a 403 whatever the UI does. But a screen that mounts its
 * queries first and *then* discovers it is not allowed produces the worst of both worlds — two
 * failed requests per visit, a browser console full of 403s, and a page that renders a broken
 * version of a tool the caller cannot use.
 *
 * So the check happens before the subtree mounts. The gate is keyed on the same permission the API
 * enforces and the navigation uses to decide whether to show the door at all, which keeps one
 * matrix in charge of all three.
 *
 * The refusal says what the page needs, in which workspace, and who can change it.
 */
import Link from 'next/link';

import type { Permission } from '@lessoncloud/types';

import { useSession } from '../lib/session';
import { Panel } from './ui/card';
import { LoadingBlock } from './ui/feedback';

/** Human wording for the permissions a whole screen is gated behind. */
const PERMISSION_LABEL: Partial<Record<Permission, string>> = {
  'review:view-queue': 'Review the submission queue',
  'review:decide': 'Approve, reject or request changes',
  'audit:view': 'Read the audit ledger',
  'tenant:manage-users': 'Manage workspace members and roles',
  'catalog:view': 'View the catalogue',
  'asset:upload-own': 'Upload assets',
  'tenant:manage': 'Change workspace settings',
};

export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  /** Mounted only when the caller holds the permission, so no doomed request is ever sent. */
  children: React.ReactNode;
}) {
  const { can, session, isLoading } = useSession();

  if (can(permission)) return <>{children}</>;

  // Before the session resolves there is nothing to refuse yet. Showing the panel here would make
  // every first paint claim a permission problem, so the gate stays neutral instead.
  if (isLoading || !session) return <LoadingBlock label="Checking your access" />;

  return (
    <div className="mx-auto max-w-2xl">
      <Panel
        title="No access"
      >
        <div className="px-5 py-6">
          <h2 className="font-medium leading-[1.1] tracking-[-0.021em] text-ink text-2xl">
            You don’t have access to this page
          </h2>

          <p
            className="mt-4 max-w-[62ch] text-[13.5px] leading-relaxed"
            style={{ color: 'var(--vs-fg-dim)' }}
          >
            It needs permission to{' '}
            <strong style={{ color: 'var(--fc-fg)' }}>
              {(PERMISSION_LABEL[permission] ?? 'use this page').replace(/^./, (c) => c.toLowerCase())}
            </strong>
            , which your account doesn’t have in {session.tenant.name}.
          </p>

          <div className="mt-6 flex flex-wrap gap-2">
            <Link
              href="/workspace"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-control border px-4 text-[14px] font-semibold transition-all duration-200 ease-standard border-brand bg-brand text-white shadow-heat hover:border-brand-warm hover:bg-brand-warm"
            >
              Back to Home
            </Link>
            <Link
              href="/workspace/notifications"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-control border border-transparent bg-veil-8 px-4 text-[14px] font-semibold text-ink transition-all duration-200 ease-standard hover:bg-veil-12"
            >
              Your notifications
            </Link>
          </div>

          <div
            className="text-[12px] tracking-[0.01em] text-ink-faint mt-6 border-t pt-4 leading-relaxed"
            style={{ borderColor: 'var(--vs-line)' }}
          >
            If you need it, ask an administrator of this workspace to change your role.
          </div>
        </div>
      </Panel>
    </div>
  );
}
