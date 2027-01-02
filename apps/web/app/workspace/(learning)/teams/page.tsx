'use client';

import { TeamWelcome } from './team-welcome';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { TeamList, TeachingTeam } from '@/lib/teaching-teams';
import { LearningLayout, Panel, Notice, action, primaryAction, control } from '@/components/learning-ui';
import { CardsSkeleton } from '@/components/skeletons';
import { ActionProblem, LoadProblem } from '../../../../components/ui/problem';

export default function TeamsPage() {
  const { session } = useSession();
  const me = session?.user.id;
  const list = useQuery({
    queryKey: ['teaching-teams', me],
    enabled: !!me,
    queryFn: () => apiFetch<TeamList>('/learning/teams'),
  });
  const [draft, setDraft] = useState<{ team: TeachingTeam; index?: number; title: string; notes: string }>();
  const change = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<{ code?: string }>('/learning/teams', { method: 'POST', body }),
    onSuccess: async (_, input) => {
      if (input.action === 'save' || input.action === 'remove') setDraft(undefined);
      await list.refetch();
    },
  });
  const data = list.data;
  const busy = change.isPending;
  return (
    <LearningLayout title="Teaching teams" description="Create and share lesson outlines with colleagues.">
      {list.error && !data && (
        <LoadProblem title="Your teams didn’t load" error={list.error} retry={() => void list.refetch()} pending={list.isFetching} />
      )}
      {list.isPending && <CardsSkeleton label="Loading teams…" count={3} />}
      {data && !data.ready && <Notice>Teaching teams are awaiting platform setup.</Notice>}
      {change.error && <ActionProblem message={change.error.message} />}
      {data && !data.teams.length && (
        <TeamWelcome
          canHost={!!data?.canHost}
          busy={busy}
          onAction={data?.ready ? (body) => change.mutate(body) : undefined}
        />
      )}
      {data?.ready && data.teams.length > 0 && (
        <div className="space-y-5">
          <Panel>
            <div className="flex flex-wrap gap-4">
              {data.canHost ? (
                !data.teams.some((t) => t.owner === me) && (
                  <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      change.mutate({ action: 'create', name: new FormData(e.currentTarget).get('name') });
                    }}
                  >
                    <input
                      required
                      name="name"
                      className={control}
                      placeholder="Team name"
                      aria-label="Team name"
                      maxLength={100}
                    />
                    <button className={primaryAction} disabled={busy}>
                      Create team
                    </button>
                  </form>
                )
              ) : (
                <Link href="/pricing" className={action}>
                  Host a team with Pro →
                </Link>
              )}
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  change.mutate({ action: 'join', code: new FormData(e.currentTarget).get('code') });
                }}
              >
                <input
                  required
                  name="code"
                  className={control}
                  placeholder="One-time invite code"
                  aria-label="One-time invite code"
                />
                <button className={action} disabled={busy}>
                  Join team
                </button>
              </form>
              <button className={action} onClick={() => void list.refetch()}>
                Refresh drafts
              </button>
            </div>
            <p className="mt-3 text-sm text-ink-dim">
              Your name and anything you write here are visible to team members. Your private lessons stay
              private.
            </p>
          </Panel>

          {data.teams.map((team) => {
            const mine = me === team.owner;
            const editing = draft?.team.owner === team.owner ? draft : undefined;
            return (
              <Panel key={team.owner}>
                <h2 className="text-xl font-bold">{team.name}</h2>
                <div className="my-3 flex flex-wrap items-center gap-3">
                  <button
                    disabled={busy}
                    className={primaryAction}
                    onClick={() => setDraft({ team, title: '', notes: '' })}
                  >
                    New lesson outline
                  </button>
                  {mine && (
                    <button
                      disabled={busy}
                      className={action}
                      onClick={() => change.mutate({ action: 'invite' })}
                    >
                      Generate invite code
                    </button>
                  )}
                  {Object.entries(team.members).map(([member, name]) => (
                    <span key={member}>
                      {name}{' '}
                      {(mine || member === me) && (
                        <button
                          disabled={busy}
                          className="text-sm text-brand"
                          onClick={() => {
                            if (confirm(mine ? 'Remove this teammate?' : 'Leave this team?'))
                              change.mutate({ action: 'remove', owner: team.owner, member });
                          }}
                        >
                          {mine ? 'Remove' : 'Leave'}
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {mine && change.data?.code && (
                  <p className="break-all">
                    Share this code privately. It expires in 48 hours, after one use or when replaced.{' '}
                    <code>{change.data.code}</code>
                  </p>
                )}
                {editing && (
                  <form
                    className="my-4 grid gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      change.mutate({
                        action: 'save',
                        owner: team.owner,
                        index: editing.index,
                        revision: editing.team.revision,
                        title: editing.title,
                        notes: editing.notes,
                      });
                    }}
                  >
                    <input
                      className={control}
                      required
                      maxLength={100}
                      aria-label="Lesson title"
                      placeholder="Lesson title"
                      value={editing.title}
                      onChange={(e) => setDraft({ ...editing, title: e.target.value })}
                    />
                    <textarea
                      className={control}
                      required
                      rows={6}
                      maxLength={4000}
                      aria-label="Lesson outline"
                      placeholder="Objectives, 3D demonstration, questions and teaching notes…"
                      value={editing.notes}
                      onChange={(e) => setDraft({ ...editing, notes: e.target.value })}
                    />
                    {editing.team.revision !== team.revision && (
                      <Notice>
                        Drafts changed. Copy your edits and reopen the latest outline before saving.
                      </Notice>
                    )}
                    <div className="flex gap-2">
                      <button
                        className={primaryAction}
                        disabled={busy || editing.team.revision !== team.revision}
                      >
                        Save for team
                      </button>
                      <button type="button" className={action} onClick={() => setDraft(undefined)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
                {team.drafts.map((item, index) => (
                  <article className="space-y-2 border-t border-hairline py-4" key={index}>
                    <h3 className="font-semibold">{item.title}</h3>
                    <p className="whitespace-pre-wrap break-words">{item.notes}</p>
                    <p className="text-sm text-ink-dim">Last edited by {item.author}</p>
                    <div className="flex flex-wrap gap-2">
                      <button className={action} onClick={() => setDraft({ team, index, ...item })}>
                        Edit outline
                      </button>
                      <button
                        className={action}
                        onClick={() => {
                          sessionStorage.setItem('void-start-prompt', `${item.title}\n${item.notes}`);
                          location.assign('/workspace/lessons?create=1');
                        }}
                      >
                        Use in my lesson →
                      </button>
                    </div>
                  </article>
                ))}
              </Panel>
            );
          })}
        </div>
      )}
    </LearningLayout>
  );
}
