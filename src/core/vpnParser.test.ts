import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseVpnInput,
  buildShadowsocksUri,
  exportProfileConfig,
  analyzeKitKatCompatibility,
  PROTOCOL_SUPPORT_MATRIX,
  SAMPLE_CONFIGS,
} from './vpnParser';

test('marks Xray-based protocols as unavailable for API 19 32-bit targets', () => {
  const xrayProtocols = PROTOCOL_SUPPORT_MATRIX.filter((item) =>
    ['shadowsocks', 'vless', 'trojan', 'vmess'].includes(item.protocol),
  );
  assert.equal(xrayProtocols.length, 4);
  for (const item of xrayProtocols) {
    assert.equal(item.api19Status, 'error');
    assert.match(item.engineBinary, /не включён/);
  }
});

test('parses Shadowsocks SIP002 URI accurately', () => {
  const uri = buildShadowsocksUri('aes-256-gcm', 'strongPass123', '198.51.100.10', 8388, 'Home SS');
  const res = parseVpnInput(uri);
  assert.equal(res.error, null);
  assert.ok(res.profile);
  assert.equal(res.profile.protocol, 'shadowsocks');
  assert.equal(res.profile.server, '198.51.100.10');
  assert.equal(res.profile.port, 8388);
  assert.equal(res.profile.cipher, 'aes-256-gcm');
  assert.equal(res.profile.password, 'strongPass123');
  assert.equal(res.profile.name, 'Home SS');
  assert.ok(res.checks.some((c) => c.severity === 'warning' && c.id === 'ss-cipher-ok'));
  assert.ok(res.checks.some((c) => c.severity === 'error' && c.id === 'ss-tunnel'));
});

test('decodes percent-encoded Shadowsocks credentials and brackets IPv6 URI hosts', () => {
  const encodedPassword = parseVpnInput('ss://aes-256-gcm:pass%40word@vpn.example.org:8388#Encoded');
  assert.equal(encodedPassword.error, null);
  assert.equal(encodedPassword.profile?.password, 'pass@word');

  const ipv6Uri = buildShadowsocksUri('aes-256-gcm', 'secret', '2001:db8::5', 8388, 'IPv6');
  assert.match(ipv6Uri, /@\[2001:db8::5\]:8388/);
  const parsedIpv6 = parseVpnInput(ipv6Uri);
  assert.equal(parsedIpv6.error, null);
  assert.equal(parsedIpv6.profile?.server, '2001:db8::5');
});

test('parses OpenVPN config and flags the missing Android adapter on API 19', () => {
  const ovpn = `client
dev tun
proto tcp
remote vpn.example.org 443
cipher AES-256-GCM
tls-version-min 1.3
compress lz4-v2`;
  const res = parseVpnInput(ovpn, 'Strict TLS 1.3');
  assert.equal(res.error, null);
  assert.ok(res.profile);
  assert.equal(res.profile.protocol, 'openvpn');
  assert.equal(res.profile.transport, 'tcp');
  assert.equal(res.profile.port, 443);
  assert.equal(res.profile.tlsVersionMin, '1.3');
  assert.ok(res.checks.some((c) => c.id === 'ovpn-tls13' && c.severity === 'warning'));
  assert.ok(res.checks.some((c) => c.id === 'ovpn-tun' && c.severity === 'error'));
  assert.ok(res.checks.some((c) => c.id === 'ovpn-tun' && c.recommendation?.includes('Android-aware')));
  assert.ok(res.checks.some((c) => c.id === 'ovpn-lz4' && c.severity === 'warning'));
  assert.ok(res.checks.some((c) => c.id === 'ovpn-ca' && c.severity === 'warning'));
});

test('does not treat commented OpenVPN certificate placeholders as credentials', () => {
  const sample = SAMPLE_CONFIGS.find((item) => item.id === 'ex-ovpn')!;
  const parsed = parseVpnInput(sample.raw);
  assert.equal(parsed.error, null);
  assert.equal(parsed.profile?.hasCaCert, false);
  assert.equal(parsed.profile?.hasClientCert, false);
  assert.equal(parsed.profile?.hasClientKey, false);
  assert.ok(parsed.checks.some((check) => check.id === 'ovpn-ca' && check.severity === 'warning'));
  assert.ok(parsed.checks.some((check) => check.id === 'ovpn-auth' && check.severity === 'warning'));
});

test('validates hostnames, IPv4, and bracketed/unbracketed IPv6 addresses', () => {
  const base = {
    id: 'host-check',
    name: 'Host check',
    protocol: 'socks5' as const,
    port: 1080,
    transport: 'tcp' as const,
    rawConfig: '',
    sourceKind: 'imported' as const,
    createdAt: new Date().toISOString(),
  };
  for (const server of ['vpn.example.org', '192.0.2.10', '2001:db8::1', '[2001:db8::1]']) {
    assert.equal(analyzeKitKatCompatibility({ ...base, server }).some((check) => check.id === 'invalid-host'), false, server);
  }
  for (const server of ['bad host', 'vpn!.example.org', '999.1.1.1', '256.256.256.256']) {
    assert.equal(analyzeKitKatCompatibility({ ...base, server }).some((check) => check.id === 'invalid-host'), true, server);
  }
});

test('parses WireGuard INI config and validates keys', () => {
  const wg = `[Interface]
PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
Address = 10.66.66.2/32
DNS = 1.1.1.1
MTU = 1280

[Peer]
PublicKey = BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = 198.51.100.20:51820`;
  const res = parseVpnInput(wg);
  assert.equal(res.error, null);
  assert.ok(res.profile);
  assert.equal(res.profile.protocol, 'wireguard');
  assert.equal(res.profile.server, '198.51.100.20');
  assert.equal(res.profile.port, 51820);
  assert.equal(res.profile.mtu, 1280);
  assert.ok(res.checks.some((c) => c.id === 'wg-userspace' && c.severity === 'warning'));
  assert.ok(res.checks.some((c) => c.id === 'wg-ipv6' && c.severity === 'warning'));
  assert.equal(res.checks.some((c) => c.severity === 'error'), false);
});

test('parses VLESS URI, flags the unavailable API 19 runtime, and exports JSON', () => {
  const uri =
    'vless://11111111-2222-4333-8444-555555555555@vpn.example.org:443?encryption=none&security=tls&sni=vpn.example.org&type=ws&path=%2Fws#KitKat-VLESS';
  const res = parseVpnInput(uri);
  assert.equal(res.error, null);
  assert.ok(res.profile);
  assert.equal(res.profile.protocol, 'vless');
  assert.equal(res.profile.transport, 'ws');
  assert.equal(res.profile.wsPath, '/ws');
  assert.equal(res.profile.sni, 'vpn.example.org');
  assert.ok(res.checks.some((c) => c.id === 'xray-binary' && c.severity === 'error'));

  const exported = exportProfileConfig(res.profile);
  assert.equal(exported.extension, 'json');
  const parsedJson = JSON.parse(exported.content);
  assert.equal(parsedJson.inbounds[0].port, 10808);
  assert.equal(parsedJson.outbounds[0].protocol, 'vless');
  assert.equal(parsedJson.outbounds[0].settings.vnext[0].address, 'vpn.example.org');
});

test('exports VLESS Reality settings instead of incorrectly downgrading them to TLS', () => {
  const uri = 'vless://11111111-2222-4333-8444-555555555555@vpn.example.org:443?security=reality&sni=cdn.example.org&pbk=public-key&sid=abcd&type=tcp';
  const parsed = parseVpnInput(uri);
  assert.equal(parsed.error, null);
  const exported = JSON.parse(exportProfileConfig(parsed.profile!).content);
  const stream = exported.outbounds[0].streamSettings;
  assert.equal(stream.security, 'reality');
  assert.equal(stream.realitySettings.serverName, 'cdn.example.org');
  assert.equal(stream.realitySettings.publicKey, 'public-key');
  assert.equal('tlsSettings' in stream, false);
});

test('parses SOCKS5 and VMess URIs', () => {
  const socksRes = parseVpnInput('socks5://alice:secret@198.51.100.30:1080#OfficeProxy');
  assert.equal(socksRes.error, null);
  assert.equal(socksRes.profile?.protocol, 'socks5');
  assert.equal(socksRes.profile?.username, 'alice');
  assert.equal(socksRes.profile?.password, 'secret');

  const vmessObj = {
    v: '2',
    ps: 'VMess-Node',
    add: '198.51.100.40',
    port: '443',
    id: '11111111-2222-4333-8444-555555555555',
    net: 'ws',
    tls: 'tls',
    scy: 'aes-128-gcm',
    sni: 'cdn.example.org',
    path: '/v',
  };
  const vmessUri = `vmess://${Buffer.from(JSON.stringify(vmessObj), 'utf-8').toString('base64')}`;
  const vmessRes = parseVpnInput(vmessUri);
  assert.equal(vmessRes.error, null);
  assert.equal(vmessRes.profile?.protocol, 'vmess');
  assert.equal(vmessRes.profile?.server, '198.51.100.40');
  assert.equal(vmessRes.profile?.security, 'tls');
  assert.equal(vmessRes.profile?.cipher, 'aes-128-gcm');
  assert.ok(vmessRes.checks.some((c) => c.id === 'vmess-time'));
  const vmessExport = JSON.parse(exportProfileConfig(vmessRes.profile!).content);
  assert.equal(vmessExport.outbounds[0].streamSettings.security, 'tls');
  assert.equal(vmessExport.outbounds[0].streamSettings.tlsSettings.serverName, 'cdn.example.org');
  assert.equal(vmessExport.outbounds[0].settings.vnext[0].users[0].security, 'aes-128-gcm');
});

test('parses L2TP/IPsec PSK URI and reusable exported profile text', () => {
  const uri = 'l2tp://vpn.example.org?psk=shared-secret&username=alice&password=secret#Office';
  const parsed = parseVpnInput(uri);
  assert.equal(parsed.error, null);
  assert.equal(parsed.profile?.protocol, 'l2tp_ipsec');
  assert.equal(parsed.profile?.server, 'vpn.example.org');
  assert.equal(parsed.profile?.ipsecPsk, 'shared-secret');
  assert.equal(parsed.profile?.username, 'alice');
  assert.equal(parsed.profile?.password, 'secret');
  assert.ok(parsed.checks.some((check) => check.id === 'l2tp-native' && check.severity === 'warning'));

  const exported = exportProfileConfig(parsed.profile!);
  assert.ok(exported.content.includes('server=vpn.example.org'));
  const reparsed = parseVpnInput(exported.content);
  assert.equal(reparsed.error, null);
  assert.equal(reparsed.profile?.protocol, 'l2tp_ipsec');
  assert.equal(reparsed.profile?.ipsecPsk, 'shared-secret');
});

test('rejects empty or unrecognized input with clear Russian error', () => {
  const emptyRes = parseVpnInput('   ');
  assert.equal(emptyRes.profile, null);
  assert.ok(emptyRes.error && emptyRes.error.length > 0);

  const badRes = parseVpnInput('not a vpn config at all');
  assert.equal(badRes.profile, null);
  assert.ok(badRes.error && badRes.error.includes('не распознан'));
});

test('flags invalid port and WireGuard key lengths', () => {
  const checks = analyzeKitKatCompatibility({
    id: 't1',
    name: 'Broken WG',
    protocol: 'wireguard',
    server: 'bad host',
    port: 99999,
    transport: 'udp',
    privateKey: 'short',
    publicKey: 'short',
    rawConfig: '',
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  });
  assert.ok(checks.some((c) => c.id === 'invalid-host' && c.severity === 'error'));
  assert.ok(checks.some((c) => c.id === 'invalid-port' && c.severity === 'error'));
  assert.ok(checks.some((c) => c.id === 'wg-privkey' && c.severity === 'error'));
  assert.ok(checks.some((c) => c.id === 'wg-pubkey' && c.severity === 'error'));
});
