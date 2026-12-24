'use client';

import type { AnnotationStudioDocument } from '@lessoncloud/types';
import { ChevronRight, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';

type Scene = AnnotationStudioDocument['scene'];

export function ExperienceDetails({
  scene,
  onSave,
  onClose,
}: {
  scene: Scene;
  onSave: (scene: Scene) => void;
  onClose: () => void;
}) {
  const credit = scene.model_attribution;
  const [error, setError] = useState('');

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const read = (key: string) => String(data.get(key) ?? '').trim();
    const title = read('title');
    if (!title) {
      form.querySelector('input')?.focus();
      setError('Enter an experience title.');
      return;
    }

    const changed = Array.from(form.querySelectorAll('details input')).some(
      input => input instanceof HTMLInputElement && input.value !== input.defaultValue,
    );
    if (!changed) {
      onSave({ ...scene, title });
      return;
    }
    const authorName = read('authorName');
    const licenseLabel = read('licenseLabel');
    const sourceUrl = read('sourceUrl');
    const authorUrl = read('authorUrl') || sourceUrl;
    const licenseUrl = read('licenseUrl') || null;
    const modelName = read('modelName') || title;
    if (!authorName || !licenseLabel || !sourceUrl) {
      form.querySelector('details')!.open = true;
      setError('Include the creator, licence and model link to save credit.');
      return;
    }
    onSave({
      ...scene,
      title,
      model_attribution: { modelName, authorName, licenseLabel, sourceUrl, authorUrl, licenseUrl },
    });
  }

  return (
    <div
      className="studio-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="experience-details-heading"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="studio-modal-card" data-guide-target="details" onSubmit={save}>
        <header className="studio-modal-head">
          <h2 id="experience-details-heading">3D experience details</h2>
          <button type="button" className="studio-ghost-icon" aria-label="Close" onClick={onClose}>
            <X size={16} />
          </button>
        </header>
        <div className="studio-modal-body">
          <label className="studio-field">
            <span>Experience title</span>
            <input autoFocus required name="title" maxLength={500} defaultValue={scene.title} />
          </label>
          <details className="group border-t border-hairline pt-3">
            <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold">
              <ChevronRight size={16} className="shrink-0 group-open:rotate-90" />
              {credit ? 'Model credits' : 'Add model credits'}
              {credit && (
                <span className="ml-auto truncate text-xs font-normal text-ink-dim">
                  {credit.authorName} · {credit.licenseLabel}
                </span>
              )}
            </summary>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="studio-field">
                <span>Creator</span>
                <input name="authorName" maxLength={500} defaultValue={credit?.authorName} />
              </label>
              <label className="studio-field">
                <span>Licence</span>
                <input
                  name="licenseLabel"
                  maxLength={500}
                  defaultValue={credit?.licenseLabel}
                  placeholder="e.g. CC BY 4.0"
                />
              </label>
              <label className="studio-field sm:col-span-2">
                <span>Model link</span>
                <input
                  type="url"
                  pattern="https?://.+"
                  name="sourceUrl"
                  maxLength={2000}
                  defaultValue={credit?.sourceUrl}
                  placeholder="https://…"
                />
              </label>
              <label className="studio-field sm:col-span-2">
                <span>Original model name</span>
                <input
                  name="modelName"
                  maxLength={500}
                  defaultValue={credit?.modelName}
                  placeholder="Defaults to the experience title"
                />
              </label>
              <label className="studio-field">
                <span>Creator link (optional)</span>
                <input
                  type="url"
                  pattern="https?://.+"
                  name="authorUrl"
                  maxLength={2000}
                  defaultValue={credit?.authorUrl}
                />
              </label>
              <label className="studio-field">
                <span>Licence link (optional)</span>
                <input
                  type="url"
                  pattern="https?://.+"
                  name="licenseUrl"
                  maxLength={2000}
                  defaultValue={credit?.licenseUrl ?? ''}
                />
              </label>
            </div>
          </details>
          {error && (
            <p className="studio-error-note" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="studio-modal-foot">
          <button type="button" className="studio-btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="studio-btn-primary">
            Save details
          </button>
        </footer>
      </form>
    </div>
  );
}
