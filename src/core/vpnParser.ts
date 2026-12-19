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
  socks5: 'SOCKS5 + HEV tunnel',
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
    engineBinary: 'OpenVPN Android adapter отсутствует',
    api19Status: 'error',
    api19Summary: 'Невозможно подключить: в проекте отсутствует Android-aware OpenVPN adapter для TUN fd и protect().',
    kernelNote: 'Обычный OpenVPN 2.x не может сам открыть TUN, созданный VpnService; нужен JNI/Android adapter и обработка protect().',
    tlsNote: 'TLS зависит от выбранной нативной сборки OpenVPN; системный TLS helper её не меняет.',
    ramEstimateMb: '12–24 МБ',
  },
  {
    protocol: 'shadowsocks',
    label: 'Shadowsocks (AEAD / Stream)',
    engineBinary: 'Xray-core не включён для 32-битных API 19 ABI',
    api19Status: 'error',
    api19Summary: 'Профиль можно распарсить и экспортировать, но подключение в API 19 сборке не поддерживается: Xray binary отсутствует.',
    kernelNote: 'Без Xray outbound и HEV data plane трафик Shadowsocks не туннелируется.',
    tlsNote: 'TLS и шифрование профиля не проверяются исполняемым Xray engine в этой сборке.',
    ramEstimateMb: '— (engine отсутствует)',
  },
  {
    protocol: 'socks5',
    label: 'SOCKS5 прокси через TUN',
    engineBinary: 'libhev-socks5-tunnel.so (JNI)',
    api19Status: 'warning',
    api19Summary: 'HEV принимает TUN fd напрямую и поддерживает SOCKS5 UDP и логин/пароль.',
    kernelNote: 'Адрес прокси исключается из маршрутов VPN, чтобы соединение с самим сервером не зацикливалось.',
    tlsNote: 'SOCKS5 не шифрует соединение до прокси; используйте доверенную сеть или защищённый upstream.',
    ramEstimateMb: '8–20 МБ',
  },
  {
    protocol: 'wireguard',
    label: 'WireGuard (userspace)',
    engineBinary: 'libwg-go.so (wireguard-android JNI backend)',
    api19Status: 'warning',
    api19Summary: 'Нужен userspace wireguard-go; конфигурация подаётся через UAPI, TUN fd — из VpnService.',
    kernelNote: 'Ядро Android 4.4.4 не содержит WireGuard; сборка и запуск нативного бинарника обязательны.',
    tlsNote: 'Noise IK / ChaCha20-Poly1305; системный OpenSSL не используется.',
    ramEstimateMb: '24–40 МБ',
  },
  {
    protocol: 'vless',
    label: 'VLESS (Xray-core)',
    engineBinary: 'Xray-core не включён для 32-битных API 19 ABI',
    api19Status: 'error',
    api19Summary: 'VLESS URI разбирается, но подключение в API 19 сборке отключено: совместимый 32-битный Xray binary не подтверждён.',
    kernelNote: 'Адрес сервера может быть разобран и экспортирован; маршрутизация туннеля без Xray engine не запускается.',
    tlsNote: 'TLS/REALITY в этой сборке не тестируются исполняемым Xray engine.',
    ramEstimateMb: '— (engine отсутствует)',
  },
  {
    protocol: 'trojan',
    label: 'Trojan (Xray-core)',
    engineBinary: 'Xray-core не включён для 32-битных API 19 ABI',
    api19Status: 'error',
    api19Summary: 'Trojan URI разбирается, но подключение в API 19 сборке отключено: Xray binary не включён.',
    kernelNote: 'Без Xray engine и HEV data plane туннель не запускается.',
    tlsNote: 'Встроенный Go TLS не задействуется, поскольку Xray engine отсутствует.',
    ramEstimateMb: '— (engine отсутствует)',
  },
  {
    protocol: 'vmess',
    label: 'VMess (Xray-core)',
    engineBinary: 'Xray-core не включён для 32-битных API 19 ABI',
    api19Status: 'error',
    api19Summary: 'VMess URI разбирается, но подключение в API 19 сборке отключено: Xray binary не включён.',
    kernelNote: 'Без Xray engine и HEV TUN adapter туннель не запускается.',
    tlsNote: 'Go TLS и CA bundle не используются, поскольку Xray engine отсутствует.',
    ramEstimateMb: '— (engine отсутствует)',
  },
  {
    protocol: 'l2tp_ipsec',
    label: 'L2TP / IPsec PSK',
    engineBinary: 'Встроенный стек Android 4.4.4 (racoon / mtpd)',
    api19Status: 'warning',
    api19Summary: 'ОС поддерживает L2TP/IPsec, но публичный API не позволяет приложению создать системный профиль.',
    kernelNote: 'Приложение показывает данные профиля и открывает системные настройки; профиль нужно создать вручную.',
    tlsNote: 'Проверьте, что сервер разрешает совместимые с KitKat наборы IKEv1/IPsec.',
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
  let cleaned = host.trim();
  if (!cleaned || /\s/.test(cleaned) || cleaned.length > 253) return false;
  if (cleaned.startsWith('[') && cleaned.endsWith(']')) {
    cleaned = cleaned.slice(1, -1);
  }

  if (cleaned.includes(':')) {
    try {
      return new URL(`http://[${cleaned}]/`).hostname.length > 0;
    } catch {
      return false;
    }
  }

  if (/^\d+(?:\.\d+){3}$/.test(cleaned)) {
    const octets = cleaned.split('.');
    return octets.every((octet) => /^(0|[1-9]\d{0,2})$/.test(octet) && Number(octet) <= 255);
  }

  const hostname = cleaned.endsWith('.') ? cleaned.slice(0, -1) : cleaned;
  if (!hostname) return false;
  return hostname.split('.').every(
    (label) =>
      label.length >= 1 &&
      label.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
  );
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
      const hasAuthUserPass = profile.rawConfig
        .split(/\r?\n/)
        .some((line) => /^\s*auth-user-pass(?:\s|$)/i.test(line));
      checks.push({
        id: 'ovpn-tun',
        title: 'OpenVPN Android adapter отсутствует',
        severity: 'error',
        detail: 'API 19 поддерживает VpnService TUN, но сгенерированный проект пока не передаёт этот fd в OpenVPN и не интегрирует VpnService.protect() для его сокетов.',
        recommendation: 'Нужен проверенный Android-aware OpenVPN JNI backend; обычного libovpn.so/CLI недостаточно.',
      });

      if (profile.tlsVersionMin === '1.3') {
        checks.push({
          id: 'ovpn-tls13',
          title: 'Требуется TLS 1.3',
          severity: 'warning',
          detail: 'TLS 1.3 зависит от TLS-библиотеки Android-aware OpenVPN backend; SslCompatHelper не изменяет встроенный TLS OpenVPN.',
          recommendation: 'Используйте OpenVPN backend со встроенным TLS 1.3 либо согласуйте с сервером TLS 1.2.'
        });
      } else {
        checks.push({
          id: 'ovpn-tls12',
          title: 'Совместимость TLS',
          severity: 'warning',
          detail: `Минимальная версия TLS: ${profile.tlsVersionMin || 'не задана'}. Поддержка зависит от TLS-библиотеки выбранного OpenVPN backend и ещё не подтверждена сборкой этого проекта.`,
          recommendation: 'Проверьте минимальную версию TLS и набор шифров в интегрированном OpenVPN backend.',
        });
      }

      if (profile.cipher && /GCM|CHACHA20/i.test(profile.cipher)) {
        checks.push({
          id: 'ovpn-cipher',
          title: 'AEAD-шифр OpenVPN',
          severity: 'warning',
          detail: `Указан современный шифр ${profile.cipher}; он должен поддерживаться версией OpenVPN и криптографической библиотекой backend.`,
          recommendation: 'Проверьте конкретную сборку Android-aware OpenVPN backend; build-native.sh пока его не создаёт.',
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

      if (!profile.hasClientCert && !profile.hasClientKey && !hasAuthUserPass) {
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
          detail: `Шифр ${profile.cipher} может требовать отдельное современное ядро; API 19 проект не включает ни Xray, ни Shadowsocks 2022 engine.`,
          recommendation: 'Профиль остаётся только импортированным/экспортируемым; для подключения нужен отдельно интегрированный и проверенный API 19 engine.'
        });
      } else if (
        ['aes-256-gcm', 'aes-128-gcm', 'chacha20-ietf-poly1305', 'aes-256-cfb', 'chacha20'].includes(cipher)
      ) {
        checks.push({
          id: 'ss-cipher-ok',
          title: 'Метод шифрования распознан, но engine отсутствует',
          severity: 'warning',
          detail: `Метод ${profile.cipher} распознан; это не означает runtime-поддержку, поскольку Xray binary не включён в API 19 сборку.`,
          recommendation: 'Проверка показывает только формат профиля; подключение этим APK недоступно.'
        });
      } else {
        checks.push({
          id: 'ss-cipher-unknown',
          title: 'Нестандартный шифр Shadowsocks',
          severity: 'warning',
          detail: `Метод "${profile.cipher || 'пусто'}" не проверен; в этой API 19 сборке нет исполняемого Shadowsocks/Xray engine.`,
          recommendation: 'Не считайте импорт профиля подтверждением подключения.'
        });
      }

      checks.push({
        id: 'ss-tunnel',
        title: 'Shadowsocks не подключается в API 19 сборке',
        severity: 'error',
        detail: 'Профиль и конфигурация могут быть разобраны, но Xray binary намеренно не включён для этой 32-битной API 19 цели.',
        recommendation: 'Используйте профиль только для просмотра/экспорта, пока не появится совместимый Android API 19 engine и его проверка на устройстве.'
      });
      break;
    }

    case 'socks5': {
      checks.push({
        id: 'socks5-tun',
        title: 'Требуется HEV native tunnel',
        severity: 'warning',
        detail: 'Java вызывает JNI для передачи TUN fd в HEV; репозиторий не содержит нативную библиотеку и согласованную JNI-регистрацию.',
        recommendation: 'Соберите HEV для каждого Android ABI, упакуйте libhev-socks5-tunnel.so и проверьте подключение на устройстве.',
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
        detail: 'Требуются собранная libwg-go.so с Android JNI bridge, совместимый ABI и передача TUN fd; эти условия нельзя проверить в веб-парсере.',
        recommendation: 'Соберите native target и подтвердите запуск на устройстве API 19.',
      });

      if (!profile.address || !profile.address.trim()) {
        checks.push({
          id: 'wg-address',
          title: 'Отсутствует Interface.Address',
          severity: 'error',
          detail: 'WireGuard требует хотя бы один адрес интерфейса с маской, например 10.66.66.2/32.',
        });
      }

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
        title: 'Xray-core не включён для API 19',
        severity: 'error',
        detail: 'Этот проект не содержит исполняемый Xray binary для ABI armeabi-v7a/x86; импорт URI и экспорт JSON не подтверждают поддержку подключения.',
        recommendation: 'Считайте такой профиль неподдерживаемым для этой сборки, пока совместимый 32-битный Android engine не будет собран и проверен на устройстве.',
      });

      checks.push({
        id: 'xray-ca',
        title: 'Истёкший системный CA-бандл KitKat',
        severity: 'warning',
        detail: 'Это замечание относится только к внешнему совместимому Xray runtime; текущая API 19 сборка не включает Xray и TLS handshake не выполняет.',
        recommendation: 'Mozilla CA bundle сам по себе не добавляет поддержку Xray и не подтверждает подключение.'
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
          detail: 'REALITY-параметры обнаружены в профиле; в API 19 APK нет Xray runtime, поэтому REALITY рукопожатие не выполняется.'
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
        title: 'Требуется ручная настройка системного VPN',
        severity: 'warning',
        detail: 'Android 4.4.4 поддерживает L2TP/IPsec, но стороннее приложение не может создать профиль и подключиться через системный стек программно.',
        recommendation: 'Сгенерированное приложение покажет сервер и учётные данные; профиль нужно добавить и подключить в настройках Android вручную.',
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
      error: 'Вставьте URI (ss://, vless://, trojan://, vmess://, socks5://, l2tp://) или содержимое .ovpn, WireGuard .conf либо L2TP/IPsec PSK профиля.',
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
    } else if (input.toLowerCase().startsWith('l2tp://') || /l2tp\s*\/\s*ipsec\s+psk/i.test(input)) {
      profile = parseL2tpInput(input, customName);
    } else if (/^\[Interface\]/im.test(input) && /^\[Peer\]/im.test(input)) {
      profile = parseWireGuardConf(input, customName);
    } else if (/^\s*(remote\s+|client\s*$|dev\s+tun)/im.test(input)) {
      profile = parseOpenVpnConf(input, customName);
    } else {
      return {
        profile: null,
        error: 'Формат не распознан. Поддерживаются: .ovpn, WireGuard .conf, ss://, vless://, trojan://, vmess://, socks5:// и L2TP/IPsec PSK.',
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
    const plainUserInfo = userPart.includes(':');
    const decodedUser = plainUserInfo ? userPart : decodeBase64Flexible(userPart);
    const colonIdx = decodedUser.indexOf(':');
    if (colonIdx === -1) throw new Error('Неверный формат учётных данных Shadowsocks (ожидается method:password).');
    cipher = plainUserInfo
      ? decodeURIComponent(decodedUser.slice(0, colonIdx))
      : decodedUser.slice(0, colonIdx);
    password = plainUserInfo
      ? decodeURIComponent(decodedUser.slice(colonIdx + 1))
      : decodedUser.slice(colonIdx + 1);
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
  const tls = String(data.tls || '').toLowerCase() === 'tls';

  return {
    id: createProfileId(),
    name: customName?.trim() || String(data.ps || `VMess ${server}`),
    protocol: 'vmess',
    server,
    port,
    transport,
    uuid: String(data.id || ''),
    tls,
    cipher: String(data.scy || 'auto'),
    security: tls ? 'tls' : 'none',
    sni: data.sni ? String(data.sni) : data.host ? String(data.host) : undefined,
    wsPath: data.path ? String(data.path) : undefined,
    rawConfig: uri,
    sourceKind: 'imported',
    createdAt: new Date().toISOString(),
  };
}

function parseL2tpInput(input: string, customName?: string): VpnProfile {
  let server = '';
  let ipsecPsk = '';
  let username = '';
  let password = '';
  let tag = '';

  if (input.toLowerCase().startsWith('l2tp://')) {
    const parsed = new URL(input);
    server = parsed.hostname;
    ipsecPsk = parsed.searchParams.get('psk') || parsed.searchParams.get('ipsec_psk') || '';
    username = parsed.searchParams.get('username') || parsed.searchParams.get('user') || decodeURIComponent(parsed.username);
    password = parsed.searchParams.get('password') || decodeURIComponent(parsed.password);
    tag = parsed.hash ? decodeURIComponent(parsed.hash.slice(1)) : '';
  } else {
    for (const rawLine of input.split(/\r?\n/)) {
      const line = rawLine.trim();
      const delimiter = line.search(/[:=]/);
      if (delimiter <= 0) continue;
      const key = line.slice(0, delimiter).toLowerCase().replace(/[\s_-]/g, '');
      const value = line.slice(delimiter + 1).trim();
      if (key === 'server' || key === 'remote' || key === 'host') server = value;
      else if (key === 'psk' || key === 'ipsecpsk' || key === 'sharedsecret') ipsecPsk = value;
      else if (key === 'username' || key === 'user') username = value;
      else if (key === 'password' || key === 'pass') password = value;
    }
  }

  if (!server) throw new Error('В L2TP/IPsec-профиле не указан сервер.');
  if (!ipsecPsk) throw new Error('В L2TP/IPsec-профиле не указан общий ключ (PSK).');

  return {
    id: createProfileId(),
    name: customName?.trim() || tag || `L2TP ${server}`,
    protocol: 'l2tp_ipsec',
    server,
    port: 1701,
    transport: 'ipsec',
    username: username || undefined,
    password: password || undefined,
    ipsecPsk,
    rawConfig: input,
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

function getInlineBlock(conf: string, tag: string): string {
  const match = new RegExp(String.raw`<${tag}>([\s\S]*?)</${tag}>`, 'i').exec(conf);
  return match?.[1] || '';
}

function hasCertificate(content: string): boolean {
  return /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/i.test(content);
}

function hasPrivateKey(content: string): boolean {
  return /-----BEGIN (?:RSA |EC |ENCRYPTED |OPENSSH )?PRIVATE KEY-----[\s\S]+?-----END (?:RSA |EC |ENCRYPTED |OPENSSH )?PRIVATE KEY-----/i.test(content);
}

function hasNonCommentContent(content: string): boolean {
  return content
    .split(/\r?\n/)
    .some((line) => line.trim().length > 0 && !/^[#;]/.test(line.trim()));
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

  const activeConfig = conf
    .split(/\r?\n/)
    .filter((line) => !/^\s*[#;]/.test(line))
    .join('\n');
  const pkcs12Configured = /^\s*pkcs12\s+\S+/im.test(activeConfig);
  const tlsAuthBlock = getInlineBlock(conf, 'tls-auth') || getInlineBlock(conf, 'tls-crypt');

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
    hasCaCert: hasCertificate(getInlineBlock(conf, 'ca')) || /^\s*ca\s+\S+/im.test(activeConfig),
    hasClientCert:
      hasCertificate(getInlineBlock(conf, 'cert')) ||
      /^\s*cert\s+\S+/im.test(activeConfig) ||
      pkcs12Configured,
    hasClientKey:
      hasPrivateKey(getInlineBlock(conf, 'key')) ||
      /^\s*key\s+\S+/im.test(activeConfig) ||
      pkcs12Configured,
    hasTlsAuth:
      hasNonCommentContent(tlsAuthBlock) || /^\s*tls-(?:auth|crypt)\s+\S+/im.test(activeConfig),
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
    const isReality = profile.security === 'reality';
    const streamSettings: Record<string, unknown> = {
      network: profile.transport,
      security: isReality ? 'reality' : profile.security || (profile.tls ? 'tls' : 'none'),
    };
    if (isReality) {
      streamSettings.realitySettings = {
        serverName: profile.sni || profile.server,
        publicKey: profile.publicKey || '',
        shortId: profile.shortId || '',
        fingerprint: 'chrome',
      };
    } else if (profile.tls || profile.security === 'tls') {
      streamSettings.tlsSettings = {
        serverName: profile.sni || profile.server,
        allowInsecure: false,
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
                        security: profile.cipher || 'auto',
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
    content: `L2TP/IPsec PSK\nserver=${profile.server}\npsk=${profile.ipsecPsk || ''}\nusername=${profile.username || ''}\npassword=${profile.password || ''}\n`,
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
  const formattedServer = server.includes(':') && !server.startsWith('[') ? `[${server}]` : server;
  return `ss://${encoded}@${formattedServer}:${port}#${encodeURIComponent(name)}`;
}
