import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BUILD_CONFIG,
  generateAndroidProject,
  validatePackageName,
  validateIpv4,
} from './androidProjectGenerator';
import { parseVpnInput, buildShadowsocksUri } from './vpnParser';

test('validates Java package names and IPv4 addresses', () => {
  assert.equal(validatePackageName('com.example.kitkatvpn'), null);
  assert.ok(validatePackageName('InvalidPackage') !== null);
  assert.ok(validatePackageName('com..bad') !== null);
  assert.equal(validateIpv4('1.1.1.1'), true);
  assert.equal(validateIpv4('999.1.1.1'), false);
  assert.equal(validateIpv4('not-an-ip'), false);
});

test('generates real API 19 VpnService project reflecting custom config and profiles', () => {
  const ss = parseVpnInput(
    buildShadowsocksUri('aes-256-gcm', 'pw', '198.51.100.10', 8388, 'Test SS'),
  ).profile!;

  const cfg = {
    ...DEFAULT_BUILD_CONFIG,
    appName: 'MyKitKatVPN',
    packageName: 'org.custom.kvpn',
    targetAbi: 'x86' as const,
    enableBootAutoStart: true,
    defaultDnsPrimary: '9.9.9.9',
    defaultMtu: 1360,
  };

  const files = generateAndroidProject(cfg, [ss]);
  const byPath = new Map(files.map((f) => [f.path, f.content]));

  assert.ok(byPath.has('app/src/main/AndroidManifest.xml'));
  assert.ok(byPath.has('app/src/main/java/org/custom/kvpn/UniversalVpnService.java'));
  assert.ok(byPath.has('app/src/main/java/org/custom/kvpn/net/SslCompatHelper.java'));
  assert.ok(byPath.has('app/src/main/java/org/custom/kvpn/net/TunBridge.java'));
  assert.ok(byPath.has('app/src/main/java/org/custom/kvpn/receiver/BootReceiver.java'));
  assert.ok(byPath.has('app/src/main/res/values/colors.xml'));
  assert.ok(byPath.has('app/src/main/res/drawable/bg_happ_power_idle.xml'));
  assert.ok(byPath.has('app/src/main/res/drawable/bg_happ_power_active.xml'));
  assert.ok(byPath.has('app/src/main/res/drawable/bg_happ_card.xml'));
  assert.ok(byPath.has('scripts/build-native.sh'));
  assert.ok(byPath.has('app/src/main/assets/profiles/index.json'));

  const manifest = byPath.get('app/src/main/AndroidManifest.xml')!;
  assert.ok(manifest.includes('package="org.custom.kvpn"'));
  assert.ok(manifest.includes('android.permission.BIND_VPN_SERVICE'));
  assert.ok(manifest.includes('RECEIVE_BOOT_COMPLETED'));
  assert.ok(manifest.includes('extractNativeLibs="true"'));

  const gradle = byPath.get('app/build.gradle')!;
  assert.ok(gradle.includes('minSdkVersion 19'));
  assert.ok(gradle.includes("abiFilters 'x86'"));
  assert.ok(gradle.includes('9.9.9.9'));
  assert.ok(gradle.includes('DEFAULT_MTU", "1360"'));
  assert.ok(gradle.includes('JavaVersion.VERSION_1_7'));

  const vpnService = byPath.get('app/src/main/java/org/custom/kvpn/UniversalVpnService.java')!;
  assert.ok(vpnService.includes('extends VpnService'));
  assert.ok(vpnService.includes('builder.establish()'));
  assert.ok(vpnService.includes('addRoute("0.0.0.0", 1)'));

  const profilesJson = JSON.parse(byPath.get('app/src/main/assets/profiles/index.json')!);
  assert.equal(profilesJson.length, 1);
  assert.equal(profilesJson[0].server, '198.51.100.10');
});

test('omits BootReceiver when boot autostart is disabled', () => {
  const files = generateAndroidProject(
    { ...DEFAULT_BUILD_CONFIG, enableBootAutoStart: false },
    [],
  );
  assert.equal(
    files.some((f) => f.path.endsWith('BootReceiver.java')),
    false,
  );
});
