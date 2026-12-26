'use client';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser';
import type { Result } from '@/server/run';

export const passkeysSupported = () => browserSupportsWebAuthn();

function explain(error: unknown): { ok: false; error: string } {
  const name = error instanceof Error ? error.name : '';
  if (name === 'InvalidStateError') return { ok: false, error: 'This device already has a passkey for your account.' };
  if (name === 'NotAllowedError' || name === 'AbortError')
    return { ok: false, error: 'No passkey was used. It was cancelled, took too long, or this device doesn’t have one.' };
  return { ok: false, error: 'This browser couldn’t use a passkey. Try another browser or device.' };
}

/** Gets a challenge, has the browser do `ask` with it, and sends the answer back. */
async function exchange<O, T>(
  begin: () => Promise<Result<O>>,
  ask: (options: O) => Promise<unknown>,
  finish: (answer: unknown) => Promise<Result<T>>,
): Promise<Result<T>> {
  const started = await begin();
  if (!started.ok) return started;
  let answer: unknown;
  try {
    answer = await ask(started.data!);
  } catch (error) {
    return explain(error);
  }
  return finish(answer);
}

export const withPasskey = <T,>(
  begin: () => Promise<Result<PublicKeyCredentialRequestOptionsJSON>>,
  finish: (answer: unknown) => Promise<Result<T>>,
) => exchange(begin, (optionsJSON) => startAuthentication({ optionsJSON }), finish);

export const withNewPasskey = <T,>(
  begin: () => Promise<Result<PublicKeyCredentialCreationOptionsJSON>>,
  finish: (answer: unknown) => Promise<Result<T>>,
) => exchange(begin, (optionsJSON) => startRegistration({ optionsJSON }), finish);
