'use client';
/** What the server page may use of the harness: a context can't be read or provided from there. */
import type { ReactNode } from 'react';
import { HarnessExamples as Examples, PromptVersions as Versions } from './harness-map';

export const HarnessExamples = () => <Examples />;
export const PromptVersions = ({ value, children }: { value: Record<string, string>; children: ReactNode }) => (
  <Versions.Provider value={value}>{children}</Versions.Provider>
);
