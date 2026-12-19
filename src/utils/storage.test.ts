import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_BUILD_CONFIG, validateBuildConfig } from '../core/androidProjectGenerator';
import { loadBuildConfig, loadSavedProfiles, saveBuildConfig, saveProfiles } from './storage';

const PROFILES_KEY = 'kitkatvpn_profiles_v1';
const BUILD_CONFIG_KEY = 'kitkatvpn_build_config_v1';

function withLocalStorage(
  entries: Record<string, string>,
  run: () => void,
  shouldThrowOnWrite = false,
): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const localStorage = {
    getItem(key: string) {
      return Object.hasOwn(entries, key) ? entries[key] : null;
    },
    setItem(key: string, value: string) {
      if (shouldThrowOnWrite) throw new Error('Quota exceeded');
      entries[key] = value;
    },
  };

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage },
  });
  try {
    run();
  } finally {
    if (original) Object.defineProperty(globalThis, 'window', original);
    else Reflect.deleteProperty(globalThis, 'window');
  }
}

test('recovers from malformed browser storage without crashing', () => {
  withLocalStorage(
    { [PROFILES_KEY]: '{not json', [BUILD_CONFIG_KEY]: 'null' },
    () => {
      assert.deepEqual(loadSavedProfiles(), []);
      assert.deepEqual(loadBuildConfig(), {
        ...DEFAULT_BUILD_CONFIG,
        includeProtocols: { ...DEFAULT_BUILD_CONFIG.includeProtocols },
      });
    },
  );
});

test('sanitizes legacy build settings and keeps unsupported engines disabled', () => {
  withLocalStorage(
    {
      [BUILD_CONFIG_KEY]: JSON.stringify({
        appName: '',
        versionCode: -1,
        minSdkVersion: 25,
        targetSdkVersion: 35,
        compileSdkVersion: 35,
        targetAbi: 'arm64-v8a',
        defaultDnsPrimary: '1.1.1.1',
        defaultMtu: 9000,
        includeProtocols: {
          openvpn: true,
          tun2socks: false,
          wireguard: true,
          xray: true,
        },
      }),
    },
    () => {
      const config = loadBuildConfig();
      assert.equal(config.minSdkVersion, 19);
      assert.equal(config.targetSdkVersion, 19);
      assert.equal(config.compileSdkVersion, 29);
      assert.equal(config.targetAbi, DEFAULT_BUILD_CONFIG.targetAbi);
      assert.equal(config.defaultMtu, DEFAULT_BUILD_CONFIG.defaultMtu);
      assert.equal(config.versionCode, DEFAULT_BUILD_CONFIG.versionCode);
      assert.equal(config.includeProtocols.openvpn, false);
      assert.equal(config.includeProtocols.xray, false);
      assert.equal(config.includeProtocols.tun2socks, false);
      assert.equal(config.includeProtocols.wireguard, true);
      assert.ok(validateBuildConfig(config).some((error) => error.toLowerCase().includes('название приложения')));
    },
  );
});

test('filters malformed profiles, repairs required fields, and deduplicates IDs', () => {
  const profile = {
    id: 'same-id',
    name: 'SOCKS profile',
    protocol: 'socks5',
    server: 'vpn.example.org',
    port: 'bad-port',
    transport: 'wrong-transport',
    rawConfig: 'socks5://vpn.example.org:1080',
    sourceKind: 'imported',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  withLocalStorage(
    {
      [PROFILES_KEY]: JSON.stringify([
        profile,
        profile,
        { ...profile, protocol: 'unsupported' },
        null,
      ]),
    },
    () => {
      const profiles = loadSavedProfiles();
      assert.equal(profiles.length, 2);
      assert.equal(profiles[0].port, 0);
      assert.equal(profiles[0].transport, 'tcp');
      assert.notEqual(profiles[0].id, profiles[1].id);
      assert.equal(profiles[1].id, 'same-id-1');
    },
  );
});

test('storage quota failures do not crash the active session', () => {
  withLocalStorage(
    {},
    () => {
      assert.equal(saveProfiles([]), false);
      assert.equal(saveBuildConfig(DEFAULT_BUILD_CONFIG), false);
    },
    true,
  );
});
