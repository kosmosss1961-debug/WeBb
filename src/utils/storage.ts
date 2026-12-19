import type { AndroidBuildConfig, VpnProfile, VpnProtocol } from '../core/types';
import { DEFAULT_BUILD_CONFIG } from '../core/androidProjectGenerator';

const PROFILES_KEY = 'kitkatvpn_profiles_v1';
const BUILD_CONFIG_KEY = 'kitkatvpn_build_config_v1';

const PROFILE_PROTOCOLS = new Set<VpnProtocol>([
  'openvpn',
  'shadowsocks',
  'socks5',
  'wireguard',
  'vless',
  'trojan',
  'vmess',
  'l2tp_ipsec',
]);
const PROFILE_TRANSPORTS = new Set<VpnProfile['transport']>([
  'udp',
  'tcp',
  'ws',
  'grpc',
  'h2',
  'httpupgrade',
  'ipsec',
]);
const TARGET_ABIS = new Set<AndroidBuildConfig['targetAbi']>([
  'armeabi-v7a',
  'x86',
  'both',
]);

function getBrowserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function readText(record: Record<string, unknown>, key: string, fallback = ''): string {
  const value = record[key];
  return typeof value === 'string' ? value : fallback;
}

function readOptionalText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

function readOptionalNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function readBoolean(record: Record<string, unknown>, key: string, fallback: boolean): boolean {
  return typeof record[key] === 'boolean' ? (record[key] as boolean) : fallback;
}

function sanitizeProfile(value: unknown, index: number): VpnProfile | null {
  const record = asRecord(value);
  if (!record || typeof record.protocol !== 'string' || !PROFILE_PROTOCOLS.has(record.protocol as VpnProtocol)) {
    return null;
  }

  const protocol = record.protocol as VpnProtocol;
  const transport =
    typeof record.transport === 'string' && PROFILE_TRANSPORTS.has(record.transport as VpnProfile['transport'])
      ? (record.transport as VpnProfile['transport'])
      : protocol === 'l2tp_ipsec'
        ? 'ipsec'
        : protocol === 'wireguard' || protocol === 'openvpn'
          ? 'udp'
          : 'tcp';
  const rawPort = record.port;
  const parsedPort =
    typeof rawPort === 'number'
      ? rawPort
      : typeof rawPort === 'string' && rawPort.trim()
        ? Number(rawPort)
        : 0;

  return {
    id: readText(record, 'id').trim() || `recovered-${index + 1}`,
    name: readText(record, 'name').trim() || `Профиль ${index + 1}`,
    protocol,
    server: readText(record, 'server'),
    port: Number.isFinite(parsedPort) ? parsedPort : 0,
    transport,
    cipher: readOptionalText(record, 'cipher'),
    username: readOptionalText(record, 'username'),
    password: readOptionalText(record, 'password'),
    uuid: readOptionalText(record, 'uuid'),
    sni: readOptionalText(record, 'sni'),
    tls: typeof record.tls === 'boolean' ? record.tls : undefined,
    tlsVersionMin: readOptionalText(record, 'tlsVersionMin'),
    security: readOptionalText(record, 'security'),
    publicKey: readOptionalText(record, 'publicKey'),
    privateKey: readOptionalText(record, 'privateKey'),
    presharedKey: readOptionalText(record, 'presharedKey'),
    shortId: readOptionalText(record, 'shortId'),
    flow: readOptionalText(record, 'flow'),
    wsPath: readOptionalText(record, 'wsPath'),
    address: readOptionalText(record, 'address'),
    allowedIps: readOptionalText(record, 'allowedIps'),
    dns: readOptionalText(record, 'dns'),
    mtu: readOptionalNumber(record, 'mtu'),
    hasCaCert: typeof record.hasCaCert === 'boolean' ? record.hasCaCert : undefined,
    hasClientCert: typeof record.hasClientCert === 'boolean' ? record.hasClientCert : undefined,
    hasClientKey: typeof record.hasClientKey === 'boolean' ? record.hasClientKey : undefined,
    hasTlsAuth: typeof record.hasTlsAuth === 'boolean' ? record.hasTlsAuth : undefined,
    compress: readOptionalText(record, 'compress'),
    ipsecPsk: readOptionalText(record, 'ipsecPsk'),
    rawConfig: readText(record, 'rawConfig'),
    sourceKind: record.sourceKind === 'example' ? 'example' : 'imported',
    createdAt: readText(record, 'createdAt'),
  };
}

function freshDefaultBuildConfig(): AndroidBuildConfig {
  return {
    ...DEFAULT_BUILD_CONFIG,
    includeProtocols: { ...DEFAULT_BUILD_CONFIG.includeProtocols },
  };
}

export function loadSavedProfiles(): VpnProfile[] {
  try {
    const raw = getBrowserStorage()?.getItem(PROFILES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    const profiles: VpnProfile[] = [];
    const seenIds = new Set<string>();
    for (let index = 0; index < parsed.length; index += 1) {
      const profile = sanitizeProfile(parsed[index], index);
      if (!profile) continue;
      const baseId = profile.id;
      let suffix = 1;
      while (seenIds.has(profile.id)) {
        profile.id = `${baseId}-${suffix}`;
        suffix += 1;
      }
      seenIds.add(profile.id);
      profiles.push(profile);
    }
    return profiles;
  } catch {
    return [];
  }
}

export function saveProfiles(profiles: VpnProfile[]): boolean {
  try {
    const storage = getBrowserStorage();
    if (!storage) return false;
    storage.setItem(PROFILES_KEY, JSON.stringify(profiles));
    return true;
  } catch {
    return false;
  }
}

export function loadBuildConfig(): AndroidBuildConfig {
  try {
    const raw = getBrowserStorage()?.getItem(BUILD_CONFIG_KEY);
    if (!raw) return freshDefaultBuildConfig();
    const parsed = asRecord(JSON.parse(raw));
    if (!parsed) return freshDefaultBuildConfig();

    const include = asRecord(parsed.includeProtocols) || {};
    const targetAbi = parsed.targetAbi;
    const targetSdkVersion = parsed.targetSdkVersion;
    const defaultMtu = parsed.defaultMtu;
    const versionCode = parsed.versionCode;

    return {
      ...freshDefaultBuildConfig(),
      appName: readText(parsed, 'appName', DEFAULT_BUILD_CONFIG.appName),
      packageName: readText(parsed, 'packageName', DEFAULT_BUILD_CONFIG.packageName),
      versionName: readText(parsed, 'versionName', DEFAULT_BUILD_CONFIG.versionName),
      versionCode:
        typeof versionCode === 'number' && Number.isInteger(versionCode) && versionCode > 0
          ? versionCode
          : DEFAULT_BUILD_CONFIG.versionCode,
      minSdkVersion: 19,
      targetSdkVersion: targetSdkVersion === 28 ? 28 : 19,
      compileSdkVersion: 29,
      targetAbi:
        typeof targetAbi === 'string' && TARGET_ABIS.has(targetAbi as AndroidBuildConfig['targetAbi'])
          ? (targetAbi as AndroidBuildConfig['targetAbi'])
          : DEFAULT_BUILD_CONFIG.targetAbi,
      defaultDnsPrimary: readText(parsed, 'defaultDnsPrimary', DEFAULT_BUILD_CONFIG.defaultDnsPrimary),
      defaultDnsSecondary: readText(parsed, 'defaultDnsSecondary', DEFAULT_BUILD_CONFIG.defaultDnsSecondary),
      defaultMtu:
        typeof defaultMtu === 'number' && Number.isInteger(defaultMtu) && defaultMtu >= 576 && defaultMtu <= 1500
          ? defaultMtu
          : DEFAULT_BUILD_CONFIG.defaultMtu,
      enableTls12Patch: readBoolean(parsed, 'enableTls12Patch', DEFAULT_BUILD_CONFIG.enableTls12Patch),
      bundleMozillaCa: readBoolean(parsed, 'bundleMozillaCa', DEFAULT_BUILD_CONFIG.bundleMozillaCa),
      enableBootAutoStart: readBoolean(parsed, 'enableBootAutoStart', DEFAULT_BUILD_CONFIG.enableBootAutoStart),
      enableReconnectBackoff: readBoolean(parsed, 'enableReconnectBackoff', DEFAULT_BUILD_CONFIG.enableReconnectBackoff),
      includeProtocols: {
        openvpn: false,
        tun2socks: readBoolean(include, 'tun2socks', DEFAULT_BUILD_CONFIG.includeProtocols.tun2socks),
        wireguard: readBoolean(include, 'wireguard', DEFAULT_BUILD_CONFIG.includeProtocols.wireguard),
        xray: false,
      },
    };
  } catch {
    return freshDefaultBuildConfig();
  }
}

export function saveBuildConfig(config: AndroidBuildConfig): boolean {
  try {
    const storage = getBrowserStorage();
    if (!storage) return false;
    storage.setItem(BUILD_CONFIG_KEY, JSON.stringify(config));
    return true;
  } catch {
    return false;
  }
}
