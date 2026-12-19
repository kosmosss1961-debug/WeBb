import test from 'node:test';
import assert from 'node:assert/strict';
import type { GeneratedFile } from '../core/types';
import { downloadProjectZip } from './download';

function withBrowserDownloadMocks(run: () => Promise<void>): Promise<void> {
  const globalDescriptors = new Map<string, PropertyDescriptor | undefined>();
  for (const key of ['document', 'window']) {
    globalDescriptors.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  }
  const createObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
  const revokeObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

  let capturedBlob: Blob | null = null;
  let clicked = false;
  let appended = false;
  let removed = false;
  let revoked = false;
  const scheduled: Array<() => void> = [];
  const anchor = {
    href: '',
    download: '',
    style: { display: '' },
    click() { clicked = true; },
  };
  const body = {
    appendChild() { appended = true; return anchor; },
    removeChild() { removed = true; },
  };
  const fakeDocument = {
    body,
    createElement: () => anchor,
  };
  const fakeWindow = {
    setTimeout(callback: () => void) {
      scheduled.push(callback);
      return 1;
    },
  };

  Object.defineProperty(globalThis, 'document', { configurable: true, value: fakeDocument });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: fakeWindow });
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: (blob: Blob) => {
      capturedBlob = blob;
      return 'blob:test-archive';
    },
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: () => { revoked = true; },
  });

  return run().then(async () => {
    assert.ok(capturedBlob instanceof Blob);
    assert.equal(anchor.href, 'blob:test-archive');
    assert.equal(anchor.download, 'project.zip');
    assert.equal(clicked, true);
    assert.equal(appended, true);
    assert.equal(removed, true);
    scheduled.forEach((callback) => callback());
    assert.equal(revoked, true);

    const { default: JSZip } = await import('jszip');
    const archive = await JSZip.loadAsync(capturedBlob!);
    assert.equal(await archive.file('README.md')!.async('string'), '# Test project');
    assert.equal(await archive.file('app/config.json')!.async('string'), '{"ready":true}');
  }).finally(() => {
    for (const [key, descriptor] of globalDescriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (createObjectUrlDescriptor) Object.defineProperty(URL, 'createObjectURL', createObjectUrlDescriptor);
    else Reflect.deleteProperty(URL, 'createObjectURL');
    if (revokeObjectUrlDescriptor) Object.defineProperty(URL, 'revokeObjectURL', revokeObjectUrlDescriptor);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
  });
}

test('builds and downloads a valid ZIP archive of generated project files', async () => {
  const files: GeneratedFile[] = [
    {
      path: 'README.md',
      category: 'docs',
      language: 'markdown',
      description: 'Test documentation',
      content: '# Test project',
    },
    {
      path: 'app/config.json',
      category: 'config',
      language: 'json',
      description: 'Test config',
      content: '{"ready":true}',
    },
  ];
  await withBrowserDownloadMocks(() => downloadProjectZip('project.zip', files));
});
