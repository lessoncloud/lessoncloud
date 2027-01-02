'use client';
import { ActivityPreference } from './activity-tracker';
import { ModelCacheSettings } from './model-cache-settings';
import { StorageUsage } from './storage-usage';
import { CreditBalance } from './credit-balance';
import { RegionalSettingsPanel } from './regional-settings';
import { VoiceSettingsPanel } from './voice-settings';
import { NotificationSettings } from './notification-settings';
import { PasswordSettings } from './password-settings';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Accessibility, Bell, Box, CircleHelp, CreditCard, Database,
  FolderLock, Globe, LogOut, Palette, ShieldCheck, UserRound, Volume2,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/api';
import { useSession } from '../lib/session';
import { LearningLayout } from './learning-ui';
import { useLearningProfile } from '../lib/learning-profile';
import { ActionProblem } from './ui/problem';

const sections = [
  { id: 'profile', title: 'Basic info', icon: UserRound },
  { id: 'security', title: 'Privacy & security', icon: ShieldCheck },
  { id: 'billing', title: 'Subscriptions & billing', icon: CreditCard },
  { id: 'data', title: 'Your Data', icon: Database },
  { id: 'notifications', title: 'Notifications', icon: Bell },
  { id: 'appearance', title: 'Appearance', icon: Palette, disabled: true },
  { id: 'language', title: 'Language & region', icon: Globe },
  { id: 'voice', title: 'Voice', icon: Volume2 },
  { id: 'accessibility', title: 'Accessibility', icon: Accessibility, disabled: true },
  { id: 'apps', title: 'Connected apps', icon: Box },
  { id: 'library', title: 'Your private library', icon: FolderLock, href: '/workspace/library' },
  { id: 'help', title: 'Help & support', icon: CircleHelp, href: '/workspace/help' },
];

export function LearningSettings() {
  const { session, signOut } = useSession();
  const profile = useLearningProfile();
  const params = useSearchParams();
  const selected = params.has('sketchfab') ? 'apps' : params.get('section');
  const active = sections.find((item) => !item.href && !item.disabled && item.id === selected) ?? sections[0]!;
  const [error, setError] = useState<string | null>(null);

  return (
    <LearningLayout title="Settings" description="Account preferences" hideHeading>
      <div className="learning-settings-content">
        <nav aria-label="Settings">
          {sections.map(({ id, title, icon: Icon, href, disabled }) => disabled ? (
            <button type="button" key={id} disabled>
              <Icon size={18} aria-hidden />
              <span>{title}</span>
            </button>
          ) : (
            <Link
              key={id}
              href={href ?? `/workspace/settings?section=${id}`}
              scroll={href ? undefined : false}
              aria-current={active.id === id ? 'page' : undefined}
              onClick={() => setError(null)}
            >
              <Icon size={18} aria-hidden />
              <span>{title}</span>
            </Link>
          ))}
        </nav>
        <section aria-labelledby="settings-title">
          <h1 id="settings-title">{active.title}</h1>
          {active.id === 'profile' && (
            <div className="learning-settings-profile">
              <span>
                <UserRound size={30} />
              </span>
              <div>
                <h3>{session?.user.fullName}</h3>
                <p>{session?.user.email}</p>
                <p>
                  {profile
                    ? [profile.persona === 'teacher' ? 'Teacher' : 'Learner',
                       profile.workspace.kind === 'organization' && profile.workspace.name]
                        .filter(Boolean).join(' · ')
                    : 'Loading your role…'}
                </p>
              </div>
            </div>
          )}
          {active.id === 'data' && (
            <div className="settings-data">
              <StorageUsage />
              <ModelCacheSettings />
            </div>
          )}
          {(active.id === 'profile' || active.id === 'billing') && <CreditBalance billing={active.id === 'billing'} />}
          {active.id === 'security' && <ActivityPreference />}
          {active.id === 'security' && <PasswordSettings email={session?.user.email} />}
          {active.id === 'security' && (
            <div className="learning-settings-connector">
              <p>Sign out of LessonCloud on this device.</p>
              <button type="button" onClick={() => void signOut().catch((e) => setError(e.message))}>
                <LogOut size={16} aria-hidden />
                Sign out
              </button>
            </div>
          )}
          {active.id === 'apps' && <SketchfabConnector onError={setError} />}
          {active.id === 'language' && <RegionalSettingsPanel key={session?.user.id} />}
          {active.id === 'notifications' && <NotificationSettings />}
          {active.id === 'voice' && <VoiceSettingsPanel />}
          {error && <ActionProblem message={error} />}
        </section>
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
    <div className="learning-settings-connector">
      <h3>Sketchfab</h3>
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
  );
}
