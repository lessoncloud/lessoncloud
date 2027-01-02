'use client';
import { useEffect, useState } from 'react';
import { formatBytes } from '../lib/format';
import {
  clearKeptModels, DEFAULT_LIMIT_MB, keptModels, LIMITS_MB, onKeptModelsChange, readLimit, saveLimit, type KeptModels,
} from '../lib/model-browser-cache';
import { useSession } from '../lib/session';
import { CacheReminderSwitch } from './browser-notifications';
import { useToast } from './toast';

const size = (mb: number) => (mb < 1024 ? `${mb} MB` : `${mb / 1024} GB`);

/** Settings > Your Data: the 3D models this browser keeps. */
export function ModelCacheSettings() {
  const userId = useSession().session?.user.id;
  const toast = useToast();
  // Undefined until the browser answered; null where it can't keep files.
  const [kept, setKept] = useState<KeptModels | null>();
  const [limit, setLimit] = useState<number | null>(DEFAULT_LIMIT_MB);
  const [clearing, setClearing] = useState(false);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const load = () => {
      setLimit(readLimit(userId));
      void keptModels(userId).then((value) => live && setKept(value));
    };
    load();
    const stop = onKeptModelsChange(load);
    return () => {
      live = false;
      stop();
    };
  }, [userId]);
  if (!userId) return null;

  async function clear() {
    setClearing(true);
    try {
      await clearKeptModels(userId!);
      toast.success('Browser cache cleared');
    } catch {
      toast.failure('The cache wasn’t cleared', 'Try again in a moment.');
    } finally {
      setClearing(false);
    }
  }
  return (
    <div className="settings-storage">
      <header>
        <h2>Browser cache for models</h2>
        <button type="button" aria-label="Clear the browser cache for models" disabled={clearing || !kept?.count} onClick={() => void clear()}>
          {clearing ? 'Clearing…' : 'Clear'}
        </button>
      </header>
      {kept === null ? (
        <p>This browser can’t keep models, so each one is downloaded when you open it.</p>
      ) : (
        <>
          <strong>{kept ? formatBytes(kept.bytes) : '…'}</strong>
          <p>
            {kept?.count ? `${kept.count === 1 ? '1 model' : `${kept.count} models`} on this device. ` : ''}
            Models you open are kept here so they open faster next time. Clearing them never deletes your work, and
            signing out clears them too.
          </p>
          {limit !== null && (
            <div className="storage-bar" aria-hidden>
              <span style={{ background: '#4f46e5', width: `${Math.min(100, ((kept?.bytes ?? 0) / (limit * 1024 * 1024)) * 100)}%` }} />
            </div>
          )}
          <label className="settings-cache-row">
            <span>Remind me to clear it above</span>
            <select
              value={limit ?? 'never'}
              onChange={(e) => saveLimit(userId, e.target.value === 'never' ? null : Number(e.target.value))}
            >
              {LIMITS_MB.map((mb) => <option key={mb} value={mb}>{size(mb)}</option>)}
              <option value="never">Never</option>
            </select>
          </label>
          {limit !== null && <CacheReminderSwitch />}
        </>
      )}
    </div>
  );
}
