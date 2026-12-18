import type {
  CompatibilityCheck,
  ParseResult,
  ProtocolSupportInfo,
  VpnProfile,
  VpnProtocol,
} from './types';

export const PROTOCOL_LABELS: Record<VpnProtocol, string> = {
  openvpn: 'OpenVPN',
  shadowsocks: 'Shadowsocks',
  socks5: 'SOCKS5 + tun2socks',
  wireguard: 'WireGuard (userspace)',
  vless: 'VLESS (Xray-core)',
  trojan: 'Trojan (Xray-core)',
  vmess: 'VMess (Xray-core)',
  l2tp_ipsec: 'L2TP / IPsec',
};

export const PROTOCOL_SUPPORT_MATRIX: ProtocolSupportInfo[] = [
  {
    protocol: 'openvpn',
    label: 'OpenVPN (TUN/UDP и TCP)',
    engineBinary: 'libovpn.so (OpenVPN 2.5 + OpenSSL 1.1.1)',
    api19Status: 'ok',
    api19Summary: 'Полная работа через VpnService + protect()',
    kernelNote: 'Использует системный интерфейс /dev/tun, доступный в Android 4.4.4.',
    tlsNote: 'Собранный OpenSSL 1.1.1 обходит устаревший OpenSSL 1.0.1e прошивки.',
    ramEstimateMb: '12–24 МБ',
  },
  {
    protocol: 'shadowsocks',
    label: 'Shadowsocks (AEAD / Stream)',
    engineBinary: 'libsslocal.so + libtun2socks.so',
    api19Status: 'ok',
    api19Summary: 'Полная работа через tun2socks + VpnService',
    kernelNote: 'Потоки перенаправляются через badvpn-tun2socks и защищённый UDP/TCP-сокет.',
    tlsNote: 'Классические шифры aes-256-gcm и chacha20-ietf-poly1305 работают без системного TLS.',
    ramEstimateMb: '10–20 МБ',
  },
  {
    protocol: 'socks5',
    label: 'SOCKS5 прокси через TUN',
    engineBinary: 'libtun2socks.so (badvpn)',
    api19Status: 'ok',
    api19Summary: 'Нативная маршрутизация всего трафика устройства',
    kernelNote: 'Передаёт дескриптор tun0 в badvpn-tun2socks с локальным DNS-резолвером pdnsd/udpgw.',
    tlsNote: 'Транспорт без TLS; для защиты трафика используйте поверх SSH/TLS-туннеля.',
    ramEstimateMb: '6–12 МБ',
  },
  {
    protocol: 'wireguard',
    label: 'WireGuard (userspace)',
    engineBinary: 'libwg.so (wireguard-go, GOARM=7)',
    api19Status: 'warning',
    api19Summary: 'Работает в userspace (в ядре 3.4/3.10 модуля нет)',
    kernelNote: 'Ядро Android 4.4.4 не содержит WireGuard; требуется кросс-компиляция wireguard-go через NDK r21e.',
    tlsNote: 'Собственная криптография Noise IK / ChaCha20-Poly1305, системный OpenSSL не нужен.',
    ramEstimateMb: '24–40 МБ',
  },
  {
    protocol: 'vless',
    label: 'VLESS (Xray-core)',
    engineBinary: 'libxray.so (GOARM=7, CGO_ENABLED=0)',
    api19Status: 'warning',
    api19Summary: 'Работает через внешний бинарник Xray + tun2socks',
    kernelNote: 'Статический ARMv7 бинарник Go запускается из nativeLibraryDir (обход флага noexec на /data/data).',
    tlsNote: 'Обязательно подключите актуальный cacert.pem: корневой сертификат DST Root CA X3 в KitKat истёк.',
    ramEstimateMb: '38–65 МБ',
  },
  {
    protocol: 'trojan',
    label: 'Trojan (Xray-core)',
    engineBinary: 'libxray.so (GOARM=7, CGO_ENABLED=0)',
    api19Status: 'warning',
    api19Summary: 'Работает со встроенным TLS-стеком Go и cacert.pem',
    kernelNote: 'Требует libtun2socks.so для захвата всего трафика с tun0 в локальный SOCKS5-порт Xray.',
    tlsNote: 'Go использует собственный TLS 1.2/1.3, но для проверки сертификатов нужен свежий CA-бандл.',
    ramEstimateMb: '38–65 МБ',
  },
  {
    protocol: 'vmess',
    label: 'VMess (Xray-core)',
    engineBinary: 'libxray.so (GOARM=7, CGO_ENABLED=0)',
    api19Status: 'warning',
    api19Summary: 'Требуется точная синхронизация времени устройства',
    kernelNote: 'На старых телефонах с Android 4.4.4 часто сбита дата/время — AEAD VMess отклонит соединение при дрейфе > 90 сек.',
    tlsNote: 'Встроенный стек Go обходит ограничения OpenSSL 1.0.1e.',
    ramEstimateMb: '38–65 МБ',
  },
  {
    protocol: 'l2tp_ipsec',
    label: 'L2TP / IPsec PSK',
    engineBinary: 'Встроенный стек Android 4.4.4 (racoon / mtpd)',
    api19Status: 'ok',
    api19Summary: 'Поддерживается самой ОС в настройках VPN',
    kernelNote: 'Не требует сторонних бинарников; приложение подготавливает параметры и открывает системный экран VPN.',
    tlsNote: 'На современных серверах часто отключены устаревшие шифры SHA1/3DES/DH-Group2.',
    ramEstimateMb: '0–4 МБ',
  },
];

export const SAMPLE_CONFIGS: { id: string; label: string; protocol: VpnProtocol; raw: string }[] = [
  {
    id: 'ex-ovpn',
    label: 'OpenVPN (.ovpn)',
    protocol: 'openvpn',
    raw: `client
dev tun
proto udp
remote vpn.example.org 1194
resolv-retry infinite
nobind
persist-key
persist-tun
cipher AES-256-GCM
data-ciphers AES-256-GCM:AES-128-GCM:AES-256-CBC
auth SHA256
tls-version-min 1.2
remote-cert-tls server
verb 3
<ca>
# Вставьте ваш реальный сертификат CA (PEM) вместо этой строки
</ca>
<cert>
# Вставьте ваш клиентский сертификат (PEM)
</cert>
<key>
# Вставьте ваш приватный ключ (PEM)
</key>`,
  },
  {
    id: 'ex-ss',
    label: 'Shadowsocks (ss://)',
    protocol: 'shadowsocks',
    raw: 'ss://YWVzLTI1Ni1nY206RVhBTVBMRV9QQVNTV09SRF9DSEFOR0VfTUU@198.51.100.10:8388#Example-KitKat-SS',
  },
  {
    id: 'ex-wg',
    label: 'WireGuard (.conf)',
    protocol: 'wireguard',
    raw: `[Interface]
PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
Address = 10.66.66.2/32
DNS = 1.1.1.1, 8.8.8.8
MTU = 1280

[Peer]
PublicKey = BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=
AllowedIPs = 0.0.0.0/0
Endpoint = 198.51.100.20:51820
PersistentKeepalive = 25`,
  },
  {
    id: 'ex-vless',
    label: 'VLESS (vless://)',
    protocol: 'vless',
    raw: 'vless://11111111-2222-4333-8444-555555555555@vpn.example.org:443?encryption=none&security=tls&sni=vpn.example.org&type=ws&path=%2Fws#Example-VLESS-TLS',
  },
  {
    id: 'ex-socks5',
    label: 'SOCKS5 (socks5://)',
    protocol: 'socks5',
    raw: 'socks5://user:pass@198.51.100.30:1080#Example-SOCKS5',
  },
  {
    id: 'ex-trojan',
    label: 'Trojan (trojan://)',
    protocol: 'trojan',
    raw: 'trojan://REPLACE_WITH_REAL_PASSWORD@vpn.example.org:443?security=tls&sni=vpn.example.org&type=tcp#Example-Trojan',
  },
];

function createProfileId(): string {
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function decodeBase64Flexible(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/').trim();
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);

  if (typeof atob === 'function') {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  }
  return Buffer.from(padded, 'base64').toString('utf-8');
}

function encodeBase64(input: string): string {
  if (typeof btoa === 'function') {
    const bytes = new TextEncoder().encode(input);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
  return Buffer.from(input, 'utf-8').toString('base64');
}

function isValidPort(port: number): boolean {
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

function isValidHost(host: string): boolean {
  const cleaned = host.trim();
  if (!cleaned || /\s/.test(cleaned)) return false;
  return cleaned.length >= 2 && cleaned.length <= 253;
}

function isValidUuid(uuid: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid.trim());
}

function isValidWgKey(key: string): boolean {
  return /^[A-Za-z0-9+/]{43}=$/.test(key.trim());
}

function splitHostPort(hostPort: string): { host: string; port: number } {
  const trimmed = hostPort.trim();
  if (trimmed.startsWith('[')) {
    const closing = trimmed.indexOf(']');
    if (closing === -1) return { host: trimmed, port: NaN };
    const host = trimmed.slice(1, closing);
    const rest = trimmed.slice(closing + 1);
    if (rest.startsWith(':')) {
      return { host, port: Number(rest.slice(1)) };
    }
    return { host, port: NaN };
  }
  const lastColon = trimmed.lastIndexOf(':');
  if (lastColon === -1) return { host: trimmed, port: NaN };
  return {
    host: trimmed.slice(0, lastColon),
    port: Number(trimmed.slice(lastColon + 1)),
  };
}

export function analyzeKitKatCompatibility(profile: VpnProfile): CompatibilityCheck[] {
  const checks: CompatibilityCheck[] = [];

  if (!isValidHost(profile.server)) {
    checks.push({
      id: 'invalid-host',
      title: 'Некорректный адрес сервера',
      severity: 'error',
      detail: `Значение "${profile.server}" не похоже на валидный домен или IP-адрес.`,
      recommendation: 'Укажите IPv4-адрес или FQDN без пробелов.',
    });
  }

  if (!isValidPort(profile.port)) {
    checks.push({
      id: 'invalid-port',
      title: 'Некорректный порт',
      severity: 'error',
      detail: `Порт ${profile.port} вне диапазона 1–65535.`,
      recommendation: 'Проверьте параметр port / Endpoint в конфигурации.',
    });
  }

  if (profile.mtu && (profile.mtu < 576 || profile.mtu > 1500)) {
    checks.push({
      id: 'mtu-range',
      title: 'Нестандартный MTU',
      severity: 'warning',
      detail: `MTU ${profile.mtu} может вызвать фрагментацию пакетов на Android 4.4.4.`,
      recommendation: 'Рекомендуется значение 1280–1420 байт.',
    });
  }

  switch (profile.protocol) {
    case 'openvpn': {
      checks.push({
        id: 'ovpn-tun',
        title: 'Интерфейс TUN и VpnService',
        severity: 'ok',
        detail: 'Android 4.4.4 (API 19) полностью поддерживает VpnService.Builder + /dev/tun и защиту сокета через protect().',
      });

      if (profile.tlsVersionMin === '1.3') {
        checks.push({
          id: 'ovpn-tls13',
          title: 'Требуется TLS 1.3',
          severity: 'error',
          detail: 'Системный OpenSSL 1.0.1e в Android 4.4.4 не поддерживает TLS 1.3.',
          recommendation: 'Понизьте tls-version-min до 1.2 либо собирайте libovpn.so со встроенным OpenSSL 1.1.1/3.x.',
        });
      } else {
        checks.push({
          id: 'ovpn-tls12',
          title: 'Совместимость TLS',
          severity: 'ok',
          detail: `Минимальная версия TLS: ${profile.tlsVersionMin || 'не задана (по умолчанию 1.0/1.2)'}. Поддерживается встроенным OpenSSL.`,
        });
      }

      if (profile.cipher && /GCM|CHACHA20/i.test(profile.cipher)) {
        checks.push({
          id: 'ovpn-cipher',
          title: 'AEAD-шифр OpenVPN',
          severity: 'warning',
          detail: `Указан современный шифр ${profile.cipher}. Он работает в OpenVPN 2.4+, но старые сборки 2.3 его не поймут.`,
          recommendation: 'Собирайте libovpn.so из OpenVPN 2.5.x через scripts/build-native.sh.',
        });
      }

      if (profile.compress && /lz4/i.test(profile.compress)) {
        checks.push({
          id: 'ovpn-lz4',
          title: 'Сжатие LZ4',
          severity: 'warning',
          detail: `Директива compress ${profile.compress} может не поддерживаться без liblz4.`,
          recommendation: 'Проверьте наличие liblz4 при сборке или отключите сжатие (на сервере и клиенте).',
        });
      }

      if (!profile.hasCaCert) {
        checks.push({
          id: 'ovpn-ca',
          title: 'Отсутствует встроенный блок <ca>',
          severity: 'warning',
          detail: 'В конфигурации нет inline-сертификата CA.',
          recommendation: 'Добавьте блок <ca>...</ca> или укажите отдельный файл ca.crt в assets/profiles.',
        });
      }

      if (!profile.hasClientCert && !profile.hasClientKey && !profile.rawConfig.includes('auth-user-pass')) {
        checks.push({
          id: 'ovpn-auth',
          title: 'Не обнаружена аутентификация',
          severity: 'warning',
          detail: 'Нет ни клиентского сертификата/ключа, ни директивы auth-user-pass.',
          recommendation: 'Добавьте <cert>/<key> или auth-user-pass для авторизации на сервере.',
        });
      }
      break;
    }

    case 'shadowsocks': {
      const cipher = (profile.cipher || '').toLowerCase();
      if (cipher.startsWith('2022-blake3')) {
        checks.push({
          id: 'ss-2022',
          title: 'Shadowsocks 2022 AEAD',
          severity: 'warning',
          detail: `Шифр ${profile.cipher} требует современного ядра (shadowsocks-rust / sing-box).`,
          recommendation: 'На Android 4.4.4 надёжнее использовать aes-256-gcm или chacha20-ietf-poly1305, либо собрать sing-box с GOARM=7.',
        });
      } else if (
        ['aes-256-gcm', 'aes-128-gcm', 'chacha20-ietf-poly1305', 'aes-256-cfb', 'chacha20'].includes(cipher)
      ) {
        checks.push({
          id: 'ss-cipher-ok',
          title: 'Шифр полностью совместим',
          severity: 'ok',
          detail: `Шифр ${profile.cipher} поддерживается нативными сборками libsslocal.so и Xray-core на ARMv7-a.`,
        });
      } else {
        checks.push({
          id: 'ss-cipher-unknown',
          title: 'Нестандартный шифр Shadowsocks',
          severity: 'warning',
          detail: `Проверьте поддержку метода "${profile.cipher || 'пусто'}" выбранным бинарником sslocal.`,
        });
      }

      checks.push({
        id: 'ss-tun2socks',
        title: 'Требуется tun2socks',
        severity: 'ok',
        detail: 'Перехват трафика реализуется через VpnService + badvpn-tun2socks, подключённый к локальному SOCKS5 порту 10808.',
      });
      break;
    }

    case 'socks5': {
      checks.push({
        id: 'socks5-tun',
        title: 'Поддержка tun2socks',
        severity: 'ok',
        detail: 'Прямая передача дескриптора tun0 в libtun2socks.so работает стабильно на всех устройствах Android 4.4.4.',
      });
      checks.push({
        id: 'socks5-plain',
        title: 'Нет встроенного шифрования',
        severity: 'warning',
        detail: 'SOCKS5 не шифрует трафик между устройством и прокси-сервером.',
        recommendation: 'Используйте SOCKS5 внутри доверенной сети или в связке с SSH/TLS-туннелем.',
      });
      break;
    }

    case 'wireguard': {
      checks.push({
        id: 'wg-userspace',
        title: 'Userspace-реализация обязательна',
        severity: 'warning',
        detail: 'Ядро Linux 3.4/3.10 в Android 4.4.4 не поддерживает kernel-модуль WireGuard.',
        recommendation: 'Включите флаг WireGuard в проекте — будет использован wireguard-go (ARMv7) с защитой сокетов.',
      });

      if (!profile.privateKey || !isValidWgKey(profile.privateKey)) {
        checks.push({
          id: 'wg-privkey',
          title: 'Проверьте PrivateKey',
          severity: 'error',
          detail: 'Приватный ключ WireGuard должен быть строкой Base64 длиной 44 символа (32 байта).',
        });
      }

      if (!profile.publicKey || !isValidWgKey(profile.publicKey)) {
        checks.push({
          id: 'wg-pubkey',
          title: 'Проверьте PublicKey пира',
          severity: 'error',
          detail: 'Публичный ключ пира WireGuard должен быть строкой Base64 длиной 44 символа (32 байта).',
        });
      }

      if (profile.allowedIps && profile.allowedIps.includes('::/0')) {
        checks.push({
          id: 'wg-ipv6',
          title: 'Маршрут IPv6 на KitKat',
          severity: 'warning',
          detail: 'В Android 4.4.4 маршрутизация IPv6 через VpnService на ряде прошивок работает нестабильно.',
          recommendation: 'При проблемах с сетью оставьте только AllowedIPs = 0.0.0.0/0.',
        });
      }
      break;
    }

    case 'vless':
    case 'trojan':
    case 'vmess': {
      checks.push({
        id: 'xray-binary',
        title: 'Статический бинарник Xray-core',
        severity: 'warning',
        detail: 'На Android 4.4.4 Xray собирается как libxray.so (GOOS=android GOARCH=arm GOARM=7) и запускается из nativeLibraryDir.',
        recommendation: 'Учитывайте расход ОЗУ 38–65 МБ на устройствах с 1 ГБ RAM.',
      });

      checks.push({
        id: 'xray-ca',
        title: 'Истёкший системный CA-бандл KitKat',
        severity: 'warning',
        detail: 'Корневой сертификат DST Root CA X3 в Android 4.4.4 истёк в 2021 году — Let’s Encrypt не пройдёт проверку системным хранилищем.',
        recommendation: 'Оставьте включённым параметр "Встроить cacert.pem" в разделе «Сборка APK».',
      });

      if ((profile.protocol === 'vless' || profile.protocol === 'vmess') && profile.uuid && !isValidUuid(profile.uuid)) {
        checks.push({
          id: 'xray-uuid',
          title: 'Некорректный UUID',
          severity: 'error',
          detail: `Идентификатор "${profile.uuid}" не соответствует формату UUID v4.`,
        });
      }

      if (profile.security === 'reality') {
        checks.push({
          id: 'xray-reality',
          title: 'TLS REALITY',
          severity: 'warning',
          detail: 'REALITY работает внутри встроенного Go-стека libxray.so (системный OpenSSL не задействуется), но требует свежего ядра Xray.',
        });
      }

      if (profile.protocol === 'vmess') {
        checks.push({
          id: 'vmess-time',
          title: 'Синхронизация системного времени',
          severity: 'warning',
          detail: 'VMess AEAD требует совпадения часов устройства с сервером в пределах ±90 секунд.',
          recommendation: 'Включите автоматическую дату/время (NTP) на телефоне Android 4.4.4.',
        });
      }
      break;
    }

    case 'l2tp_ipsec': {
      checks.push({
        id: 'l2tp-native',
        title: 'Системный стек Android 4.4.4',
        severity: 'ok',
        detail: 'L2TP/IPsec PSK нативно поддерживается прошивкой KitKat без сторонних бинарников.',
      });
      checks.push({
        id: 'l2tp-legacy',
        title: 'Совместимость шифров IPsec',
        severity: 'warning',
        detail: 'Демон racoon в KitKat использует старые предложения IKEv1 (AES/3DES, SHA1, DH2).',
        recommendation: 'Убедитесь, что сервер принимает IKEv1 + L2TP PSK.',
      });
      break;
    }
  }

  return checks;
}

export function parseVpnInput(rawInput: string, customName?: string): ParseResult {
  const input = rawInput.trim();
  if (!input) {
    return {
      profile: null,
      error: 'Вставьте строку URI (ss://, vless://, trojan://, vmess://, socks5://) или содержимое файла .ovpn / .conf.',
      checks: [],
    };
  }

  try {
    let profile: VpnProfile | null = null;

    if (input.startsWith('ss://')) {
      profile = parseShadowsocksUri(input, customName);
    } else if (input.startsWith('vless://')) {
      profile = parseVlessUri(input, customName);
    } else if (input.startsWith('trojan://')) {
      profile = parseTrojanUri(input, customName);
    } else if (input.startsWith('vmess://')) {
      profile = parseVmessUri(input, customName);
    } else if (input.startsWith('socks5://') || input.startsWith('socks://')) {
      profile = parseSocks5Uri(input, customName);
    } else if (/^\[Interface\]/im.test(input) && /^\[Peer\]/im.test(input)) {
      profile = parseWireGuardConf(input, customName);
    } else if (/^\s*(remote\s+|client\s*$|dev\s+tun)/im.test(input)) {
      profile = parseOpenVpnConf(input, customName);
    } else {
      return {
        profile: null,
        error: 'Формат не распознан. Поддерживаются: .ovpn, WireGuard .conf, ss://, vless://, trojan://, vmess://, socks5://.',
        checks: [],
      };
    }

    if (!profile) {
      return {
        profile: null,
        error: 'Не удалось разобрать конфигурацию. Проверьте структуру полей и повторите попытку.',
        checks: [],
      };
    }

    const checks = analyzeKitKatCompatibility(profile);
    return { profile, error: null, checks };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Неизвестная ошибка парсинга.';
    return { profile: null, error: message, checks: [] };
  }
}

function parseShadowsocksUri(uri: string, customName?: string): VpnProfile {
  const withoutScheme = uri.slice('ss://'.length);
  const hashIdx = withoutScheme.indexOf('#');
  const tag = hashIdx >= 0 ? decodeURIComponent(withoutScheme.slice(hashIdx + 1)) : '';
  const body = hashIdx >= 0 ? withoutScheme.slice(0, hashIdx) : withoutScheme;
  const cleanBody = body.split('?')[0];

  let cipher = '';
  let password = '';
  let server = '';
  let port = 0;

  if (cleanBody.includes('@')) {
    const atIdx = cleanBody.lastIndexOf('@');
    const userPart = cleanBody.slice(0, atIdx);
    const hostPart = cleanBody.slice(atIdx + 1);
    const decodedUser = userPart.includes(':') ? userPart : decodeBase64Flexible(userPart);
    const colonIdx = decodedUser.indexOf(':');
    if (colonIdx === -1) throw new Error('Неверный формат учётных данных Shadowsocks (ожидается method:password).');
    cipher = decodedUser.slice(0, colonIdx);
    password = decodedUser.slice(colonIdx + 1);
    const hp = splitHostPort(hostPart);
    server = hp.host;
    port = hp.port;
  } else {
    const decoded = decodeBase64Flexible(cleanBody);
    const atIdx = decoded.lastIndexOf('@');
    if (atIdx === -1) throw new Error('Неверный Base64 URI Shadowsocks.');
    const userPart = decoded.slice(0, atIdx);
    const hostPart = decoded.slice(atIdx + 1);
    const colonIdx = userPart.indexOf(':');
    if (colonIdx === -1) throw new Error('Отсутствует разделитель method:password в Shadowsocks URI.');
    cipher = userPart.slice(0, colonIdx);
    password = userPart.slice(colonIdx + 1);
    const hp = splitHostPort(hostPart);
    server = hp.host;
    port = hp.port;
  }

  return {
    id: createProfileId(),
    name: customName?.trim() || tag || `Shadowsocks ${server}`,
    protocol: 'shadowsocks',
    server,
    port,
    transport: 'tcp',
    cipher,
    password,
    rawConfig: uri,
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  };
}

function parseSocks5Uri(uri: string, customName?: string): VpnProfile {
  const normalized = uri.replace(/^socks:\/\//, 'socks5://');
  const parsed = new URL(normalized);
  const tag = parsed.hash ? decodeURIComponent(parsed.hash.slice(1)) : '';
  const port = parsed.port ? Number(parsed.port) : 1080;

  return {
    id: createProfileId(),
    name: customName?.trim() || tag || `SOCKS5 ${parsed.hostname}`,
    protocol: 'socks5',
    server: parsed.hostname,
    port,
    transport: 'tcp',
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    rawConfig: uri,
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  };
}

function parseVlessUri(uri: string, customName?: string): VpnProfile {
  const parsed = new URL(uri);
  const tag = parsed.hash ? decodeURIComponent(parsed.hash.slice(1)) : '';
  const params = parsed.searchParams;
  const typeParam = (params.get('type') || 'tcp').toLowerCase();
  const transport: VpnProfile['transport'] =
    typeParam === 'ws' || typeParam === 'grpc' || typeParam === 'h2' || typeParam === 'httpupgrade'
      ? typeParam
      : 'tcp';

  const security = params.get('security') || 'none';
  return {
    id: createProfileId(),
    name: customName?.trim() || tag || `VLESS ${parsed.hostname}`,
    protocol: 'vless',
    server: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 443,
    transport,
    uuid: decodeURIComponent(parsed.username),
    security,
    tls: security === 'tls' || security === 'reality',
    sni: params.get('sni') || params.get('host') || undefined,
    publicKey: params.get('pbk') || undefined,
    shortId: params.get('sid') || undefined,
    flow: params.get('flow') || undefined,
    wsPath: params.get('path') || undefined,
    rawConfig: uri,
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  };
}

function parseTrojanUri(uri: string, customName?: string): VpnProfile {
  const parsed = new URL(uri);
  const tag = parsed.hash ? decodeURIComponent(parsed.hash.slice(1)) : '';
  const params = parsed.searchParams;
  const typeParam = (params.get('type') || 'tcp').toLowerCase();
  const transport: VpnProfile['transport'] =
    typeParam === 'ws' || typeParam === 'grpc' || typeParam === 'h2' ? typeParam : 'tcp';

  return {
    id: createProfileId(),
    name: customName?.trim() || tag || `Trojan ${parsed.hostname}`,
    protocol: 'trojan',
    server: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 443,
    transport,
    password: decodeURIComponent(parsed.username),
    security: params.get('security') || 'tls',
    tls: true,
    sni: params.get('sni') || parsed.hostname,
    wsPath: params.get('path') || undefined,
    rawConfig: uri,
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  };
}

function parseVmessUri(uri: string, customName?: string): VpnProfile {
  const b64 = uri.slice('vmess://'.length).trim();
  const decoded = decodeBase64Flexible(b64);
  const data = JSON.parse(decoded) as Record<string, string | number | undefined>;
  const server = String(data.add || '').trim();
  const port = Number(data.port || 443);
  const net = String(data.net || 'tcp').toLowerCase();
  const transport: VpnProfile['transport'] =
    net === 'ws' || net === 'grpc' || net === 'h2' ? net : 'tcp';

  return {
    id: createProfileId(),
    name: customName?.trim() || String(data.ps || `VMess ${server}`),
    protocol: 'vmess',
    server,
    port,
    transport,
    uuid: String(data.id || ''),
    tls: String(data.tls || '').toLowerCase() === 'tls',
    security: String(data.scy || 'auto'),
    sni: data.sni ? String(data.sni) : data.host ? String(data.host) : undefined,
    wsPath: data.path ? String(data.path) : undefined,
    rawConfig: uri,
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  };
}

function parseWireGuardConf(conf: string, customName?: string): VpnProfile {
  let section = '';
  const iface: Record<string, string> = {};
  const peer: Record<string, string> = {};

  for (const rawLine of conf.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      section = line.slice(1, -1).toLowerCase();
      continue;
    }
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim().toLowerCase();
    const val = line.slice(eqIdx + 1).trim();
    if (section === 'interface') iface[key] = val;
    if (section === 'peer') peer[key] = val;
  }

  const endpoint = peer['endpoint'] || '';
  const hp = splitHostPort(endpoint);
  const mtuVal = iface['mtu'] ? Number(iface['mtu']) : undefined;

  return {
    id: createProfileId(),
    name: customName?.trim() || `WireGuard ${hp.host || 'Peer'}`,
    protocol: 'wireguard',
    server: hp.host,
    port: hp.port,
    transport: 'udp',
    privateKey: iface['privatekey'],
    address: iface['address'],
    dns: iface['dns'],
    mtu: Number.isFinite(mtuVal) ? mtuVal : 1280,
    publicKey: peer['publickey'],
    presharedKey: peer['presharedkey'],
    allowedIps: peer['allowedips'] || '0.0.0.0/0',
    rawConfig: conf,
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  };
}

function parseOpenVpnConf(conf: string, customName?: string): VpnProfile {
  let server = '';
  let port = 1194;
  let transport: VpnProfile['transport'] = 'udp';
  let cipher: string | undefined;
  let tlsVersionMin: string | undefined;
  let compress: string | undefined;
  let mtu: number | undefined;

  for (const rawLine of conf.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const parts = line.split(/\s+/);
    const key = parts[0].toLowerCase();

    if (key === 'remote' && parts[1]) {
      server = parts[1];
      if (parts[2] && Number.isFinite(Number(parts[2]))) port = Number(parts[2]);
      if (parts[3] && /tcp/i.test(parts[3])) transport = 'tcp';
    } else if (key === 'proto' && parts[1]) {
      transport = /tcp/i.test(parts[1]) ? 'tcp' : 'udp';
    } else if (key === 'port' && parts[1] && Number.isFinite(Number(parts[1]))) {
      port = Number(parts[1]);
    } else if ((key === 'cipher' || key === 'data-ciphers') && parts[1]) {
      cipher = parts[1];
    } else if (key === 'tls-version-min' && parts[1]) {
      tlsVersionMin = parts[1];
    } else if ((key === 'compress' || key === 'comp-lzo') && parts[1]) {
      compress = parts[1];
    } else if (key === 'tun-mtu' && parts[1] && Number.isFinite(Number(parts[1]))) {
      mtu = Number(parts[1]);
    }
  }

  return {
    id: createProfileId(),
    name: customName?.trim() || `OpenVPN ${server || 'Server'}`,
    protocol: 'openvpn',
    server,
    port,
    transport,
    cipher,
    tlsVersionMin,
    compress,
    mtu,
    hasCaCert: /<ca>[\s\S]*?<\/ca>/i.test(conf) || /^\s*ca\s+\S+/im.test(conf),
    hasClientCert: /<cert>[\s\S]*?<\/cert>/i.test(conf) || /^\s*cert\s+\S+/im.test(conf),
    hasClientKey: /<key>[\s\S]*?<\/key>/i.test(conf) || /^\s*key\s+\S+/im.test(conf),
    hasTlsAuth: /<(tls-auth|tls-crypt)>[\s\S]*?<\/\1>/i.test(conf),
    rawConfig: conf,
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  };
}

export function slugifyFilename(name: string): string {
  const safe = name
    .toLowerCase()
    .replace(/[^a-z0-9а-яё_-]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return safe || 'profile';
}

export function exportProfileConfig(profile: VpnProfile): {
  filename: string;
  extension: string;
  language: 'json' | 'ini' | 'text';
  content: string;
} {
  const base = slugifyFilename(profile.name);

  if (profile.protocol === 'openvpn') {
    return {
      filename: `${base}.ovpn`,
      extension: 'ovpn',
      language: 'text',
      content: profile.rawConfig,
    };
  }

  if (profile.protocol === 'wireguard') {
    return {
      filename: `${base}.conf`,
      extension: 'conf',
      language: 'ini',
      content:
        profile.rawConfig.includes('[Interface]')
          ? profile.rawConfig
          : `[Interface]
PrivateKey = ${profile.privateKey || ''}
Address = ${profile.address || '10.66.66.2/32'}
DNS = ${profile.dns || '1.1.1.1'}
MTU = ${profile.mtu || 1280}

[Peer]
PublicKey = ${profile.publicKey || ''}
AllowedIPs = ${profile.allowedIps || '0.0.0.0/0'}
Endpoint = ${profile.server}:${profile.port}
PersistentKeepalive = 25
`,
    };
  }

  if (profile.protocol === 'shadowsocks') {
    const json = {
      server: profile.server,
      server_port: profile.port,
      local_address: '127.0.0.1',
      local_port: 10808,
      password: profile.password || '',
      method: profile.cipher || 'aes-256-gcm',
      timeout: 300,
      mode: 'tcp_and_udp',
    };
    return {
      filename: `${base}.ss.json`,
      extension: 'json',
      language: 'json',
      content: JSON.stringify(json, null, 2),
    };
  }

  if (profile.protocol === 'socks5') {
    const json = {
      protocol: 'socks5',
      server: profile.server,
      port: profile.port,
      username: profile.username || '',
      password: profile.password || '',
      tun2socks: {
        netif_ipaddr: '10.8.0.2',
        netif_netmask: '255.255.255.0',
        socks_server_addr: `${profile.server}:${profile.port}`,
        enable_udprelay: true,
      },
    };
    return {
      filename: `${base}.socks5.json`,
      extension: 'json',
      language: 'json',
      content: JSON.stringify(json, null, 2),
    };
  }

  if (profile.protocol === 'vless' || profile.protocol === 'trojan' || profile.protocol === 'vmess') {
    const streamSettings: Record<string, unknown> = {
      network: profile.transport,
      security: profile.security || (profile.tls ? 'tls' : 'none'),
    };
    if (profile.tls || profile.security === 'tls') {
      streamSettings.tlsSettings = {
        serverName: profile.sni || profile.server,
        allowInsecure: false,
      };
    } else if (profile.security === 'reality') {
      streamSettings.realitySettings = {
        serverName: profile.sni || profile.server,
        publicKey: profile.publicKey || '',
        shortId: profile.shortId || '',
        fingerprint: 'chrome',
      };
    }
    if (profile.transport === 'ws') {
      streamSettings.wsSettings = {
        path: profile.wsPath || '/',
        headers: { Host: profile.sni || profile.server },
      };
    }

    const outbound =
      profile.protocol === 'vless'
        ? {
            protocol: 'vless',
            settings: {
              vnext: [
                {
                  address: profile.server,
                  port: profile.port,
                  users: [
                    {
                      id: profile.uuid || '',
                      encryption: 'none',
                      flow: profile.flow || undefined,
                    },
                  ],
                },
              ],
            },
            streamSettings,
          }
        : profile.protocol === 'trojan'
          ? {
              protocol: 'trojan',
              settings: {
                servers: [
                  {
                    address: profile.server,
                    port: profile.port,
                    password: profile.password || '',
                  },
                ],
              },
              streamSettings,
            }
          : {
              protocol: 'vmess',
              settings: {
                vnext: [
                  {
                    address: profile.server,
                    port: profile.port,
                    users: [
                      {
                        id: profile.uuid || '',
                        alterId: 0,
                        security: profile.security || 'auto',
                      },
                    ],
                  },
                ],
              },
              streamSettings,
            };

    const xrayConfig = {
      log: { loglevel: 'warning' },
      inbounds: [
        {
          tag: 'socks-in',
          port: 10808,
          listen: '127.0.0.1',
          protocol: 'socks',
          settings: { auth: 'noauth', udp: true },
        },
      ],
      outbounds: [outbound, { tag: 'direct', protocol: 'freedom' }],
      routing: {
        domainStrategy: 'IPIfNonMatch',
        rules: [{ type: 'field', ip: ['geoip:private'], outboundTag: 'direct' }],
      },
    };

    return {
      filename: `${base}.xray.json`,
      extension: 'json',
      language: 'json',
      content: JSON.stringify(xrayConfig, null, 2),
    };
  }

  return {
    filename: `${base}.l2tp.txt`,
    extension: 'txt',
    language: 'text',
    content: `Тип: L2TP/IPsec PSK\nСервер: ${profile.server}\nIPsec PSK: ${profile.ipsecPsk || ''}\nЛогин: ${profile.username || ''}\nПароль: ${profile.password || ''}\n`,
  };
}

export function buildShadowsocksUri(
  cipher: string,
  password: string,
  server: string,
  port: number,
  name: string,
): string {
  const encoded = encodeBase64(`${cipher}:${password}`).replace(/=+$/, '');
  return `ss://${encoded}@${server}:${port}#${encodeURIComponent(name)}`;
}
