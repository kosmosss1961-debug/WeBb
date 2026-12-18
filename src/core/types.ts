export type VpnProtocol =
  | 'openvpn'
  | 'shadowsocks'
  | 'socks5'
  | 'wireguard'
  | 'vless'
  | 'trojan'
  | 'vmess'
  | 'l2tp_ipsec';

export type DiagnosticSeverity = 'ok' | 'warning' | 'error';

export interface CompatibilityCheck {
  id: string;
  title: string;
  severity: DiagnosticSeverity;
  detail: string;
  recommendation?: string;
}

export interface VpnProfile {
  id: string;
  name: string;
  protocol: VpnProtocol;
  server: string;
  port: number;
  transport: 'udp' | 'tcp' | 'ws' | 'grpc' | 'h2' | 'httpupgrade' | 'ipsec';
  cipher?: string;
  username?: string;
  password?: string;
  uuid?: string;
  sni?: string;
  tls?: boolean;
  tlsVersionMin?: string;
  security?: string;
  publicKey?: string;
  privateKey?: string;
  presharedKey?: string;
  shortId?: string;
  flow?: string;
  wsPath?: string;
  address?: string;
  allowedIps?: string;
  dns?: string;
  mtu?: number;
  hasCaCert?: boolean;
  hasClientCert?: boolean;
  hasClientKey?: boolean;
  hasTlsAuth?: boolean;
  compress?: string;
  ipsecPsk?: string;
  rawConfig: string;
  sourceKind: 'imported' | 'example';
  createdAt: string;
}

export interface ParseResult {
  profile: VpnProfile | null;
  error: string | null;
  checks: CompatibilityCheck[];
}

export type TargetAbi = 'armeabi-v7a' | 'x86' | 'both';

export interface AndroidBuildConfig {
  appName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  minSdkVersion: number;
  targetSdkVersion: number;
  compileSdkVersion: number;
  targetAbi: TargetAbi;
  defaultDnsPrimary: string;
  defaultDnsSecondary: string;
  defaultMtu: number;
  enableTls12Patch: boolean;
  bundleMozillaCa: boolean;
  enableBootAutoStart: boolean;
  enableReconnectBackoff: boolean;
  enableKillSwitchRoutes: boolean;
  includeProtocols: {
    openvpn: boolean;
    tun2socks: boolean;
    wireguard: boolean;
    xray: boolean;
    l2tp: boolean;
  };
}

export type ProjectFileCategory =
  | 'java'
  | 'config'
  | 'res'
  | 'scripts'
  | 'profiles'
  | 'docs';

export interface GeneratedFile {
  path: string;
  category: ProjectFileCategory;
  language: 'java' | 'xml' | 'groovy' | 'properties' | 'bash' | 'json' | 'ini' | 'markdown' | 'text';
  description: string;
  content: string;
}

export interface ProtocolSupportInfo {
  protocol: VpnProtocol;
  label: string;
  engineBinary: string;
  api19Status: DiagnosticSeverity;
  api19Summary: string;
  kernelNote: string;
  tlsNote: string;
  ramEstimateMb: string;
}
