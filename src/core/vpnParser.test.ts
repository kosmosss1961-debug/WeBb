import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseVpnInput,
  buildShadowsocksUri,
  exportProfileConfig,
  analyzeKitKatCompatibility,
} from './vpnParser';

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
  assert.ok(res.checks.some((c) => c.severity === 'ok' && c.id === 'ss-cipher-ok'));
});

test('parses OpenVPN config and flags TLS 1.3 incompatibility on Android 4.4.4', () => {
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
  assert.ok(res.checks.some((c) => c.id === 'ovpn-tls13' && c.severity === 'error'));
  assert.ok(res.checks.some((c) => c.id === 'ovpn-lz4' && c.severity === 'warning'));
  assert.ok(res.checks.some((c) => c.id === 'ovpn-ca' && c.severity === 'warning'));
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

test('parses VLESS URI and exports valid Xray JSON', () => {
  const uri =
    'vless://11111111-2222-4333-8444-555555555555@vpn.example.org:443?encryption=none&security=tls&sni=vpn.example.org&type=ws&path=%2Fws#KitKat-VLESS';
  const res = parseVpnInput(uri);
  assert.equal(res.error, null);
  assert.ok(res.profile);
  assert.equal(res.profile.protocol, 'vless');
  assert.equal(res.profile.transport, 'ws');
  assert.equal(res.profile.wsPath, '/ws');
  assert.equal(res.profile.sni, 'vpn.example.org');

  const exported = exportProfileConfig(res.profile);
  assert.equal(exported.extension, 'json');
  const parsedJson = JSON.parse(exported.content);
  assert.equal(parsedJson.inbounds[0].port, 10808);
  assert.equal(parsedJson.outbounds[0].protocol, 'vless');
  assert.equal(parsedJson.outbounds[0].settings.vnext[0].address, 'vpn.example.org');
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
    sni: 'cdn.example.org',
    path: '/v',
  };
  const vmessUri = `vmess://${Buffer.from(JSON.stringify(vmessObj), 'utf-8').toString('base64')}`;
  const vmessRes = parseVpnInput(vmessUri);
  assert.equal(vmessRes.error, null);
  assert.equal(vmessRes.profile?.protocol, 'vmess');
  assert.equal(vmessRes.profile?.server, '198.51.100.40');
  assert.ok(vmessRes.checks.some((c) => c.id === 'vmess-time'));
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
