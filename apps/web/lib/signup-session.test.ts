import assert from 'node:assert/strict';
import test from 'node:test';
import { openNewWorkspace } from './session';

test('signup clears previous user data and replaces the signup document even with storage blocked', () => {
  const destinations: string[] = [];
  const removed: string[] = [];
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { location: { replace: (url: string) => destinations.push(url) } },
    });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { removeItem: (key: string) => removed.push(key), setItem() {} },
    });
    openNewWorkspace('/workspace/join?invite=example');
    assert.deepEqual(removed, ['lc-session-cache', 'lc-pioneer-cache', 'lc-notify-later']);
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() { throw new Error('Storage blocked'); },
    });
    openNewWorkspace('/academy-return');
    openNewWorkspace('//example.com');
    assert.deepEqual(destinations, ['/workspace/join?invite=example', '/academy-return', '/workspace']);
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
