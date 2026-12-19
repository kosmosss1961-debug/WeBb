import test from 'node:test';
import assert from 'node:assert/strict';
import { copyTextToClipboard } from './clipboard';

function withGlobals(values: Record<string, unknown>, run: () => Promise<void>): Promise<void> {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries(values)) {
    originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  return run().finally(() => {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
}

test('uses the modern clipboard API when it is available', async () => {
  let written = '';
  await withGlobals(
    { navigator: { clipboard: { writeText: async (text: string) => { written = text; } } } },
    async () => {
      assert.equal(await copyTextToClipboard('command'), true);
      assert.equal(written, 'command');
    },
  );
});

test('falls back to a temporary textarea when clipboard permission is denied', async () => {
  let removed = false;
  let selected = false;
  const textarea = {
    value: '',
    tabIndex: 0,
    style: {} as Record<string, string>,
    parentNode: null as { removeChild: (child: unknown) => void } | null,
    setAttribute() {},
    select() { selected = true; },
  };
  const body = {
    appendChild(child: typeof textarea) {
      child.parentNode = { removeChild: () => { removed = true; } };
      return child;
    },
  };
  const fakeDocument = {
    body,
    createElement: () => textarea,
    execCommand: (command: string) => command === 'copy',
  };

  await withGlobals(
    {
      navigator: { clipboard: { writeText: async () => { throw new Error('permission denied'); } } },
      document: fakeDocument,
    },
    async () => {
      assert.equal(await copyTextToClipboard('profile-secret'), true);
      assert.equal(textarea.value, 'profile-secret');
      assert.equal(selected, true);
      assert.equal(removed, true);
    },
  );
});
