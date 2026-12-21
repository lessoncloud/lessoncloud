'use client';
import Link from 'next/link';
import { UserRound, FolderLock, LogOut } from 'lucide-react';
import { useState } from 'react';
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
              {profile.data
                ? profile.data.persona === 'teacher'
                  ? `Teacher · ${session?.tenant.name ?? 'Personal teaching space'}`
                  : `Learner · ${session?.tenant.name ?? 'Personal learning space'}`
                : 'Loading your role…'}
            </p>
          </div>
          <button onClick={() => void signOut().catch((e) => setError(e.message))}>
            <LogOut size={16} />
            Sign out
          </button>
        </div>
        <div className="learning-settings-links">
          <Link href="/console/learn/library">
            <FolderLock size={25} />
            <div>
              <h2>Your private library</h2>
              <p>Models and sources you choose to use for learning.</p>
            </div>
          </Link>
        </div>
        {error && <ErrorNote message={error} />}
      </div>
    </LearningLayout>
  );
}
