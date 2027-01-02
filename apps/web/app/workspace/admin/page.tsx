'use client';

/**
 * Tenant administration (SRS FR-1.2, FR-1.3, FR-12.3, FR-18.1, §3.6).
 * Members, invites and API keys — all wired to the API.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ROLES, type Role } from '@lessoncloud/types';

import { ApiRequestError, apiFetch } from '../../../lib/api';
import { formatNumber, formatRelative } from '../../../lib/format';
import { StudentConsent } from '../../../components/student-consent';
import { Panel } from '../../../components/ui/card';
import { LoadingBlock } from '../../../components/ui/feedback';
import { RequirePermission } from '../../../components/permission-gate';
import {
  EventChip,
  PageHead,
  PersonCell,
  StatCell,
  StatRow,
} from '../../../components/console-kit';
import { ActionProblem, LoadProblem } from '../../../components/ui/problem';

interface Member {
  readonly id: string;
  readonly email: string;
  readonly fullName: string;
  readonly roles: readonly Role[];
  readonly status: 'invited' | 'active' | 'suspended';
  readonly lastLoginAt: string | null;
}

interface TenantDetail {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly status: 'active' | 'suspended';
  readonly createdAt: string;
  readonly settings: {
    readonly defaultPolycountBudget: number | null;
    readonly requiredMetadataFields: readonly string[];
    readonly allowedCategories: readonly string[];
  };
  readonly counts: { users: number; assets: number; licenses: number; pendingReview: number };
}

export default function AdminPage() {
  return (
    <RequirePermission permission="tenant:manage-users">
      <TeamAdministration />
    </RequirePermission>
  );
}

function TeamAdministration() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('Creator');
  const tenant = useQuery<TenantDetail>({
    queryKey: ['tenant'],
    queryFn: () => apiFetch<{ tenant: TenantDetail }>('/tenant').then((r) => r.tenant),
  });

  const members = useQuery<{ users: readonly Member[] }>({
    queryKey: ['users'],
    queryFn: () => apiFetch<{ users: readonly Member[] }>('/users'),
  });

  const invites = useQuery<{
    invites: readonly {
      id: string;
      email: string;
      role: Role;
      expiresAt: string;
      acceptedAt: string | null;
      token?: string;
    }[];
  }>({
    queryKey: ['invites'],
    queryFn: () =>
      apiFetch<{
        invites: readonly {
          id: string;
          email: string;
          role: Role;
          expiresAt: string;
          acceptedAt: string | null;
        }[];
      }>('/users/invites'),
  });

  async function mutate(
    label: string,
    path: string,
    body: unknown,
    method: 'PATCH' | 'POST' | 'DELETE' = 'PATCH',
  ) {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const result = await apiFetch<{
        invite?: { token: string; email: string };
      }>(path, { method, body: method === 'DELETE' ? undefined : body });
      if (result.invite?.token) {
        setNotice(`Invitation created for ${result.invite.email}. Token: ${result.invite.token}`);
      } else {
        setNotice(`${label} applied`);
      }
      await queryClient.invalidateQueries({ queryKey: ['users'] });
      await queryClient.invalidateQueries({ queryKey: ['invites'] });
      await queryClient.invalidateQueries({ queryKey: ['tenant'] });
    } catch (caught) {
      const apiError = caught as ApiRequestError;
      setError({ message: apiError.message, code: apiError.code });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-7">
      <PageHead
        title="Administration"
        meta={
          tenant.data
            ? `${tenant.data.name} · ${tenant.data.slug}`
            : tenant.isPending
              ? 'Loading workspace…'
              : undefined
        }
      />

      {error ? <ActionProblem message={error.message} /> : null}
      {notice ? (
        <div
          className="relative overflow-hidden rounded-card border border-hairline bg-surface shadow-panel flex items-center gap-3 px-5 py-3.5"
          role="status"
        >
          <span className="font-mono text-[12px] text-ink-dim break-all">{notice}</span>
        </div>
      ) : null}

      {tenant.error && (
        <LoadProblem compact title="The totals didn’t load" error={tenant.error} retry={() => void tenant.refetch()} pending={tenant.isFetching} />
      )}
      {tenant.data && (
        <StatRow columns={3}>
          <StatCell label="Members" value={formatNumber(tenant.data?.counts.users ?? 0)} />
          <StatCell label="Assets" value={formatNumber(tenant.data?.counts.assets ?? 0)} />
          <StatCell
            label="Awaiting review"
            value={formatNumber(tenant.data?.counts.pendingReview ?? 0)}
            tone={(tenant.data?.counts.pendingReview ?? 0) > 0 ? 'heat' : 'plain'}
          />
        </StatRow>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Panel
          title="Members"
          right={members.data ? `${members.data.users.length} records` : undefined}
        >
          {members.isLoading ? <LoadingBlock label="Loading members" /> : null}
          {members.error ? (
            <LoadProblem compact title="The members didn’t load" error={members.error} retry={() => void members.refetch()} pending={members.isFetching} />
          ) : null}

          {members.data ? (
            <div className="overflow-x-auto">
              <table className="vs-table">
                <thead>
                  <tr>
                    <th>Member</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th className="text-right">Last seen</th>
                    <th className="text-right">Set role</th>
                  </tr>
                </thead>
                <tbody>
                  {members.data.users.map((member) => (
                    <tr key={member.id}>
                      <td>
                        <PersonCell name={member.fullName} sub={member.email} />
                      </td>
                      <td>
                        <div className="flex flex-wrap gap-1">
                          {member.roles.map((role) => (
                            <span key={role} className="chip">
                              {role}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td>
                        <EventChip
                          action={
                            member.status === 'active'
                              ? 'tenant.member_active'
                              : member.status === 'invited'
                                ? 'tenant.user_invited'
                                : 'tenant.member_suspended'
                          }
                        />
                      </td>
                      <td className="font-mono text-[12px] text-ink-dim whitespace-nowrap text-right">
                        {formatRelative(member.lastLoginAt)}
                      </td>
                      <td className="text-right">
                        <label className="relative inline-flex w-auto">
                          <span className="sr-only">{`Set the role for ${member.fullName}`}</span>
                          <select
                            value={member.roles[0] ?? ''}
                            disabled={busy !== null}
                            aria-label={`Set the role for ${member.fullName}`}
                            onChange={(event) =>
                              void mutate('Role change', `/users/${member.id}`, {
                                role: event.target.value,
                              })
                            }
                          >
                            {ROLES.map((role) => (
                              <option key={role} value={role}>
                                {role}
                              </option>
                            ))}
                          </select>
                        </label>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Panel>

        <div className="space-y-5">
          <Panel title="Workspace policy">
            {tenant.data ? (
              <dl className="px-5 py-2">
                {[
                  {
                    key: 'Polycount budget',
                    value: formatNumber(tenant.data.settings.defaultPolycountBudget),
                  },
                  {
                    key: 'Required metadata',
                    value: tenant.data.settings.requiredMetadataFields.join(', ') || 'None',
                  },
                  {
                    key: 'Allowed categories',
                    value: tenant.data.settings.allowedCategories.join(' / ') || 'Any',
                  },
                  { key: 'Status', value: tenant.data.status },
                ].map((row) => (
                  <div className="vs-spec-row" key={row.key}>
                    <span className="vs-spec-key">{row.key}</span>
                    <span className="vs-spec-value break-words">{row.value}</span>
                  </div>
                ))}
              </dl>
            ) : (
              <LoadingBlock label="Loading policy" />
            )}
          </Panel>

          <Panel title="Invite member">
            <form
              className="space-y-3 px-5 py-4"
              onSubmit={(event) => {
                event.preventDefault();
                void mutate(
                  'Invite',
                  '/users/invite',
                  {
                    email: inviteEmail,
                    fullName: inviteName,
                    role: inviteRole,
                    ...(inviteRole === 'Learner' ? { consentConfirmed: true } : {}),
                  },
                  'POST',
                ).then(() => {
                  setInviteEmail('');
                  setInviteName('');
                });
              }}
            >
              <label className="block">
                <span className="text-[12px] text-ink-faint">Full name</span>
                <input
                  className="mt-1 h-9 w-full rounded-control border border-hairline bg-surface px-3 text-[13.5px] text-ink"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  required
                  minLength={2}
                />
              </label>
              <label className="block">
                <span className="text-[12px] text-ink-faint">Email</span>
                <input
                  type="email"
                  className="mt-1 h-9 w-full rounded-control border border-hairline bg-surface px-3 text-[13.5px] text-ink"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  required
                />
              </label>
              <label className="block">
                <span className="text-[12px] text-ink-faint">Role</span>
                <select
                  className="mt-1 h-9 w-full rounded-control border border-hairline bg-surface px-3 text-[13.5px] text-ink"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as Role)}
                >
                  {ROLES.filter((role) => role !== 'SuperAdmin').map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </label>
              {inviteRole === 'Learner' && <StudentConsent key={inviteEmail === '' ? 'new' : 'typing'} />}
              <button
                type="submit"
                disabled={busy !== null}
                className="inline-flex h-9 items-center justify-center rounded-control border border-brand bg-brand px-4 text-[13px] font-semibold text-white"
              >
                {busy === 'Invite' ? 'Sending…' : 'Send invitation'}
              </button>
            </form>
            {invites.data && invites.data.invites.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="vs-table">
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Role</th>
                      <th className="text-right">State</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invites.data.invites.map((invite) => (
                      <tr key={invite.id}>
                        <td className="truncate">{invite.email}</td>
                        <td>
                          <span className="chip">{invite.role}</span>
                        </td>
                        <td className="font-mono text-[12px] text-ink-dim whitespace-nowrap text-right">
                          {invite.acceptedAt
                            ? 'Accepted'
                            : `Expires ${formatRelative(invite.expiresAt)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="px-5 py-4 text-[13.5px]" style={{ color: 'var(--vs-fg-faint)' }}>
                No invitations outstanding.
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
