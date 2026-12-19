import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BUILD_CONFIG,
  generateAndroidProject,
  validatePackageName,
  validateIpv4,
  validateBuildConfig,
} from './androidProjectGenerator';
import { parseVpnInput, buildShadowsocksUri } from './vpnParser';

test('validates Java package names and IPv4 addresses', () => {
  assert.equal(validatePackageName('com.example.kitkatvpn'), null);
  assert.ok(validatePackageName('InvalidPackage') !== null);
  assert.ok(validatePackageName('com..bad') !== null);
  assert.ok(validatePackageName('com.example.class') !== null);
  assert.equal(validateIpv4('1.1.1.1'), true);
  assert.equal(validateIpv4('999.1.1.1'), false);
  assert.equal(validateIpv4('001.1.1.1'), false);
  assert.equal(validateIpv4('not-an-ip'), false);
  assert.deepEqual(validateBuildConfig(DEFAULT_BUILD_CONFIG), []);
  assert.ok(validateBuildConfig({
    ...DEFAULT_BUILD_CONFIG,
    packageName: 'com.example.class',
    defaultDnsPrimary: '300.1.1.1',
    defaultMtu: 12,
  }).length >= 3);
  assert.ok(validateBuildConfig({ ...DEFAULT_BUILD_CONFIG, appName: 'Name\nNext' }).length > 0);
  assert.ok(validateBuildConfig({ ...DEFAULT_BUILD_CONFIG, versionName: 'v'.repeat(65) }).length > 0);
  assert.ok(validateBuildConfig({ ...DEFAULT_BUILD_CONFIG, versionCode: 2_100_000_001 }).length > 0);
});

test('generates an API 19 VpnService project reflecting custom config and profiles', () => {
  const ss = parseVpnInput(
    buildShadowsocksUri('aes-256-gcm', 'pw', '198.51.100.10', 8388, 'Test SS'),
  ).profile!;

  const cfg = {
    ...DEFAULT_BUILD_CONFIG,
    appName: 'MyKitKatVPN',
    packageName: 'org.custom.kvpn',
    targetAbi: 'x86' as const,
    enableBootAutoStart: true,
    includeProtocols: { ...DEFAULT_BUILD_CONFIG.includeProtocols, xray: true },
    defaultDnsPrimary: '9.9.9.9',
    defaultMtu: 1360,
  };

  const files = generateAndroidProject(cfg, [ss]);
  const byPath = new Map(files.map((f) => [f.path, f.content]));

  assert.ok(byPath.has('app/src/main/AndroidManifest.xml'));
  assert.ok(byPath.has('app/src/main/java/org/custom/kvpn/UniversalVpnService.java'));
  assert.ok(byPath.has('app/src/main/java/org/custom/kvpn/net/SslCompatHelper.java'));
  assert.ok(byPath.has('app/src/main/java/hev/htproxy/TProxyService.java'));
  assert.ok(byPath.has('app/src/main/java/org/custom/kvpn/net/WireGuardNative.java'));
  assert.ok(byPath.has('app/src/main/java/org/custom/kvpn/receiver/BootReceiver.java'));
  assert.ok(byPath.has('app/src/main/res/values/colors.xml'));
  assert.ok(byPath.has('app/src/main/res/drawable/bg_happ_power_idle.xml'));
  assert.ok(byPath.has('app/src/main/res/drawable/bg_happ_power_active.xml'));
  assert.ok(byPath.has('app/src/main/res/drawable/bg_happ_card.xml'));
  assert.ok(byPath.has('scripts/build-native.sh'));
  assert.ok(byPath.has('scripts/build-apk.sh'));
  assert.ok(byPath.has('app/src/main/assets/profiles/index.json'));

  const apkBuild = byPath.get('scripts/build-apk.sh')!;
  assert.ok(apkBuild.includes('ANDROID_HOME:-${ANDROID_SDK_ROOT:-}'));
  assert.ok(apkBuild.includes('--no-daemon assembleDebug'));

  const appGradle = byPath.get('app/build.gradle')!;
  assert.ok(appGradle.includes('buildConfigField "boolean", "INCLUDE_XRAY", "false"'));

  const nativeBuild = byPath.get('scripts/build-native.sh')!;
  assert.ok(nativeBuild.includes('HEV_REV=f07a24852ef48b90173d2621633e798db0365e75'));
  assert.ok(nativeBuild.includes('retry_git() {'));
  assert.ok(nativeBuild.includes('http.lowSpeedTime=30'));
  assert.ok(nativeBuild.includes('copy_required_license'));
  assert.ok(nativeBuild.includes('find "$HEV_DIR" -type f -name Android.mk -print0'));
  assert.ok(nativeBuild.includes("sed -i.bak 's/-fno-stack-clash-protection//g'"));
  assert.ok(nativeBuild.includes('TASK_SYSTEM_CONFIG="$HEV_DIR/third-part/hev-task-system/configs.mk"'));
  assert.ok(nativeBuild.includes("sed -i.bak 's/^ENABLE_IO_SPLICE_SYSCALL := 1$/ENABLE_IO_SPLICE_SYSCALL := 0/'"));
  assert.ok(nativeBuild.includes("s/^#ifndef SOCK_NONBLOCK$/#if !defined(SOCK_NONBLOCK) || defined(__ANDROID__)/"));
  assert.ok(nativeBuild.includes("s/^#ifdef MSG_WAITFORONE$/#if defined(MSG_WAITFORONE) \\&\\& !defined(__ANDROID__)/"));
  assert.ok(nativeBuild.includes('copy_go_module_licenses'));
  assert.ok(nativeBuild.includes('libhev-socks5-tunnel.so'));
  assert.ok(nativeBuild.includes('WireGuard Android JNI backend'));
  assert.ok(nativeBuild.includes('TARGET_ABI="x86"'));
  assert.ok(nativeBuild.includes('Xray-core is not bundled: no validated Android API 19 32-bit build target'));
  assert.equal(nativeBuild.includes('github.com/XTLS/Xray-core.git'), false);
  assert.equal(nativeBuild.includes('badvpn'), false);
  const generatedReadme = byPath.get('README.md')!;
  assert.ok(generatedReadme.includes('Эти профили не подключаются в API 19 сборке.'));

  const wireGuardNative = byPath.get('app/src/main/java/org/custom/kvpn/net/WireGuardNative.java')!;
  assert.ok(wireGuardNative.includes('System.loadLibrary("wg-go")'));
  assert.ok(wireGuardNative.includes('wgTurnOn(String interfaceName, int tunFd, String settings)'));

  const manifest = byPath.get('app/src/main/AndroidManifest.xml')!;
  assert.ok(manifest.includes('package="org.custom.kvpn"'));
  assert.ok(
    manifest.includes(
      '<service\n            android:name=".UniversalVpnService"\n            android:exported="true"\n            android:permission="android.permission.BIND_VPN_SERVICE">',
    ),
  );
  assert.ok(manifest.includes('android.permission.BIND_VPN_SERVICE'));
  assert.ok(manifest.includes('RECEIVE_BOOT_COMPLETED'));
  assert.ok(manifest.includes('extractNativeLibs="true"'));
  assert.ok(manifest.includes('<data android:scheme="l2tp" />'));

  const gradle = byPath.get('app/build.gradle')!;
  assert.ok(gradle.includes('minSdkVersion 19'));
  assert.ok(gradle.includes("abiFilters 'x86'"));
  assert.ok(gradle.includes('9.9.9.9'));
  assert.ok(gradle.includes('DEFAULT_MTU", "1360"'));
  assert.ok(gradle.includes('JavaVersion.VERSION_1_7'));

  const vpnService = byPath.get('app/src/main/java/org/custom/kvpn/UniversalVpnService.java')!;
  assert.ok(vpnService.includes('extends VpnService'));
  assert.ok(vpnService.includes('builder.establish()'));
  assert.ok(vpnService.includes('addIpv4RoutesExcludingEndpoint(builder, endpointAddresses)'));
  assert.ok(vpnService.includes('addIpv6RoutesExcludingEndpoint(builder, endpointAddresses)'));
  assert.ok(vpnService.includes('addWireGuardRoutes(builder, profile, endpointAddresses)'));
  assert.ok(vpnService.includes('addIpv4Range(builder, 0L, 0x7effffffL, excluded)'));
  assert.ok(vpnService.includes('addIpv4Range(builder, 0x80000000L, 0xffffffffL, excluded)'));
  assert.ok(vpnService.includes('Executors.newSingleThreadExecutor()'));
  assert.ok(vpnService.includes('startTunnelAsync(null, true, startId)'));
  assert.ok(vpnService.includes('stopSelfResult(startId)'));
  assert.ok(vpnService.includes('isCurrentConnection(generation)'));
  assert.ok(vpnService.includes('List<InetAddress> endpointAddresses = new ArrayList<InetAddress>(1)'));
  assert.ok(vpnService.includes('endpointAddresses.add(selectedEndpoint)'));
  assert.equal(vpnService.includes('endpointAddresses.add(address)'), false);
  assert.ok(vpnService.includes('ParcelFileDescriptor establishedTunnel = builder.establish()'));
  assert.ok(vpnService.includes('tunnelEngine.start(profile, tunInterface, tunAddress, dnsPrimary, remoteAddress, mtu)'));
  assert.ok(vpnService.includes('int mtu = profile.mtu > 0 ? profile.mtu : BuildConfig.DEFAULT_MTU;'));
  assert.equal(vpnService.includes('new Thread(new Runnable()'), false);

  const tunnelEngine = byPath.get('app/src/main/java/org/custom/kvpn/TunnelEngine.java')!;
  assert.ok(tunnelEngine.includes('OpenVPN Android adapter'));
  assert.ok(tunnelEngine.includes('WireGuardNative.wgTurnOn'));
  assert.ok(tunnelEngine.includes('vpnService.protect(socketV4)'));
  assert.ok(tunnelEngine.includes('TProxyService.TProxyStartService'));
  assert.ok(tunnelEngine.includes('int mtu'));
  assert.ok(tunnelEngine.includes('.append("  mtu: ").append(mtu)'));

  const profilesJson = JSON.parse(byPath.get('app/src/main/assets/profiles/index.json')!);
  assert.equal(profilesJson.length, 1);
  assert.equal(profilesJson[0].server, '198.51.100.10');
});

test('keeps duplicate profile names from overwriting exported asset files', () => {
  const first = parseVpnInput('socks5://alice:one@198.51.100.10:1080#Same').profile!;
  const second = { ...first, id: 'second-profile', server: '198.51.100.11', password: 'two' };
  const files = generateAndroidProject(DEFAULT_BUILD_CONFIG, [first, second]);
  const profileFiles = files
    .filter((file) => file.path.startsWith('app/src/main/assets/profiles/') && !file.path.endsWith('/index.json'))
    .map((file) => file.path);
  assert.equal(profileFiles.length, 2);
  assert.equal(new Set(profileFiles).size, 2);
  assert.ok(profileFiles.some((path) => path.endsWith('/same.socks5.json')));
  assert.ok(profileFiles.some((path) => path.endsWith('/same-2.socks5.json')));
});

test('keeps generated Gradle and README on the validated API 19 SDK platform', () => {
  const staleConfig = { ...DEFAULT_BUILD_CONFIG, compileSdkVersion: 35 };
  const generated = new Map(generateAndroidProject(staleConfig, []).map((file) => [file.path, file.content]));
  assert.ok(generated.get('app/build.gradle')?.includes('compileSdkVersion 29'));
  assert.ok(generated.get('README.md')?.includes('Android SDK Platform 29'));
  assert.equal(generated.get('README.md')?.includes('Android SDK Platform 35'), false);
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
