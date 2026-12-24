'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { UserRound, FolderLock, LogOut, Box } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/session';
import { LearningLayout } from './learning-ui';
import { useLearningProfile } from '../lib/learning-profile';
import { ErrorNote } from '../components/ui/feedback';

export function LearningSettings() {
  const { session, signOut } = useSession();
  const profile = useLearningProfile();
  const [error, setError] = useState<string | null>(null);
  return (
    <LearningLayout title="Settings" description="Your account and workspace access.">
      <div className="learning-settings-content">
        <div className="learning-settings-profile">
          <span>
            <UserRound size={30} />
          </span>
          <div>
            <h2>{session?.user.fullName}</h2>
            <p>{session?.user.email}</p>
            <p>
              {profile
                ? profile.persona === 'teacher'
                  ? `Teacher · ${profile.workspace.name}`
                  : `Learner · ${profile.workspace.name}`
                : 'Loading your role…'}
            </p>
          </div>
          <button onClick={() => void signOut().catch((e) => setError(e.message))}>
            <LogOut size={16} />
            Sign out
          </button>
        </div>
        <div className="learning-settings-links">
          <Link href="/workspace/library">
            <FolderLock size={25} />
            <div>
              <h2>Your private library</h2>
              <p>Models and sources you choose to use for learning.</p>
            </div>
          </Link>
          <SketchfabConnector onError={setError} />
        </div>
        {error && <ErrorNote message={error} />}
      </div>
    </LearningLayout>
  );
}

/** Connect a Sketchfab account so models picked from Sketchfab can be downloaded and saved to MSS. */
function SketchfabConnector({ onError }: { onError: (message: string | null) => void }) {
  const returned = useSearchParams().get('sketchfab');
  const [busy, setBusy] = useState(false);
  const status = useQuery({
    queryKey: ['sketchfab-status'],
    queryFn: () =>
      apiFetch<{ configured: boolean; connected: boolean }>('/tools/sketchfab/status'),
  });
  async function connect() {
    setBusy(true);
    onError(null);
    try {
      const { url } = await apiFetch<{ url: string }>('/tools/sketchfab/connect', {
        method: 'POST',
        body: { returnTo: '/workspace/settings' },
      });
      window.location.assign(url);
    } catch (e) {
      onError((e as Error).message);
      setBusy(false);
    }
  }
  async function disconnect() {
    setBusy(true);
    onError(null);
    try {
      await apiFetch('/tools/sketchfab/disconnect', { method: 'POST' });
      await status.refetch();
    } catch (e) {
      onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const data = status.data;
  const text = status.isError
    ? 'Couldn’t check your Sketchfab connection.'
    : !data
      ? 'Checking your connection…'
      : !data.configured
        ? 'Sketchfab isn’t set up on this site yet.'
        : data.connected
          ? 'Connected. Models you pick from Sketchfab are saved to MSS when you create a lesson.'
          : returned === 'cancelled'
            ? 'Connection cancelled. Connect to save Sketchfab models to MSS.'
            : returned === 'failed'
              ? 'Sketchfab didn’t complete the connection. Try again.'
              : 'Connect your account to save Sketchfab models to MSS when you create a lesson.';
  return (
    <div>
      <Box size={25} />
      <div className="learning-settings-connector">
        <h2>Sketchfab</h2>
        <p role="status">{text}</p>
        {data?.configured && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void (data.connected ? disconnect() : connect())}
          >
            {busy ? 'Please wait…' : data.connected ? 'Disconnect' : 'Connect Sketchfab'}
          </button>
        )}
      </div>
    </div>
  );
}
