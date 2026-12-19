import type { AndroidBuildConfig, GeneratedFile, VpnProfile } from './types';
import { exportProfileConfig } from './vpnParser';

export const DEFAULT_BUILD_CONFIG: AndroidBuildConfig = {
  appName: 'KitKat VPN',
  packageName: 'com.kitkatvpn.client',
  versionName: '1.0.0',
  versionCode: 1,
  minSdkVersion: 19,
  targetSdkVersion: 19,
  compileSdkVersion: 29,
  targetAbi: 'armeabi-v7a',
  defaultDnsPrimary: '1.1.1.1',
  defaultDnsSecondary: '8.8.8.8',
  defaultMtu: 1280,
  enableTls12Patch: true,
  bundleMozillaCa: true,
  enableBootAutoStart: false,
  enableReconnectBackoff: true,
  includeProtocols: {
    openvpn: false,
    tun2socks: true,
    wireguard: true,
    xray: false,
  },
};

const JAVA_KEYWORDS = new Set([
  'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
  'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final',
  'finally', 'float', 'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int',
  'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public',
  'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this',
  'throw', 'throws', 'transient', 'try', 'void', 'volatile', 'while', 'true', 'false', 'null',
]);

export function validatePackageName(pkg: string): string | null {
  if (typeof pkg !== 'string') {
    return 'Имя пакета должно быть в формате Java, например com.example.kitkatvpn.';
  }
  const trimmed = pkg.trim();
  if (trimmed.length > 255 || !/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(trimmed)) {
    return 'Имя пакета должно быть в формате Java, например com.example.kitkatvpn (строчные латинские буквы, цифры, точка).';
  }
  if (trimmed.split('.').some((part) => JAVA_KEYWORDS.has(part))) {
    return 'Компоненты имени пакета не должны совпадать с зарезервированными словами Java.';
  }
  return null;
}

export function validateIpv4(ip: string): boolean {
  if (typeof ip !== 'string') return false;
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255);
}

export function validateBuildConfig(config: AndroidBuildConfig): string[] {
  const errors: string[] = [];
  if (
    typeof config.appName !== 'string' ||
    !config.appName.trim() ||
    config.appName.length > 80 ||
    /[\r\n\u0000-\u001f\u007f]/.test(config.appName)
  ) {
    errors.push('Название приложения должно занимать 1–80 символов без управляющих знаков и переносов строк.');
  }
  const packageError = validatePackageName(config.packageName);
  if (packageError) errors.push(packageError);
  if (
    typeof config.versionName !== 'string' ||
    !config.versionName.trim() ||
    config.versionName.length > 64 ||
    /[\u0000-\u001f\u007f]/.test(config.versionName)
  ) {
    errors.push('Версия приложения должна занимать 1–64 символа без управляющих знаков и переносов строк.');
  }
  if (!Number.isInteger(config.versionCode) || config.versionCode < 1 || config.versionCode > 2_100_000_000) {
    errors.push('Код версии должен быть целым числом от 1 до 2100000000.');
  }
  if (!validateIpv4(config.defaultDnsPrimary)) {
    errors.push('Основной DNS должен быть корректным IPv4-адресом.');
  }
  if (!validateIpv4(config.defaultDnsSecondary)) {
    errors.push('Резервный DNS должен быть корректным IPv4-адресом.');
  }
  if (!Number.isInteger(config.defaultMtu) || config.defaultMtu < 576 || config.defaultMtu > 1500) {
    errors.push('MTU должен быть целым числом от 576 до 1500 байт.');
  }
  if (!['armeabi-v7a', 'x86', 'both'].includes(config.targetAbi)) {
    errors.push('Выберите поддерживаемую архитектуру ABI.');
  }
  if (config.targetSdkVersion !== 19 && config.targetSdkVersion !== 28) {
    errors.push('Выберите targetSdkVersion 19 или 28.');
  }
  return errors;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function escapeJavaString(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

function escapeGroovyString(str: string): string {
  return str
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\$/g, '\\$')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}

function getAbiFiltersGroovy(abi: AndroidBuildConfig['targetAbi']): string {
  if (abi === 'both') return "'armeabi-v7a', 'x86'";
  return `'${abi}'`;
}

export function generateAndroidProject(
  config: AndroidBuildConfig,
  profiles: VpnProfile[],
): GeneratedFile[] {
  const pkg = validatePackageName(config.packageName) ? 'com.kitkatvpn.client' : config.packageName.trim();
  const pkgPath = pkg.replace(/\./g, '/');
  const javaRoot = `app/src/main/java/${pkgPath}`;
  // The generated app is specifically for KitKat. Do not let stale browser storage
  // silently raise minSdk above API 19 or set a target that cannot run on KitKat.
  const minSdkVersion = 19;
  const targetSdkVersion = config.targetSdkVersion === 28 ? 28 : 19;
  const compileSdkVersion = 29;
  // Xray's published Android build targets do not cover this project's 32-bit API 19 ABIs.
  // Force it off even for stale or hand-authored configs; parsing a profile is not runtime support.
  const includeProtocols = { ...config.includeProtocols, xray: false };
  const files: GeneratedFile[] = [];

  // 1. Gradle & project config
  files.push({
    path: 'settings.gradle',
    category: 'config',
    language: 'groovy',
    description: 'Корневые настройки модулей Gradle.',
    content: `rootProject.name = "${escapeGroovyString(config.appName.replace(/\s+/g, '') || 'KitKatVPN')}"
include ':app'
`,
  });

  files.push({
    path: 'gradle.properties',
    category: 'config',
    language: 'properties',
    description: 'Параметры сборки (без AndroidX, нативный API 19 стек).',
    content: `org.gradle.jvmargs=-Xmx1536m -Dfile.encoding=UTF-8
android.useAndroidX=false
android.enableJetifier=false
`,
  });

  files.push({
    path: 'build.gradle',
    category: 'config',
    language: 'groovy',
    description: 'Корневой build.gradle с AGP 4.2.2, полностью совместимым с API 19 (Android 4.4.4).',
    content: `buildscript {
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        // AGP 4.2.2 поддерживает minSdkVersion 19 (Android 4.4.4 KitKat) и MultiDex для Dalvik
        classpath 'com.android.tools.build:gradle:4.2.2'
    }
}

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

task clean(type: Delete) {
    delete rootProject.buildDir
}
`,
  });

  files.push({
    path: 'gradle/wrapper/gradle-wrapper.properties',
    category: 'config',
    language: 'properties',
    description: 'Фиксированная версия Gradle 6.7.1 для AGP 4.2.2.',
    content: `distributionBase=GRADLE_USER_HOME
distributionPath=wrapper/dists
distributionUrl=https\\://services.gradle.org/distributions/gradle-6.7.1-bin.zip
zipStoreBase=GRADLE_USER_HOME
zipStorePath=wrapper/dists
`,
  });

  files.push({
    path: 'app/build.gradle',
    category: 'config',
    language: 'groovy',
    description: 'Конфигурация APK: Java 7 (Dalvik KitKat), MultiDex, ABI-фильтры и упаковка нативных бинарников.',
    content: `apply plugin: 'com.android.application'

android {
    compileSdkVersion ${compileSdkVersion}

    defaultConfig {
        applicationId "${pkg}"
        minSdkVersion ${minSdkVersion}
        targetSdkVersion ${targetSdkVersion}
        versionCode ${config.versionCode}
        versionName "${escapeJavaString(config.versionName)}"
        multiDexEnabled true

        ndk {
            abiFilters ${getAbiFiltersGroovy(config.targetAbi)}
        }

        buildConfigField "String", "DEFAULT_DNS_PRIMARY", "\\"${escapeJavaString(config.defaultDnsPrimary)}\\""
        buildConfigField "String", "DEFAULT_DNS_SECONDARY", "\\"${escapeJavaString(config.defaultDnsSecondary)}\\""
        buildConfigField "int", "DEFAULT_MTU", "${config.defaultMtu}"
        buildConfigField "boolean", "ENABLE_TLS12_PATCH", "${config.enableTls12Patch}"
        buildConfigField "boolean", "BUNDLE_MOZILLA_CA", "${config.bundleMozillaCa}"
        buildConfigField "boolean", "ENABLE_RECONNECT_BACKOFF", "${config.enableReconnectBackoff}"
        buildConfigField "boolean", "ENABLE_BOOT_AUTO_START", "${config.enableBootAutoStart}"
        buildConfigField "boolean", "INCLUDE_OPENVPN", "${config.includeProtocols.openvpn}"
        buildConfigField "boolean", "INCLUDE_TUN2SOCKS", "${config.includeProtocols.tun2socks}"
        buildConfigField "boolean", "INCLUDE_WIREGUARD", "${config.includeProtocols.wireguard}"
        buildConfigField "boolean", "INCLUDE_XRAY", "${includeProtocols.xray}"
    }

    // Java 1.7 гарантирует запуск на Dalvik (Android 4.4.4) без ошибок NoSuchMethodError
    compileOptions {
        sourceCompatibility JavaVersion.VERSION_1_7
        targetCompatibility JavaVersion.VERSION_1_7
    }

    buildTypes {
        debug {
            minifyEnabled false
            debuggable true
        }
        release {
            minifyEnabled true
            proguardFiles getDefaultProguardFile('proguard-android.txt'), 'proguard-rules.pro'
        }
    }

    // Важно для Android 4.4.4: извлекать .so/.bin в nativeLibraryDir с правами +x
    packagingOptions {
        jniLibs {
            useLegacyPackaging true
        }
    }

    sourceSets {
        main {
            jniLibs.srcDirs = ['src/main/jniLibs']
        }
    }

    lintOptions {
        abortOnError false
        checkReleaseBuilds false
    }
}

dependencies {
    implementation 'com.android.support:multidex:1.0.3'
}
`,
  });

  files.push({
    path: 'app/proguard-rules.pro',
    category: 'config',
    language: 'text',
    description: 'Правила ProGuard для сохранения классов VpnService, моделей профилей и JNI.',
    content: `-keep class ${pkg}.UniversalVpnService { *; }
-keep class ${pkg}.config.VpnProfile { *; }
-keep class hev.htproxy.TProxyService { *; }
-keep class ${pkg}.net.WireGuardNative { *; }
-keep class ${pkg}.receiver.BootReceiver { *; }
-keepattributes *Annotation*
`,
  });

  // 2. AndroidManifest.xml
  files.push({
    path: 'app/src/main/AndroidManifest.xml',
    category: 'res',
    language: 'xml',
    description: 'Манифест приложения с реальным сервисом android.net.VpnService и нужными разрешениями.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${pkg}">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />${
      config.enableBootAutoStart
        ? '\n    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />'
        : ''
    }

    <!-- Android 4.4.4 (API 19): extractNativeLibs=true обязателен для запуска бинарников из nativeLibraryDir -->
    <application
        android:name="android.support.multidex.MultiDexApplication"
        android:allowBackup="false"
        android:extractNativeLibs="true"
        android:label="@string/app_name"
        android:theme="@style/AppTheme">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:label="@string/app_name"
            android:launchMode="singleTop">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <!-- Перехват реальных VPN-ссылок и файлов .ovpn/.conf прямо из браузера и файловых менеджеров -->
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="ss" />
                <data android:scheme="vless" />
                <data android:scheme="trojan" />
                <data android:scheme="vmess" />
                <data android:scheme="socks5" />
                <data android:scheme="l2tp" />
            </intent-filter>
        </activity>

        <activity
            android:name=".ui.ProfileEditorActivity"
            android:label="@string/title_edit_profile"
            android:parentActivityName=".MainActivity" />

        <activity
            android:name=".ui.LogViewerActivity"
            android:label="@string/title_logs"
            android:parentActivityName=".MainActivity" />

        <service
            android:name=".UniversalVpnService"
            android:exported="true"
            android:permission="android.permission.BIND_VPN_SERVICE">
            <intent-filter>
                <action android:name="android.net.VpnService" />
            </intent-filter>
        </service>${
          config.enableBootAutoStart
            ? `

        <receiver
            android:name=".receiver.BootReceiver"
            android:enabled="true"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.BOOT_COMPLETED" />
            </intent-filter>
        </receiver>`
            : ''
        }
    </application>
</manifest>
`,
  });

  // 3. Java source files (API 19 / Java 7 strictly compatible)
  files.push({
    path: `${javaRoot}/config/VpnProfile.java`,
    category: 'java',
    language: 'java',
    description: 'Модель VPN-профиля с сериализацией в JSON для всех поддерживаемых протоколов.',
    content: `package ${pkg}.config;

import org.json.JSONException;
import org.json.JSONObject;

public class VpnProfile {
    public static final String PROTO_OPENVPN = "openvpn";
    public static final String PROTO_SHADOWSOCKS = "shadowsocks";
    public static final String PROTO_SOCKS5 = "socks5";
    public static final String PROTO_WIREGUARD = "wireguard";
    public static final String PROTO_VLESS = "vless";
    public static final String PROTO_TROJAN = "trojan";
    public static final String PROTO_VMESS = "vmess";
    public static final String PROTO_L2TP = "l2tp_ipsec";

    public String id;
    public String name;
    public String protocol;
    public String server;
    public int port;
    public String transport;
    public String cipher;
    public String username;
    public String password;
    public String uuid;
    public String sni;
    public boolean tls;
    public String security;
    public String publicKey;
    public String privateKey;
    public String presharedKey;
    public String shortId;
    public String flow;
    public String wsPath;
    public String address;
    public String allowedIps;
    public String dns;
    public int mtu;
    public String ipsecPsk;
    public String rawConfig;

    public VpnProfile() {
        this.transport = "udp";
        this.allowedIps = "0.0.0.0/0";
        this.mtu = 1280;
    }

    public String getSubtitle() {
        return protocol.toUpperCase() + " · " + server + ":" + port;
    }

    public JSONObject toJson() throws JSONException {
        JSONObject obj = new JSONObject();
        obj.put("id", safe(id));
        obj.put("name", safe(name));
        obj.put("protocol", safe(protocol));
        obj.put("server", safe(server));
        obj.put("port", port);
        obj.put("transport", safe(transport));
        obj.put("cipher", safe(cipher));
        obj.put("username", safe(username));
        obj.put("password", safe(password));
        obj.put("uuid", safe(uuid));
        obj.put("sni", safe(sni));
        obj.put("tls", tls);
        obj.put("security", safe(security));
        obj.put("publicKey", safe(publicKey));
        obj.put("privateKey", safe(privateKey));
        obj.put("presharedKey", safe(presharedKey));
        obj.put("shortId", safe(shortId));
        obj.put("flow", safe(flow));
        obj.put("wsPath", safe(wsPath));
        obj.put("address", safe(address));
        obj.put("allowedIps", safe(allowedIps));
        obj.put("dns", safe(dns));
        obj.put("mtu", mtu);
        obj.put("ipsecPsk", safe(ipsecPsk));
        obj.put("rawConfig", safe(rawConfig));
        return obj;
    }

    public static VpnProfile fromJson(JSONObject obj) {
        VpnProfile p = new VpnProfile();
        p.id = obj.optString("id", "p_" + System.currentTimeMillis());
        p.name = obj.optString("name", "VPN");
        p.protocol = obj.optString("protocol", PROTO_OPENVPN);
        p.server = obj.optString("server", "");
        p.port = obj.optInt("port", 1194);
        p.transport = obj.optString("transport", "udp");
        p.cipher = obj.optString("cipher", "");
        p.username = obj.optString("username", "");
        p.password = obj.optString("password", "");
        p.uuid = obj.optString("uuid", "");
        p.sni = obj.optString("sni", "");
        p.tls = obj.optBoolean("tls", false);
        p.security = obj.optString("security", "none");
        p.publicKey = obj.optString("publicKey", "");
        p.privateKey = obj.optString("privateKey", "");
        p.presharedKey = obj.optString("presharedKey", "");
        p.shortId = obj.optString("shortId", "");
        p.flow = obj.optString("flow", "");
        p.wsPath = obj.optString("wsPath", "");
        p.address = obj.optString("address", "10.8.0.2/32");
        p.allowedIps = obj.optString("allowedIps", "0.0.0.0/0");
        p.dns = obj.optString("dns", "");
        p.mtu = obj.optInt("mtu", 1280);
        p.ipsecPsk = obj.optString("ipsecPsk", "");
        p.rawConfig = obj.optString("rawConfig", "");
        return p;
    }

    private static String safe(String s) {
        return s == null ? "" : s;
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/config/SecretCipher.java`,
    category: 'java',
    language: 'java',
    description: 'Шифрование учётных данных через AndroidKeyStore (KeyPairGeneratorSpec — API 18/19).',
    content: `package ${pkg}.config;

import android.content.Context;
import android.security.KeyPairGeneratorSpec;
import android.util.Base64;

import java.math.BigInteger;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Calendar;

import javax.crypto.Cipher;
import javax.crypto.spec.IvParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import javax.security.auth.x500.X500Principal;

/**
 * Hybrid encryption compatible with Android 4.4.4: RSA in AndroidKeyStore wraps a
 * random AES key, so arbitrarily long OpenVPN/WireGuard configs are never RSA-encrypted directly.
 * Legacy RSA-only values written by older generated apps are still readable.
 */
public class SecretCipher {
    private static final String KEY_ALIAS = "kitkat_vpn_profiles_key";
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String RSA_TRANSFORMATION = "RSA/ECB/PKCS1Padding";
    private static final String AES_TRANSFORMATION = "AES/CBC/PKCS5Padding";
    private static final String PREFIX = "enc:v1:";

    public static void ensureKey(Context context) throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) return;

        Calendar start = Calendar.getInstance();
        start.set(1970, Calendar.JANUARY, 1, 0, 0, 0);
        Calendar end = Calendar.getInstance();
        end.set(2100, Calendar.DECEMBER, 31, 23, 59, 59);
        KeyPairGeneratorSpec spec = new KeyPairGeneratorSpec.Builder(context)
                .setAlias(KEY_ALIAS)
                .setSubject(new X500Principal("CN=KitKatVpnClient"))
                .setSerialNumber(BigInteger.ONE)
                .setStartDate(start.getTime())
                .setEndDate(end.getTime())
                .build();

        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA", KEYSTORE_PROVIDER);
        generator.initialize(spec);
        generator.generateKeyPair();
    }

    public static String encrypt(Context context, String plain) {
        if (plain == null || plain.length() == 0) return "";
        try {
            ensureKey(context);
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            KeyStore.PrivateKeyEntry entry = (KeyStore.PrivateKeyEntry) ks.getEntry(KEY_ALIAS, null);

            byte[] aesKey = new byte[32];
            byte[] iv = new byte[16];
            SecureRandom random = new SecureRandom();
            random.nextBytes(aesKey);
            random.nextBytes(iv);

            Cipher aes = Cipher.getInstance(AES_TRANSFORMATION);
            aes.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(aesKey, "AES"), new IvParameterSpec(iv));
            byte[] ciphertext = aes.doFinal(plain.getBytes("UTF-8"));

            Cipher rsa = Cipher.getInstance(RSA_TRANSFORMATION);
            rsa.init(Cipher.ENCRYPT_MODE, entry.getCertificate().getPublicKey());
            byte[] wrappedKey = rsa.doFinal(aesKey);
            return PREFIX
                    + Base64.encodeToString(wrappedKey, Base64.NO_WRAP) + ":"
                    + Base64.encodeToString(iv, Base64.NO_WRAP) + ":"
                    + Base64.encodeToString(ciphertext, Base64.NO_WRAP);
        } catch (Exception e) {
            // Preserve availability on devices with a broken KeyStore; callers can still import the profile.
            return plain;
        }
    }

    public static String decrypt(Context context, String encoded) {
        if (encoded == null || encoded.length() == 0) return "";
        try {
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            if (!ks.containsAlias(KEY_ALIAS)) return encoded;
            KeyStore.PrivateKeyEntry entry = (KeyStore.PrivateKeyEntry) ks.getEntry(KEY_ALIAS, null);

            if (encoded.startsWith(PREFIX)) {
                String[] parts = encoded.substring(PREFIX.length()).split(":", 3);
                if (parts.length != 3) return encoded;
                Cipher rsa = Cipher.getInstance(RSA_TRANSFORMATION);
                rsa.init(Cipher.DECRYPT_MODE, entry.getPrivateKey());
                byte[] aesKey = rsa.doFinal(Base64.decode(parts[0], Base64.NO_WRAP));
                byte[] iv = Base64.decode(parts[1], Base64.NO_WRAP);
                byte[] ciphertext = Base64.decode(parts[2], Base64.NO_WRAP);
                Cipher aes = Cipher.getInstance(AES_TRANSFORMATION);
                aes.init(Cipher.DECRYPT_MODE, new SecretKeySpec(aesKey, "AES"), new IvParameterSpec(iv));
                return new String(aes.doFinal(ciphertext), "UTF-8");
            }

            // Backward compatibility with the old RSA-only password format.
            Cipher legacy = Cipher.getInstance(RSA_TRANSFORMATION);
            legacy.init(Cipher.DECRYPT_MODE, entry.getPrivateKey());
            return new String(legacy.doFinal(Base64.decode(encoded, Base64.NO_WRAP)), "UTF-8");
        } catch (Exception e) {
            return encoded;
        }
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/config/ProfileRepository.java`,
    category: 'java',
    language: 'java',
    description: 'Постоянное хранилище профилей в SharedPreferences с автозагрузкой из assets/profiles.',
    content: `package ${pkg}.config;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;

import ${pkg}.BuildConfig;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;

public class ProfileRepository {
    private static final String PREFS_NAME = "kitkat_vpn_profiles";
    private static final String KEY_LIST = "profiles_json";
    private static final String KEY_ACTIVE_ID = "active_profile_id";
    private static final String KEY_AUTO_CONNECT = "auto_connect_boot";
    private static final String KEY_SEEDED = "assets_seeded_v1";

    private final Context context;
    private final SharedPreferences prefs;

    public ProfileRepository(Context context) {
        this.context = context.getApplicationContext();
        this.prefs = this.context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        seedFromAssetsIfNeeded();
    }

    private void seedFromAssetsIfNeeded() {
        if (prefs.getBoolean(KEY_SEEDED, false)) {
            return;
        }
        try {
            AssetManager am = context.getAssets();
            InputStream is = am.open("profiles/index.json");
            String text = readStream(is);
            is.close();
            JSONArray arr = new JSONArray(text);
            List<VpnProfile> list = new ArrayList<VpnProfile>();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.getJSONObject(i);
                VpnProfile p = VpnProfile.fromJson(obj);
                list.add(p);
            }
            saveAll(list);
            if (!list.isEmpty()) {
                setActiveProfileId(list.get(0).id);
            }
        } catch (Exception ignored) {
            // assets/profiles/index.json может отсутствовать в пустом проекте
        } finally {
            prefs.edit().putBoolean(KEY_SEEDED, true).apply();
        }
    }

    public List<VpnProfile> getAll() {
        List<VpnProfile> result = new ArrayList<VpnProfile>();
        String raw = prefs.getString(KEY_LIST, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                VpnProfile p = VpnProfile.fromJson(arr.getJSONObject(i));
                decryptSecrets(p);
                result.add(p);
            }
        } catch (Exception ignored) {
        }
        return result;
    }

    private void decryptSecrets(VpnProfile profile) {
        profile.password = SecretCipher.decrypt(context, profile.password);
        profile.privateKey = SecretCipher.decrypt(context, profile.privateKey);
        profile.presharedKey = SecretCipher.decrypt(context, profile.presharedKey);
        profile.ipsecPsk = SecretCipher.decrypt(context, profile.ipsecPsk);
        profile.rawConfig = SecretCipher.decrypt(context, profile.rawConfig);
    }

    public VpnProfile getById(String id) {
        if (id == null) return null;
        for (VpnProfile p : getAll()) {
            if (id.equals(p.id)) return p;
        }
        return null;
    }

    public void upsert(VpnProfile profile) {
        List<VpnProfile> all = getAll();
        boolean replaced = false;
        for (int i = 0; i < all.size(); i++) {
            if (all.get(i).id.equals(profile.id)) {
                all.set(i, profile);
                replaced = true;
                break;
            }
        }
        if (!replaced) {
            all.add(0, profile);
        }
        saveAll(all);
    }

    public void delete(String id) {
        List<VpnProfile> all = getAll();
        List<VpnProfile> kept = new ArrayList<VpnProfile>();
        for (VpnProfile p : all) {
            if (!p.id.equals(id)) kept.add(p);
        }
        saveAll(kept);
        if (id.equals(getActiveProfileId())) {
            setActiveProfileId(kept.isEmpty() ? null : kept.get(0).id);
        }
    }

    private void saveAll(List<VpnProfile> profiles) {
        JSONArray arr = new JSONArray();
        for (VpnProfile p : profiles) {
            try {
                JSONObject json = p.toJson();
                json.put("password", SecretCipher.encrypt(context, p.password));
                json.put("privateKey", SecretCipher.encrypt(context, p.privateKey));
                json.put("presharedKey", SecretCipher.encrypt(context, p.presharedKey));
                json.put("ipsecPsk", SecretCipher.encrypt(context, p.ipsecPsk));
                json.put("rawConfig", SecretCipher.encrypt(context, p.rawConfig));
                arr.put(json);
            } catch (Exception ignored) {
            }
        }
        prefs.edit().putString(KEY_LIST, arr.toString()).apply();
    }

    public String getActiveProfileId() {
        return prefs.getString(KEY_ACTIVE_ID, null);
    }

    public void setActiveProfileId(String id) {
        prefs.edit().putString(KEY_ACTIVE_ID, id).apply();
    }

    public boolean isAutoConnectOnBoot() {
        return prefs.getBoolean(KEY_AUTO_CONNECT, BuildConfig.ENABLE_BOOT_AUTO_START);
    }

    public void setAutoConnectOnBoot(boolean enabled) {
        prefs.edit().putBoolean(KEY_AUTO_CONNECT, enabled).apply();
    }

    private static String readStream(InputStream is) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = is.read(buf)) != -1) {
            out.write(buf, 0, n);
        }
        return out.toString("UTF-8");
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/parser/ConfigParser.java`,
    category: 'java',
    language: 'java',
    description: 'Реальный парсер .ovpn, WireGuard .conf, ss://, socks5://, vless://, trojan://, vmess:// прямо на устройстве.',
    content: `package ${pkg}.parser;

import android.net.Uri;
import android.util.Base64;

import ${pkg}.config.VpnProfile;

import org.json.JSONObject;

public class ConfigParser {

    private static String newId() {
        return "p_" + System.currentTimeMillis() + "_" + Integer.toHexString((int) (Math.random() * Integer.MAX_VALUE));
    }

    public static VpnProfile parse(String rawInput, String customName) throws Exception {
        if (rawInput == null || rawInput.trim().length() == 0) {
            throw new IllegalArgumentException("Пустая конфигурация VPN.");
        }
        String input = rawInput.trim();
        if (input.startsWith("ss://")) {
            return parseShadowsocks(input, customName);
        }
        if (input.startsWith("vless://")) {
            return parseVless(input, customName);
        }
        if (input.startsWith("trojan://")) {
            return parseTrojan(input, customName);
        }
        if (input.startsWith("vmess://")) {
            return parseVmess(input, customName);
        }
        if (input.startsWith("socks5://") || input.startsWith("socks://")) {
            return parseSocks5(input, customName);
        }
        if (input.startsWith("l2tp://") || input.toLowerCase().contains("l2tp/ipsec psk")) {
            return parseL2tp(input, customName);
        }
        if (input.contains("[Interface]") && input.contains("[Peer]")) {
            return parseWireGuard(input, customName);
        }
        if (input.contains("remote ") || input.contains("dev tun")) {
            return parseOpenVpn(input, customName);
        }
        throw new IllegalArgumentException("Формат не распознан. Поддерживаются .ovpn, WireGuard .conf, ss://, vless://, trojan://, vmess://, socks5:// и L2TP/IPsec PSK.");
    }

    private static VpnProfile parseShadowsocks(String uri, String customName) throws Exception {
        String body = uri.substring(5);
        String tag = "";
        int hash = body.indexOf('#');
        if (hash >= 0) {
            tag = Uri.decode(body.substring(hash + 1));
            body = body.substring(0, hash);
        }
        int q = body.indexOf('?');
        if (q >= 0) body = body.substring(0, q);

        String userPart;
        String hostPart;
        int at = body.lastIndexOf('@');
        if (at >= 0) {
            userPart = body.substring(0, at);
            if (!userPart.contains(":")) {
                userPart = decodeB64(userPart);
            }
            hostPart = body.substring(at + 1);
        } else {
            String decoded = decodeB64(body);
            int dAt = decoded.lastIndexOf('@');
            if (dAt < 0) throw new IllegalArgumentException("Неверный URI Shadowsocks");
            userPart = decoded.substring(0, dAt);
            hostPart = decoded.substring(dAt + 1);
        }

        int colon = userPart.indexOf(':');
        if (colon < 0) throw new IllegalArgumentException("Отсутствует шифр/пароль Shadowsocks");
        String[] hp = splitHostPort(hostPart);

        VpnProfile p = new VpnProfile();
        p.id = newId();
        p.protocol = VpnProfile.PROTO_SHADOWSOCKS;
        p.cipher = userPart.substring(0, colon);
        p.password = userPart.substring(colon + 1);
        p.server = hp[0];
        p.port = Integer.parseInt(hp[1]);
        p.transport = "tcp";
        p.name = pickName(customName, tag, "SS " + p.server);
        p.rawConfig = uri;
        return p;
    }

    private static VpnProfile parseSocks5(String uri, String customName) {
        Uri parsed = Uri.parse(uri.replaceFirst("^socks://", "socks5://"));
        VpnProfile p = new VpnProfile();
        p.id = newId();
        p.protocol = VpnProfile.PROTO_SOCKS5;
        p.server = parsed.getHost();
        p.port = parsed.getPort() > 0 ? parsed.getPort() : 1080;
        String userInfo = parsed.getUserInfo();
        if (userInfo != null && userInfo.contains(":")) {
            int idx = userInfo.indexOf(':');
            p.username = Uri.decode(userInfo.substring(0, idx));
            p.password = Uri.decode(userInfo.substring(idx + 1));
        }
        p.transport = "tcp";
        p.name = pickName(customName, parsed.getFragment(), "SOCKS5 " + p.server);
        p.rawConfig = uri;
        return p;
    }

    private static VpnProfile parseVless(String uri, String customName) {
        Uri parsed = Uri.parse(uri);
        VpnProfile p = new VpnProfile();
        p.id = newId();
        p.protocol = VpnProfile.PROTO_VLESS;
        p.server = parsed.getHost();
        p.port = parsed.getPort() > 0 ? parsed.getPort() : 443;
        p.uuid = parsed.getUserInfo();
        String type = parsed.getQueryParameter("type");
        p.transport = (type == null || type.length() == 0) ? "tcp" : type;
        String sec = parsed.getQueryParameter("security");
        p.security = (sec == null || sec.length() == 0) ? "none" : sec;
        p.tls = "tls".equals(p.security) || "reality".equals(p.security);
        p.sni = parsed.getQueryParameter("sni");
        p.wsPath = parsed.getQueryParameter("path");
        p.publicKey = parsed.getQueryParameter("pbk");
        p.shortId = parsed.getQueryParameter("sid");
        p.flow = parsed.getQueryParameter("flow");
        p.name = pickName(customName, parsed.getFragment(), "VLESS " + p.server);
        p.rawConfig = uri;
        return p;
    }

    private static VpnProfile parseTrojan(String uri, String customName) {
        Uri parsed = Uri.parse(uri);
        VpnProfile p = new VpnProfile();
        p.id = newId();
        p.protocol = VpnProfile.PROTO_TROJAN;
        p.server = parsed.getHost();
        p.port = parsed.getPort() > 0 ? parsed.getPort() : 443;
        p.password = parsed.getUserInfo();
        String type = parsed.getQueryParameter("type");
        p.transport = (type == null || type.length() == 0) ? "tcp" : type;
        p.security = "tls";
        p.tls = true;
        p.sni = parsed.getQueryParameter("sni");
        p.wsPath = parsed.getQueryParameter("path");
        p.name = pickName(customName, parsed.getFragment(), "Trojan " + p.server);
        p.rawConfig = uri;
        return p;
    }

    private static VpnProfile parseVmess(String uri, String customName) throws Exception {
        String jsonStr = decodeB64(uri.substring(8).trim());
        JSONObject obj = new JSONObject(jsonStr);
        VpnProfile p = new VpnProfile();
        p.id = newId();
        p.protocol = VpnProfile.PROTO_VMESS;
        p.server = obj.optString("add");
        p.port = obj.optInt("port", 443);
        p.uuid = obj.optString("id");
        p.transport = obj.optString("net", "tcp");
        p.tls = "tls".equalsIgnoreCase(obj.optString("tls"));
        p.security = obj.optString("scy", "auto");
        p.sni = obj.optString("sni", obj.optString("host", p.server));
        p.wsPath = obj.optString("path", "/");
        p.name = pickName(customName, obj.optString("ps"), "VMess " + p.server);
        p.rawConfig = uri;
        return p;
    }

    private static VpnProfile parseL2tp(String input, String customName) {
        VpnProfile p = new VpnProfile();
        p.id = newId();
        p.protocol = VpnProfile.PROTO_L2TP;
        p.transport = "ipsec";
        p.port = 1701;
        String tag = null;

        if (input.startsWith("l2tp://")) {
            Uri uri = Uri.parse(input);
            p.server = uri.getHost();
            p.ipsecPsk = uri.getQueryParameter("psk");
            if (p.ipsecPsk == null) p.ipsecPsk = uri.getQueryParameter("ipsec_psk");
            p.username = uri.getQueryParameter("username");
            if (p.username == null) p.username = uri.getQueryParameter("user");
            p.password = uri.getQueryParameter("password");
            tag = uri.getFragment();
        } else {
            for (String raw : input.split("\\r?\\n")) {
                String line = raw.trim();
                int eq = line.indexOf('=');
                if (eq <= 0) continue;
                String key = line.substring(0, eq).trim().toLowerCase();
                String value = line.substring(eq + 1).trim();
                if ("server".equals(key) || "remote".equals(key)) p.server = value;
                else if ("psk".equals(key) || "ipsecpsk".equals(key)) p.ipsecPsk = value;
                else if ("user".equals(key) || "username".equals(key)) p.username = value;
                else if ("password".equals(key) || "pass".equals(key)) p.password = value;
            }
        }
        if (p.server == null || p.server.length() == 0) {
            throw new IllegalArgumentException("В L2TP-профиле не указан server.");
        }
        if (p.ipsecPsk == null || p.ipsecPsk.length() == 0) {
            throw new IllegalArgumentException("В L2TP-профиле не указан IPsec PSK.");
        }
        p.name = pickName(customName, tag, "L2TP " + p.server);
        p.rawConfig = input;
        return p;
    }

    private static VpnProfile parseWireGuard(String conf, String customName) {
        VpnProfile p = new VpnProfile();
        p.id = newId();
        p.protocol = VpnProfile.PROTO_WIREGUARD;
        p.transport = "udp";
        String section = "";
        for (String raw : conf.split("\\r?\\n")) {
            String line = raw.trim();
            if (line.length() == 0 || line.startsWith("#")) continue;
            if (line.startsWith("[") && line.endsWith("]")) {
                section = line.substring(1, line.length() - 1).toLowerCase();
                continue;
            }
            int eq = line.indexOf('=');
            if (eq < 0) continue;
            String k = line.substring(0, eq).trim().toLowerCase();
            String v = line.substring(eq + 1).trim();
            if ("interface".equals(section)) {
                if ("privatekey".equals(k)) p.privateKey = v;
                else if ("address".equals(k)) p.address = v;
                else if ("dns".equals(k)) p.dns = v;
                else if ("mtu".equals(k)) p.mtu = parseIntSafe(v, 1280);
            } else if ("peer".equals(section)) {
                if ("publickey".equals(k)) p.publicKey = v;
                else if ("presharedkey".equals(k)) p.presharedKey = v;
                else if ("allowedips".equals(k)) p.allowedIps = v;
                else if ("endpoint".equals(k)) {
                    String[] hp = splitHostPort(v);
                    p.server = hp[0];
                    p.port = parseIntSafe(hp[1], 51820);
                }
            }
        }
        p.name = pickName(customName, null, "WireGuard " + p.server);
        p.rawConfig = conf;
        return p;
    }

    private static VpnProfile parseOpenVpn(String conf, String customName) {
        VpnProfile p = new VpnProfile();
        p.id = newId();
        p.protocol = VpnProfile.PROTO_OPENVPN;
        p.transport = "udp";
        p.port = 1194;
        for (String raw : conf.split("\\r?\\n")) {
            String line = raw.trim();
            if (line.length() == 0 || line.startsWith("#") || line.startsWith(";")) continue;
            String[] parts = line.split("\\\\s+");
            String key = parts[0].toLowerCase();
            if ("remote".equals(key) && parts.length >= 2) {
                p.server = parts[1];
                if (parts.length >= 3) p.port = parseIntSafe(parts[2], 1194);
                if (parts.length >= 4 && parts[3].toLowerCase().contains("tcp")) p.transport = "tcp";
            } else if ("proto".equals(key) && parts.length >= 2) {
                p.transport = parts[1].toLowerCase().contains("tcp") ? "tcp" : "udp";
            } else if (("cipher".equals(key) || "data-ciphers".equals(key)) && parts.length >= 2) {
                p.cipher = parts[1];
            } else if ("tun-mtu".equals(key) && parts.length >= 2) {
                p.mtu = parseIntSafe(parts[1], 1280);
            }
        }
        p.name = pickName(customName, null, "OpenVPN " + p.server);
        p.rawConfig = conf;
        return p;
    }

    private static String[] splitHostPort(String hp) {
        int lastColon = hp.lastIndexOf(':');
        if (lastColon < 0) return new String[]{hp, "0"};
        return new String[]{hp.substring(0, lastColon).replace("[", "").replace("]", ""), hp.substring(lastColon + 1)};
    }

    private static String decodeB64(String raw) throws Exception {
        String norm = raw.replace('-', '+').replace('_', '/');
        while (norm.length() % 4 != 0) norm += "=";
        return new String(Base64.decode(norm, Base64.DEFAULT), "UTF-8");
    }

    private static int parseIntSafe(String s, int fallback) {
        try {
            return Integer.parseInt(s.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    private static String pickName(String custom, String fromUri, String fallback) {
        if (custom != null && custom.trim().length() > 0) return custom.trim();
        if (fromUri != null && fromUri.trim().length() > 0) return fromUri.trim();
        return fallback;
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/net/LogStore.java`,
    category: 'java',
    language: 'java',
    description: 'Кольцевой буфер реальных логов туннеля и VpnService с отправкой обновлений в UI.',
    content: `package ${pkg}.net;

import android.content.Context;
import android.content.Intent;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class LogStore {
    public static final String ACTION_LOG_UPDATED = "${pkg}.LOG_UPDATED";
    private static final int MAX_LINES = 500;
    private static final List<String> LINES = new ArrayList<String>();
    private static final SimpleDateFormat FMT = new SimpleDateFormat("HH:mm:ss", Locale.US);

    public static synchronized void append(Context context, String tag, String message) {
        String line = "[" + FMT.format(new Date()) + "] [" + tag + "] " + message;
        if (LINES.size() >= MAX_LINES) {
            LINES.remove(0);
        }
        LINES.add(line);
        if (context != null) {
            Intent intent = new Intent(ACTION_LOG_UPDATED);
            intent.putExtra("line", line);
            context.sendBroadcast(intent);
        }
    }

    public static synchronized String dump() {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < LINES.size(); i++) {
            sb.append(LINES.get(i)).append('\\n');
        }
        return sb.toString();
    }

    public static synchronized void clear() {
        LINES.clear();
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/net/NativeBinaryManager.java`,
    category: 'java',
    language: 'java',
    description: 'Поиск и проверка исполняемых бинарников в nativeLibraryDir (обход ограничений noexec на Android 4.4.4).',
    content: `package ${pkg}.net;

import android.content.Context;
import android.content.res.AssetManager;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

public class NativeBinaryManager {
    public static final String BIN_XRAY = "libxray.so";

    private final Context context;

    public NativeBinaryManager(Context context) {
        this.context = context.getApplicationContext();
    }

    /**
     * На Android 4.4.4 бинарники, упакованные как jniLibs/<abi>/lib*.so,
     * автоматически извлекаются PackageManager в nativeLibraryDir с правами rwxr-xr-x.
     */
    public File getBinary(String libName) {
        String nativeDir = context.getApplicationInfo().nativeLibraryDir;
        return new File(nativeDir, libName);
    }

    public boolean isAvailable(String libName) {
        File bin = getBinary(libName);
        return bin.exists() && bin.canExecute();
    }

    public File ensureCaBundleExtracted() {
        File target = new File(context.getFilesDir(), "cacert.pem");
        if (target.exists() && target.length() > 1024) {
            return target;
        }
        InputStream in = null;
        FileOutputStream out = null;
        try {
            AssetManager am = context.getAssets();
            in = am.open("cacert.pem");
            out = new FileOutputStream(target);
            byte[] buf = new byte[8192];
            int len;
            while ((len = in.read(buf)) != -1) {
                out.write(buf, 0, len);
            }
            out.flush();
            LogStore.append(context, "CA", "Извлечён актуальный корневой бандл cacert.pem");
            return target;
        } catch (Exception e) {
            LogStore.append(context, "CA", "cacert.pem не найден в assets: " + e.getMessage());
            return null;
        } finally {
            try { if (in != null) in.close(); } catch (Exception ignored) {}
            try { if (out != null) out.close(); } catch (Exception ignored) {}
        }
    }
}
`,
  });

  files.push({
    path: 'app/src/main/java/hev/htproxy/TProxyService.java',
    category: 'java',
    language: 'java',
    description: 'Совпадающий с upstream HEV JNI-класс hev.htproxy.TProxyService; нативная библиотека регистрирует методы именно для этого полного имени.',
    content: `/* Copyright (c) 2022 hev. SPDX-License-Identifier: MIT */
package hev.htproxy;

/**
 * JNI API expected by hev-socks5-tunnel/src/hev-jni.c.
 * Keep this package, class name, static modifier and method signatures in sync with that library.
 */
public final class TProxyService {
    private static final boolean LOADED;

    static {
        boolean loaded;
        try {
            System.loadLibrary("hev-socks5-tunnel");
            loaded = true;
        } catch (UnsatisfiedLinkError error) {
            loaded = false;
        }
        LOADED = loaded;
    }

    private TProxyService() {
    }

    public static boolean isLoaded() {
        return LOADED;
    }

    public static native boolean TProxyStartService(String configPath, int tunFd);
    public static native boolean TProxyStopService();
    public static native boolean TProxyIsRunning();
    public static native long[] TProxyGetStats();
}
` ,
  });

  files.push({
    path: `${javaRoot}/net/WireGuardNative.java`,
    category: 'java',
    language: 'java',
    description: 'JNI API для upstream wireguard-android Go backend: Android TUN fd передаётся напрямую в wireguard-go, без ProcessBuilder и файлового UAPI-сокета.',
    content: `package ${pkg}.net;

/** JNI bindings generated by scripts/build-native.sh for the matching Go Android API. */
public final class WireGuardNative {
    private static final boolean LOADED;

    static {
        boolean loaded;
        try {
            System.loadLibrary("wg-go");
            loaded = true;
        } catch (UnsatisfiedLinkError error) {
            loaded = false;
        }
        LOADED = loaded;
    }

    private WireGuardNative() {
    }

    public static boolean isLoaded() {
        return LOADED;
    }

    public static native int wgTurnOn(String interfaceName, int tunFd, String settings);
    public static native void wgTurnOff(int handle);
    public static native int wgGetSocketV4(int handle);
    public static native int wgGetSocketV6(int handle);
    public static native String wgVersion();
}
`,
  });

  files.push({
    path: `${javaRoot}/net/SslCompatHelper.java`,
    category: 'java',
    language: 'java',
    description: 'Включение TLS 1.2 на Android 4.4.4 (OpenSSL 1.0.1e отключает его по умолчанию) и загрузка кастомного cacert.pem.',
    content: `package ${pkg}.net;

import android.content.Context;
import android.os.Build;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.Socket;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.util.Collection;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;

/**
 * В Android 4.4.4 (API 19) TLS 1.2 реализован в OpenSSL 1.0.1e, но ВЫКЛЮЧЕН по умолчанию.
 * Кроме того, корневой сертификат DST Root CA X3 истёк в 2021 году.
 * Этот класс включает TLS 1.2 и подключает свежий Mozilla cacert.pem.
 */
public class SslCompatHelper {

    public static void install(Context context) {
        try {
            TrustManagerFactory tmf = null;
            File caFile = new NativeBinaryManager(context).ensureCaBundleExtracted();
            if (caFile != null && caFile.exists()) {
                KeyStore keyStore = KeyStore.getInstance(KeyStore.getDefaultType());
                keyStore.load(null, null);
                CertificateFactory cf = CertificateFactory.getInstance("X.509");
                FileInputStream fis = new FileInputStream(caFile);
                Collection<? extends Certificate> certs = cf.generateCertificates(fis);
                fis.close();
                int idx = 0;
                for (Certificate cert : certs) {
                    keyStore.setCertificateEntry("ca_" + (idx++), cert);
                }
                tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
                tmf.init(keyStore);
            }

            SSLContext sslContext = SSLContext.getInstance("TLSv1.2");
            sslContext.init(null, tmf != null ? tmf.getTrustManagers() : null, null);
            SSLSocketFactory factory = new Tls12SocketFactory(sslContext.getSocketFactory());
            HttpsURLConnection.setDefaultSSLSocketFactory(factory);
            LogStore.append(context, "TLS", "TLS 1.2 активирован (Android API " + Build.VERSION.SDK_INT + ")");
        } catch (Exception e) {
            LogStore.append(context, "TLS", "Не удалось применить TLS 1.2 патч: " + e.getMessage());
        }
    }

    private static class Tls12SocketFactory extends SSLSocketFactory {
        private static final String[] PROTOCOLS = {"TLSv1.2", "TLSv1.1", "TLSv1"};
        private final SSLSocketFactory delegate;

        Tls12SocketFactory(SSLSocketFactory delegate) {
            this.delegate = delegate;
        }

        private Socket enableTls12(Socket s) {
            if (s instanceof SSLSocket) {
                ((SSLSocket) s).setEnabledProtocols(PROTOCOLS);
            }
            return s;
        }

        @Override public String[] getDefaultCipherSuites() { return delegate.getDefaultCipherSuites(); }
        @Override public String[] getSupportedCipherSuites() { return delegate.getSupportedCipherSuites(); }
        @Override public Socket createSocket(Socket s, String h, int p, boolean a) throws IOException { return enableTls12(delegate.createSocket(s, h, p, a)); }
        @Override public Socket createSocket(String h, int p) throws IOException { return enableTls12(delegate.createSocket(h, p)); }
        @Override public Socket createSocket(String h, int p, InetAddress lh, int lp) throws IOException { return enableTls12(delegate.createSocket(h, p, lh, lp)); }
        @Override public Socket createSocket(InetAddress h, int p) throws IOException { return enableTls12(delegate.createSocket(h, p)); }
        @Override public Socket createSocket(InetAddress a, int p, InetAddress la, int lp) throws IOException { return enableTls12(delegate.createSocket(a, p, la, lp)); }
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/TunnelEngine.java`,
    category: 'java',
    language: 'java',
    description: 'Диспетчер запуска реальных нативных процессов: OpenVPN, Shadowsocks, SOCKS5, WireGuard, Xray.',
    content: `package ${pkg};

import android.content.Context;
import android.net.VpnService;
import android.os.ParcelFileDescriptor;
import android.util.Base64;

import ${pkg}.config.VpnProfile;
import hev.htproxy.TProxyService;
import ${pkg}.net.LogStore;
import ${pkg}.net.NativeBinaryManager;
import ${pkg}.net.WireGuardNative;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class TunnelEngine {
    public static final int LOCAL_SOCKS_PORT = 10808;

    private final Context context;
    private final VpnService vpnService;
    private final NativeBinaryManager binManager;
    private final List<Process> processes = new ArrayList<Process>();
    private boolean hevRunning;
    private int wireGuardHandle = -1;

    public TunnelEngine(VpnService vpnService) {
        this.vpnService = vpnService;
        this.context = vpnService.getApplicationContext();
        this.binManager = new NativeBinaryManager(this.context);
    }

    public synchronized boolean start(
            VpnProfile profile,
            ParcelFileDescriptor tunFd,
            String tunIp,
            String dnsPrimary,
            String remoteAddress,
            int mtu
    ) throws Exception {
        stop();

        if (VpnProfile.PROTO_OPENVPN.equals(profile.protocol)) {
            return startOpenVpn(profile, remoteAddress);
        }
        if (VpnProfile.PROTO_WIREGUARD.equals(profile.protocol)) {
            return startWireGuardUserspace(profile, tunFd, remoteAddress);
        }
        if (VpnProfile.PROTO_SOCKS5.equals(profile.protocol)) {
            return startTun2Socks(tunFd, profile, remoteAddress, profile.port, true, tunIp, dnsPrimary, mtu);
        }
        if (VpnProfile.PROTO_SHADOWSOCKS.equals(profile.protocol)
                || VpnProfile.PROTO_VLESS.equals(profile.protocol)
                || VpnProfile.PROTO_TROJAN.equals(profile.protocol)
                || VpnProfile.PROTO_VMESS.equals(profile.protocol)) {
            if (!startXrayCore(profile, remoteAddress)) return false;
            if (!waitForLocalSocks()) {
                LogStore.append(context, "XRAY", "Локальный SOCKS-inbound не открыл порт " + LOCAL_SOCKS_PORT + ".");
                return false;
            }
            return startTun2Socks(tunFd, profile, "127.0.0.1", LOCAL_SOCKS_PORT, false, tunIp, dnsPrimary, mtu);
        }
        throw new IllegalArgumentException("Протокол не поддерживается встроенным движком: " + profile.protocol);
    }

    private boolean startOpenVpn(VpnProfile profile, String remoteAddress) {
        if (!BuildConfig.INCLUDE_OPENVPN) {
            LogStore.append(context, "OPENVPN", "OpenVPN отключён в параметрах сборки.");
            return false;
        }
        LogStore.append(context, "OPENVPN", "Подключение недоступно: в проекте нет OpenVPN Android adapter, который передаёт VpnService TUN fd и защищает UDP/TCP сокеты. Обычный CLI-бинарник для этого недостаточен.");
        return false;
    }

    private boolean startXrayCore(VpnProfile profile, String remoteAddress) throws Exception {
        if (!BuildConfig.INCLUDE_XRAY) {
            LogStore.append(context, "XRAY", "Xray отключён в параметрах сборки.");
            return false;
        }
        File bin = binManager.getBinary(NativeBinaryManager.BIN_XRAY);
        if (!bin.exists() || !bin.canExecute()) {
            LogStore.append(context, "XRAY", "Не найден или не исполняемый " + bin.getAbsolutePath() + ". Сначала выполните scripts/build-native.sh.");
            return false;
        }
        JSONObject cfg = buildXrayConfig(profile, remoteAddress);
        File conf = writeTempFile("active_xray.json", cfg.toString(2));
        File caFile = BuildConfig.BUNDLE_MOZILLA_CA ? binManager.ensureCaBundleExtracted() : null;
        spawn(new String[]{bin.getAbsolutePath(), "run", "-c", conf.getAbsolutePath()}, "XRAY", caFile);
        return true;
    }

    private boolean waitForLocalSocks() throws InterruptedException {
        long deadline = System.currentTimeMillis() + 5000;
        while (System.currentTimeMillis() < deadline) {
            Socket socket = new Socket();
            try {
                socket.connect(new InetSocketAddress("127.0.0.1", LOCAL_SOCKS_PORT), 250);
                return true;
            } catch (Exception ignored) {
                if (!processes.isEmpty()) {
                    try {
                        processes.get(processes.size() - 1).exitValue();
                        return false;
                    } catch (IllegalThreadStateException running) {
                    }
                }
                Thread.sleep(100);
            } finally {
                try { socket.close(); } catch (Exception ignored) {}
            }
        }
        return false;
    }

    private boolean startWireGuardUserspace(VpnProfile profile, ParcelFileDescriptor tunFd, String remoteAddress) throws Exception {
        if (!BuildConfig.INCLUDE_WIREGUARD) {
            LogStore.append(context, "WG", "WireGuard отключён в параметрах сборки.");
            return false;
        }
        if (profile.privateKey == null || profile.privateKey.length() == 0
                || profile.publicKey == null || profile.publicKey.length() == 0) {
            throw new IllegalArgumentException("В WireGuard-профиле отсутствует PrivateKey или Peer PublicKey.");
        }
        if (!WireGuardNative.isLoaded()) {
            LogStore.append(context, "WG", "Не загружена libwg-go.so или не совпадает JNI-регистрация WireGuardNative.");
            return false;
        }

        String uapiConfig = buildWireGuardUapiConfig(profile, remoteAddress);
        int detachedTunFd = tunFd.detachFd();
        int handle = WireGuardNative.wgTurnOn("wg0", detachedTunFd, uapiConfig);
        if (handle < 0) {
            LogStore.append(context, "WG", "wireguard-go отклонил конфигурацию или TUN fd (код " + handle + ").");
            return false;
        }
        wireGuardHandle = handle;

        int socketV4 = WireGuardNative.wgGetSocketV4(handle);
        int socketV6 = WireGuardNative.wgGetSocketV6(handle);
        boolean protectedSocket = false;
        if (socketV4 >= 0) {
            if (!vpnService.protect(socketV4)) {
                stopWireGuard();
                throw new IllegalStateException("VpnService.protect() не защитил WireGuard IPv4-сокет.");
            }
            protectedSocket = true;
        }
        if (socketV6 >= 0) {
            if (!vpnService.protect(socketV6)) {
                stopWireGuard();
                throw new IllegalStateException("VpnService.protect() не защитил WireGuard IPv6-сокет.");
            }
            protectedSocket = true;
        }
        if (!protectedSocket) {
            stopWireGuard();
            throw new IllegalStateException("wireguard-go не вернул UDP-сокеты для VpnService.protect().");
        }
        LogStore.append(context, "WG", "wireguard-go активирован через JNI (endpoint " + formatEndpoint(remoteAddress, profile.port) + ").");
        return true;
    }

    private String buildWireGuardUapiConfig(VpnProfile profile, String remoteAddress) throws Exception {
        StringBuilder config = new StringBuilder();
        config.append("private_key=").append(keyToHex(profile.privateKey)).append("\\n");
        config.append("listen_port=0\\n");
        config.append("replace_peers=true\\n");
        config.append("public_key=").append(keyToHex(profile.publicKey)).append("\\n");
        if (profile.presharedKey != null && profile.presharedKey.length() > 0) {
            config.append("preshared_key=").append(keyToHex(profile.presharedKey)).append("\\n");
        }
        config.append("endpoint=").append(formatEndpoint(remoteAddress, profile.port)).append("\\n");
        config.append("replace_allowed_ips=true\\n");
        String allowed = profile.allowedIps == null || profile.allowedIps.length() == 0 ? "0.0.0.0/0" : profile.allowedIps;
        for (String cidr : allowed.split(",")) {
            if (cidr.trim().length() > 0) config.append("allowed_ip=").append(cidr.trim()).append("\\n");
        }
        int keepalive = parseKeepalive(profile.rawConfig);
        if (keepalive > 0) config.append("persistent_keepalive_interval=").append(keepalive).append("\\n");
        config.append("\\n");
        return config.toString();
    }

    private void stopWireGuard() {
        if (wireGuardHandle >= 0) {
            try {
                WireGuardNative.wgTurnOff(wireGuardHandle);
            } catch (Throwable error) {
                LogStore.append(context, "WG", "Ошибка остановки wireguard-go: " + error.getMessage());
            }
            wireGuardHandle = -1;
        }
    }

    private String keyToHex(String key) {
        byte[] bytes = Base64.decode(key, Base64.DEFAULT);
        StringBuilder out = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) {
            out.append(String.format(java.util.Locale.US, "%02x", value & 0xff));
        }
        return out.toString();
    }

    private int parseKeepalive(String rawConfig) {
        if (rawConfig == null) return 0;
        for (String line : rawConfig.split("\\\\r?\\\\n")) {
            String trimmed = line.trim();
            if (trimmed.toLowerCase().startsWith("persistentkeepalive")) {
                int eq = trimmed.indexOf('=');
                if (eq >= 0) {
                    try { return Integer.parseInt(trimmed.substring(eq + 1).trim()); } catch (Exception ignored) {}
                }
            }
        }
        return 0;
    }

    private String formatEndpoint(String host, int port) {
        if (host != null && host.indexOf(':') >= 0 && !host.startsWith("[")) return "[" + host + "]:" + port;
        return host + ":" + port;
    }

    private boolean startTun2Socks(
            ParcelFileDescriptor tunFd,
            VpnProfile profile,
            String socksHost,
            int socksPort,
            boolean useProfileCredentials,
            String tunIp,
            String dnsPrimary,
            int mtu
    ) throws Exception {
        if (!BuildConfig.INCLUDE_TUN2SOCKS) {
            LogStore.append(context, "TUN2SOCKS", "HEV SOCKS5 tunnel отключён в параметрах сборки.");
            return false;
        }
        if (useProfileCredentials && ((profile.username == null || profile.username.length() == 0)
                != (profile.password == null || profile.password.length() == 0))) {
            throw new IllegalArgumentException("Для SOCKS5 необходимо указать и логин, и пароль либо оставить оба поля пустыми.");
        }

        StringBuilder yaml = new StringBuilder();
        yaml.append("tunnel:\\n")
                .append("  name: tun0\\n")
                .append("  mtu: ").append(mtu).append("\\n")
                .append("  ipv4: ").append(tunIp).append("\\n")
                .append("  ipv6: 'fd00::2'\\n")
                .append("  icmp: 'off'\\n")
                .append("socks5:\\n")
                .append("  address: ").append(yamlQuote(socksHost)).append("\\n")
                .append("  port: ").append(socksPort).append("\\n")
                .append("  udp: 'udp'\\n");
        if (useProfileCredentials && profile.username != null && profile.username.length() > 0) {
            yaml.append("  username: ").append(yamlQuote(profile.username)).append("\\n")
                    .append("  password: ").append(yamlQuote(profile.password)).append("\\n");
        }
        yaml.append("misc:\\n  log-level: 'warn'\\n");

        File config = writeTempFile("active_hev.yml", yaml.toString());
        stopHev();
        if (!TProxyService.isLoaded()) {
            LogStore.append(context, "HEV", "Не загружена libhev-socks5-tunnel.so или JNI-регистрация hev.htproxy.TProxyService.");
            return false;
        }
        LogStore.append(context, "HEV", "Запуск через " + socksHost + ":" + socksPort + " (DNS " + dnsPrimary + ").");
        if (!TProxyService.TProxyStartService(config.getAbsolutePath(), tunFd.getFd())) {
            LogStore.append(context, "HEV", "Нативная библиотека не смогла запустить туннель.");
            return false;
        }
        hevRunning = true;
        Thread.sleep(300);
        if (!TProxyService.TProxyIsRunning()) {
            stopHev();
            LogStore.append(context, "HEV", "Нативный туннель завершился сразу после запуска; проверьте конфиг и ABI.");
            return false;
        }
        return true;
    }

    private String yamlQuote(String value) {
        String safe = value == null ? "" : value.replace(String.valueOf((char) 13), "").replace(String.valueOf((char) 10), " ");
        return "'" + safe.replace("'", "''") + "'";
    }

    private JSONObject buildXrayConfig(VpnProfile profile, String remoteAddress) throws Exception {
        JSONObject inbound = new JSONObject();
        inbound.put("tag", "socks-in");
        inbound.put("port", LOCAL_SOCKS_PORT);
        inbound.put("listen", "127.0.0.1");
        inbound.put("protocol", "socks");
        JSONObject inSettings = new JSONObject();
        inSettings.put("auth", "noauth");
        inSettings.put("udp", true);
        inbound.put("settings", inSettings);

        JSONObject outbound = new JSONObject();
        JSONObject settings = new JSONObject();
        String serverName = profile.server == null ? remoteAddress : profile.server;

        if (VpnProfile.PROTO_SHADOWSOCKS.equals(profile.protocol)) {
            JSONObject server = new JSONObject();
            server.put("address", remoteAddress);
            server.put("port", profile.port);
            server.put("method", profile.cipher == null || profile.cipher.length() == 0 ? "aes-256-gcm" : profile.cipher);
            server.put("password", profile.password == null ? "" : profile.password);
            settings.put("servers", new JSONArray().put(server));
            outbound.put("protocol", "shadowsocks");
        } else if (VpnProfile.PROTO_SOCKS5.equals(profile.protocol)) {
            JSONObject server = new JSONObject();
            server.put("address", remoteAddress);
            server.put("port", profile.port);
            if (profile.username != null && profile.username.length() > 0) {
                JSONObject user = new JSONObject();
                user.put("user", profile.username);
                user.put("pass", profile.password == null ? "" : profile.password);
                server.put("users", new JSONArray().put(user));
            }
            settings.put("servers", new JSONArray().put(server));
            outbound.put("protocol", "socks");
        } else {
            JSONObject stream = new JSONObject();
            String network = profile.transport == null || profile.transport.length() == 0 ? "tcp" : profile.transport;
            stream.put("network", network);

            String security;
            if (VpnProfile.PROTO_VMESS.equals(profile.protocol)) {
                security = profile.tls ? "tls" : "none";
            } else {
                security = profile.security == null || profile.security.length() == 0
                        ? (profile.tls ? "tls" : "none") : profile.security;
            }
            stream.put("security", security);
            if ("tls".equals(security)) {
                JSONObject tls = new JSONObject();
                tls.put("serverName", profile.sni == null || profile.sni.length() == 0 ? serverName : profile.sni);
                tls.put("allowInsecure", false);
                stream.put("tlsSettings", tls);
            } else if ("reality".equals(security)) {
                JSONObject reality = new JSONObject();
                reality.put("serverName", profile.sni == null || profile.sni.length() == 0 ? serverName : profile.sni);
                reality.put("publicKey", profile.publicKey == null ? "" : profile.publicKey);
                reality.put("shortId", profile.shortId == null ? "" : profile.shortId);
                reality.put("fingerprint", "chrome");
                stream.put("realitySettings", reality);
            }

            if ("ws".equals(network)) {
                JSONObject ws = new JSONObject();
                ws.put("path", profile.wsPath == null || profile.wsPath.length() == 0 ? "/" : profile.wsPath);
                if (profile.sni != null && profile.sni.length() > 0) {
                    JSONObject headers = new JSONObject();
                    headers.put("Host", profile.sni);
                    ws.put("headers", headers);
                }
                stream.put("wsSettings", ws);
            } else if ("grpc".equals(network)) {
                JSONObject grpc = new JSONObject();
                grpc.put("serviceName", profile.wsPath == null ? "" : profile.wsPath.replaceFirst("^/", ""));
                stream.put("grpcSettings", grpc);
            } else if ("h2".equals(network)) {
                JSONObject h2 = new JSONObject();
                h2.put("path", profile.wsPath == null || profile.wsPath.length() == 0 ? "/" : profile.wsPath);
                if (profile.sni != null && profile.sni.length() > 0) h2.put("host", new JSONArray().put(profile.sni));
                stream.put("httpSettings", h2);
            }

            outbound.put("protocol", profile.protocol);
            outbound.put("streamSettings", stream);

            if (VpnProfile.PROTO_TROJAN.equals(profile.protocol)) {
                JSONObject server = new JSONObject();
                server.put("address", remoteAddress);
                server.put("port", profile.port);
                server.put("password", profile.password == null ? "" : profile.password);
                settings.put("servers", new JSONArray().put(server));
            } else {
                JSONObject user = new JSONObject();
                user.put("id", profile.uuid == null ? "" : profile.uuid);
                if (VpnProfile.PROTO_VLESS.equals(profile.protocol)) {
                    user.put("encryption", "none");
                    if (profile.flow != null && profile.flow.length() > 0) user.put("flow", profile.flow);
                } else {
                    user.put("alterId", 0);
                    user.put("security", profile.security == null || profile.security.length() == 0 ? "auto" : profile.security);
                }
                JSONObject vnext = new JSONObject();
                vnext.put("address", remoteAddress);
                vnext.put("port", profile.port);
                vnext.put("users", new JSONArray().put(user));
                settings.put("vnext", new JSONArray().put(vnext));
            }
        }
        outbound.put("settings", settings);

        JSONObject root = new JSONObject();
        root.put("inbounds", new JSONArray().put(inbound));
        root.put("outbounds", new JSONArray().put(outbound));
        return root;
    }

    private void spawn(String[] cmd, final String tag, File caBundle) throws Exception {
        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.redirectErrorStream(true);
        if (caBundle != null && caBundle.exists()) {
            Map<String, String> env = pb.environment();
            env.put("SSL_CERT_FILE", caBundle.getAbsolutePath());
        }
        Process proc = pb.start();
        processes.add(proc);
        startLogReader(proc, tag);
    }

    private void startLogReader(final Process proc, final String tag) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    BufferedReader br = new BufferedReader(new InputStreamReader(proc.getInputStream(), "UTF-8"));
                    String line;
                    while ((line = br.readLine()) != null) {
                        LogStore.append(context, tag, line);
                    }
                } catch (Exception ignored) {
                }
            }
        }, "vpn-log-" + tag).start();
    }

    private File writeTempFile(String name, String content) throws Exception {
        File outFile = new File(context.getFilesDir(), name);
        FileOutputStream fos = new FileOutputStream(outFile);
        fos.write((content == null ? "" : content).getBytes("UTF-8"));
        fos.flush();
        fos.close();
        return outFile;
    }

    private void stopHev() {
        if (hevRunning) {
            try {
                if (TProxyService.isLoaded()) TProxyService.TProxyStopService();
            } catch (Throwable error) {
                LogStore.append(context, "HEV", "Ошибка остановки нативного туннеля: " + error.getMessage());
            }
            hevRunning = false;
        }
    }

    public synchronized void stop() {
        stopHev();
        stopWireGuard();
        for (Process p : processes) {
            try { p.destroy(); } catch (Exception ignored) {}
        }
        processes.clear();
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/UniversalVpnService.java`,
    category: 'java',
    language: 'java',
    description: 'Настоящий сервис android.net.VpnService: создание tun0, маршрутизация, DNS, protect(), уведомление и переподключение.',
    content: `package ${pkg};

import android.app.Notification;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.VpnService;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.PowerManager;

import ${pkg}.config.ProfileRepository;
import ${pkg}.config.VpnProfile;
import ${pkg}.net.LogStore;
import ${pkg}.net.SslCompatHelper;

import java.io.File;
import java.io.IOException;
import java.math.BigInteger;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

public class UniversalVpnService extends VpnService {
    public static final String ACTION_CONNECT = "${pkg}.CONNECT";
    public static final String ACTION_DISCONNECT = "${pkg}.DISCONNECT";
    public static final String ACTION_STATE_CHANGED = "${pkg}.STATE_CHANGED";
    public static final String EXTRA_PROFILE_ID = "profile_id";

    public static final int STATE_DISCONNECTED = 0;
    public static final int STATE_CONNECTING = 1;
    public static final int STATE_CONNECTED = 2;
    public static final int STATE_ERROR = 3;

    private static final int NOTIFICATION_ID = 4441;
    private static volatile int currentState = STATE_DISCONNECTED;
    private static volatile String activeProfileName = "";

    private ParcelFileDescriptor tunInterface;
    private TunnelEngine tunnelEngine;
    private PowerManager.WakeLock wakeLock;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService lifecycleExecutor = Executors.newSingleThreadExecutor();
    private volatile Runnable pendingReconnect;
    private volatile int connectionGeneration = 0;
    private volatile int reconnectAttempt = 0;
    private volatile String lastProfileId;
    private volatile boolean userStopped = false;

    public static int getState() {
        return currentState;
    }

    public static String getActiveProfileName() {
        return activeProfileName;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        tunnelEngine = new TunnelEngine(this);
        if (BuildConfig.ENABLE_TLS12_PATCH) {
            SslCompatHelper.install(this);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            userStopped = false;
            lastProfileId = null;
            startTunnelAsync(null, true, startId);
            return START_STICKY;
        }

        String action = intent.getAction();
        if (ACTION_DISCONNECT.equals(action)) {
            userStopped = true;
            connectionGeneration++;
            cancelPendingReconnect();
            enqueueDisconnect(startId);
            return START_NOT_STICKY;
        }
        if (ACTION_CONNECT.equals(action)) {
            userStopped = false;
            lastProfileId = intent.getStringExtra(EXTRA_PROFILE_ID);
            reconnectAttempt = 0;
            startTunnelAsync(lastProfileId, false, startId);
            return START_STICKY;
        }
        return START_NOT_STICKY;
    }

    private void startTunnelAsync(final String profileId, final boolean restoreActiveProfile, final int startId) {
        cancelPendingReconnect();
        final int generation = ++connectionGeneration;
        startForeground(NOTIFICATION_ID, buildNotification("Подключение..."));
        updateState(STATE_CONNECTING, "");
        try {
            lifecycleExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    if (!isCurrentConnection(generation)) return;
                    stopTunnelResources(false);
                    if (!isCurrentConnection(generation)) return;
                    updateState(STATE_CONNECTING, "");

                    String requestedProfileId = profileId;
                    if (restoreActiveProfile) {
                        try {
                            requestedProfileId = new ProfileRepository(UniversalVpnService.this).getActiveProfileId();
                        } catch (Exception error) {
                            failConnection(generation, "", "Не удалось восстановить VPN-профиль: " + error.getMessage(), false);
                            stopSelfResult(startId);
                            return;
                        }
                        if (requestedProfileId == null || requestedProfileId.trim().length() == 0) {
                            failConnection(generation, "", "После перезапуска не найден активный VPN-профиль.", false);
                            stopSelfResult(startId);
                            return;
                        }
                        lastProfileId = requestedProfileId;
                    }

                    if (!isCurrentConnection(generation)) {
                        stopTunnelResources(userStopped);
                        return;
                    }
                    connectInternal(requestedProfileId, generation);
                }
            });
        } catch (RejectedExecutionException error) {
            LogStore.append(this, "VPN", "Очередь запуска туннеля уже остановлена: " + error.getMessage());
            if (isCurrentConnection(generation)) {
                stopTunnelResources(true);
                updateState(STATE_ERROR, "");
            }
        }
    }

    private boolean isCurrentConnection(int generation) {
        return !userStopped && generation == connectionGeneration;
    }

    private void enqueueDisconnect(final int startId) {
        try {
            lifecycleExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    stopTunnel();
                    stopSelfResult(startId);
                }
            });
        } catch (RejectedExecutionException error) {
            stopTunnel();
            stopSelfResult(startId);
        }
    }

    private void connectInternal(String profileId, int generation) {
        VpnProfile profile = null;
        try {
            if (!isCurrentConnection(generation)) return;

            ProfileRepository repo = new ProfileRepository(this);
            profile = repo.getById(profileId);
            if (profile == null) {
                failConnection(generation, "", "Профиль не найден: " + profileId, false);
                return;
            }
            activeProfileName = profile.name;
            if (profile.server == null || profile.server.trim().length() == 0) {
                failConnection(generation, profile.name, "В профиле не указан адрес сервера.", false);
                return;
            }
            if (profile.port < 1 || profile.port > 65535) {
                failConnection(generation, profile.name, "Порт сервера вне диапазона 1–65535: " + profile.port, false);
                return;
            }
            LogStore.append(this, "VPN", "Подключение к " + profile.name + " (" + profile.protocol + " " + profile.server + ":" + profile.port + ")");

            InetAddress[] resolvedEndpoints = InetAddress.getAllByName(profile.server);
            if (resolvedEndpoints == null || resolvedEndpoints.length == 0) {
                throw new IllegalArgumentException("Не удалось разрешить адрес VPN-сервера: " + profile.server);
            }
            if (!isCurrentConnection(generation)) return;

            InetAddress selectedEndpoint = null;
            for (InetAddress address : resolvedEndpoints) {
                if (selectedEndpoint == null || (address instanceof Inet4Address && !(selectedEndpoint instanceof Inet4Address))) {
                    selectedEndpoint = address;
                }
            }
            if (selectedEndpoint == null) {
                throw new IllegalArgumentException("Не удалось выбрать IP-адрес VPN-сервера: " + profile.server);
            }
            List<InetAddress> endpointAddresses = new ArrayList<InetAddress>(1);
            endpointAddresses.add(selectedEndpoint);
            final String remoteAddress = selectedEndpoint.getHostAddress();
            LogStore.append(this, "VPN", "Адрес сервера " + profile.server + " разрешён в " + remoteAddress + ".");

            Builder builder = new Builder();
            builder.setSession(profile.name);
            int mtu = profile.mtu > 0 ? profile.mtu : BuildConfig.DEFAULT_MTU;
            builder.setMtu(mtu);

            String tunAddress = "10.8.0.2";
            addTunnelAddresses(builder, profile, tunAddress);

            String dnsPrimary = (profile.dns != null && profile.dns.trim().length() > 0)
                    ? profile.dns.split(",")[0].trim()
                    : BuildConfig.DEFAULT_DNS_PRIMARY;
            addDnsServers(builder, profile.dns);

            // Keep the VPN endpoint on the physical network to avoid routing the tunnel into itself.
            // Loopback is also excluded so the app's local Xray SOCKS listener remains reachable.
            if (VpnProfile.PROTO_WIREGUARD.equals(profile.protocol)) {
                addWireGuardRoutes(builder, profile, endpointAddresses);
            } else {
                addIpv4RoutesExcludingEndpoint(builder, endpointAddresses);
                addIpv6RoutesExcludingEndpoint(builder, endpointAddresses);
            }

            ParcelFileDescriptor establishedTunnel = builder.establish();
            if (establishedTunnel == null) {
                failConnection(generation, profile.name, "VpnService.Builder.establish() вернул null. Проверьте разрешение VPN.", false);
                return;
            }
            if (!isCurrentConnection(generation)) {
                try { establishedTunnel.close(); } catch (IOException ignored) {}
                return;
            }

            tunInterface = establishedTunnel;
            acquireWakeLock();
            boolean started = tunnelEngine.start(profile, tunInterface, tunAddress, dnsPrimary, remoteAddress, mtu);
            if (!isCurrentConnection(generation)) {
                stopTunnelResources(userStopped);
                return;
            }
            if (!started) {
                failConnection(generation, profile.name, "Нативный движок не запустился (см. лог выше).", false);
                return;
            }

            reconnectAttempt = 0;
            startForeground(NOTIFICATION_ID, buildNotification("Подключено: " + profile.name));
            updateState(STATE_CONNECTED, profile.name);
            LogStore.append(this, "VPN", "Интерфейс tun0 активен (MTU " + mtu + ", DNS " + dnsPrimary + ")");
        } catch (Exception e) {
            if (!isCurrentConnection(generation)) {
                stopTunnelResources(userStopped);
                return;
            }
            failConnection(generation, profile == null ? "" : profile.name,
                    "Ошибка запуска туннеля: " + e.getMessage(), true);
        }
    }

    private void addTunnelAddresses(Builder builder, VpnProfile profile, String fallbackIpv4) throws Exception {
        if (!VpnProfile.PROTO_WIREGUARD.equals(profile.protocol)) {
            builder.addAddress(fallbackIpv4, 32);
            builder.addAddress("fd00::2", 128);
            return;
        }
        if (profile.address == null || profile.address.trim().length() == 0) {
            throw new IllegalArgumentException("В WireGuard-профиле отсутствует обязательное поле Interface.Address.");
        }
        for (String entry : profile.address.split(",")) {
            String[] parts = entry.trim().split("/");
            if (parts.length != 2) throw new IllegalArgumentException("Некорректный WireGuard Address: " + entry);
            InetAddress address = InetAddress.getByName(parts[0].trim());
            int prefix = Integer.parseInt(parts[1].trim());
            int maxPrefix = address.getAddress().length * 8;
            if (prefix < 0 || prefix > maxPrefix) throw new IllegalArgumentException("Некорректная маска WireGuard Address: " + entry);
            builder.addAddress(parts[0].trim(), prefix);
        }
    }

    private void addDnsServers(Builder builder, String profileDns) throws Exception {
        List<String> candidates = new ArrayList<String>();
        if (profileDns != null && profileDns.trim().length() > 0) {
            String[] values = profileDns.split(",");
            for (String value : values) if (value.trim().length() > 0) candidates.add(value.trim());
        }
        if (!candidates.contains(BuildConfig.DEFAULT_DNS_PRIMARY)) candidates.add(BuildConfig.DEFAULT_DNS_PRIMARY);
        if (!candidates.contains(BuildConfig.DEFAULT_DNS_SECONDARY)) candidates.add(BuildConfig.DEFAULT_DNS_SECONDARY);

        List<String> added = new ArrayList<String>();
        for (String candidate : candidates) {
            try {
                InetAddress address = InetAddress.getByName(candidate);
                String normalized = address.getHostAddress();
                if (!added.contains(normalized)) {
                    builder.addDnsServer(normalized);
                    added.add(normalized);
                }
            } catch (Exception e) {
                LogStore.append(this, "DNS", "Пропущен некорректный DNS-адрес " + candidate + ": " + e.getMessage());
            }
        }
        if (added.isEmpty()) throw new IllegalArgumentException("Не удалось добавить ни одного DNS-сервера в VPN-интерфейс.");
    }

    private void addWireGuardRoutes(Builder builder, VpnProfile profile, List<InetAddress> endpoints) throws Exception {
        String allowed = profile.allowedIps == null || profile.allowedIps.trim().length() == 0
                ? "0.0.0.0/0" : profile.allowedIps;
        List<Long> excludedIpv4 = new ArrayList<Long>();
        List<BigInteger> excludedIpv6 = new ArrayList<BigInteger>();
        excludedIpv6.add(BigInteger.ONE);
        for (InetAddress endpoint : endpoints) {
            byte[] bytes = endpoint.getAddress();
            if (bytes.length == 4) {
                long value = ((bytes[0] & 0xffL) << 24)
                        | ((bytes[1] & 0xffL) << 16)
                        | ((bytes[2] & 0xffL) << 8)
                        | (bytes[3] & 0xffL);
                if (!excludedIpv4.contains(value)) excludedIpv4.add(value);
            } else if (bytes.length == 16) {
                BigInteger value = new BigInteger(1, bytes);
                if (!excludedIpv6.contains(value)) excludedIpv6.add(value);
            }
        }
        Collections.sort(excludedIpv4);
        Collections.sort(excludedIpv6);

        for (String entry : allowed.split(",")) {
            String cidr = entry.trim();
            if (cidr.length() == 0) continue;
            String[] parts = cidr.split("/");
            if (parts.length != 2) throw new IllegalArgumentException("Некорректный WireGuard AllowedIPs: " + cidr);
            InetAddress network = InetAddress.getByName(parts[0].trim());
            int prefix = Integer.parseInt(parts[1].trim());
            byte[] bytes = network.getAddress();
            int maxPrefix = bytes.length * 8;
            if (prefix < 0 || prefix > maxPrefix) throw new IllegalArgumentException("Некорректная маска WireGuard AllowedIPs: " + cidr);

            if (bytes.length == 4) {
                long value = ((bytes[0] & 0xffL) << 24)
                        | ((bytes[1] & 0xffL) << 16)
                        | ((bytes[2] & 0xffL) << 8)
                        | (bytes[3] & 0xffL);
                int hostBits = 32 - prefix;
                long block = 1L << hostBits;
                long first = (value / block) * block;
                long last = first + block - 1;
                long loopbackFirst = 0x7f000000L;
                long loopbackLast = 0x7fffffffL;
                if (last < loopbackFirst || first > loopbackLast) {
                    addIpv4Range(builder, first, last, excludedIpv4);
                } else {
                    if (first < loopbackFirst) addIpv4Range(builder, first, loopbackFirst - 1, excludedIpv4);
                    if (last > loopbackLast) addIpv4Range(builder, loopbackLast + 1, last, excludedIpv4);
                }
            } else {
                BigInteger value = new BigInteger(1, bytes);
                int hostBits = 128 - prefix;
                BigInteger block = BigInteger.ONE.shiftLeft(hostBits);
                BigInteger first = value.divide(block).multiply(block);
                BigInteger last = first.add(block).subtract(BigInteger.ONE);
                addIpv6Range(builder, first, last, excludedIpv6);
            }
        }
    }

    private void addIpv4RoutesExcludingEndpoint(Builder builder, List<InetAddress> endpoints) {
        List<Long> excluded = new ArrayList<Long>();
        for (InetAddress address : endpoints) {
            if (address instanceof Inet4Address) {
                byte[] bytes = address.getAddress();
                long value = ((bytes[0] & 0xffL) << 24)
                        | ((bytes[1] & 0xffL) << 16)
                        | ((bytes[2] & 0xffL) << 8)
                        | (bytes[3] & 0xffL);
                if (!excluded.contains(value)) excluded.add(value);
            }
        }
        Collections.sort(excluded);
        // Preserve 127.0.0.0/8 for loopback IPC, including Xray's local SOCKS endpoint.
        addIpv4Range(builder, 0L, 0x7effffffL, excluded);
        addIpv4Range(builder, 0x80000000L, 0xffffffffL, excluded);
    }

    private void addIpv4Range(Builder builder, long first, long last, List<Long> excluded) {
        long cursor = first;
        for (Long address : excluded) {
            long value = address.longValue();
            if (value < cursor || value > last) continue;
            if (value > cursor) addCidrRange(builder, cursor, value - 1);
            cursor = value + 1;
            if (cursor > last) return;
        }
        if (cursor <= last) addCidrRange(builder, cursor, last);
    }

    private void addCidrRange(Builder builder, long first, long last) {
        while (first <= last) {
            long remaining = last - first + 1;
            long alignedBlock = first == 0 ? (1L << 32) : Long.lowestOneBit(first);
            long fittingBlock = Long.highestOneBit(remaining);
            long block = Math.min(alignedBlock, fittingBlock);
            int hostBits = Long.numberOfTrailingZeros(block);
            int prefix = 32 - hostBits;
            String ip = ((first >>> 24) & 255) + "." + ((first >>> 16) & 255) + "."
                    + ((first >>> 8) & 255) + "." + (first & 255);
            builder.addRoute(ip, prefix);
            first += block;
        }
    }

    private void addIpv6RoutesExcludingEndpoint(Builder builder, List<InetAddress> endpoints) throws Exception {
        List<BigInteger> excluded = new ArrayList<BigInteger>();
        excluded.add(BigInteger.ONE); // ::1 remains on the loopback interface.
        for (InetAddress address : endpoints) {
            byte[] bytes = address.getAddress();
            if (bytes.length == 16) {
                BigInteger value = new BigInteger(1, bytes);
                if (!excluded.contains(value)) excluded.add(value);
            }
        }
        Collections.sort(excluded);
        BigInteger max = BigInteger.ONE.shiftLeft(128).subtract(BigInteger.ONE);
        addIpv6Range(builder, BigInteger.ZERO, max, excluded);
    }

    private void addIpv6Range(Builder builder, BigInteger first, BigInteger last, List<BigInteger> excluded) throws Exception {
        BigInteger cursor = first;
        for (BigInteger address : excluded) {
            if (address.compareTo(cursor) < 0 || address.compareTo(last) > 0) continue;
            if (address.compareTo(cursor) > 0) addIpv6CidrRange(builder, cursor, address.subtract(BigInteger.ONE));
            cursor = address.add(BigInteger.ONE);
            if (cursor.compareTo(last) > 0) return;
        }
        if (cursor.compareTo(last) <= 0) addIpv6CidrRange(builder, cursor, last);
    }

    private void addIpv6CidrRange(Builder builder, BigInteger first, BigInteger last) throws Exception {
        BigInteger cursor = first;
        while (cursor.compareTo(last) <= 0) {
            BigInteger remaining = last.subtract(cursor).add(BigInteger.ONE);
            int alignmentBits = cursor.signum() == 0 ? 128 : cursor.getLowestSetBit();
            int rangeBits = remaining.bitLength() - 1;
            int hostBits = Math.min(alignmentBits, rangeBits);
            BigInteger block = BigInteger.ONE.shiftLeft(hostBits);
            byte[] source = cursor.toByteArray();
            byte[] addressBytes = new byte[16];
            int copyLength = Math.min(source.length, addressBytes.length);
            System.arraycopy(source, source.length - copyLength, addressBytes, addressBytes.length - copyLength, copyLength);
            String address = InetAddress.getByAddress(addressBytes).getHostAddress();
            builder.addRoute(address, 128 - hostBits);
            cursor = cursor.add(block);
        }
    }

    private void failConnection(int generation, String profileName, String message, boolean retry) {
        if (message != null && message.length() > 0) {
            LogStore.append(this, "VPN", message);
        }
        boolean current = isCurrentConnection(generation);
        stopTunnelResources(current || userStopped);
        if (!current) return;
        updateState(STATE_ERROR, profileName);
        if (retry) scheduleReconnectIfAllowed(generation);
    }

    private void scheduleReconnectIfAllowed(final int generation) {
        final String profileId = lastProfileId;
        if (!BuildConfig.ENABLE_RECONNECT_BACKOFF || !isCurrentConnection(generation) || profileId == null) {
            return;
        }
        reconnectAttempt++;
        if (reconnectAttempt > 5) {
            return;
        }
        long delayMs = (long) Math.min(30000, 2000 * Math.pow(2, reconnectAttempt - 1));
        LogStore.append(this, "VPN", "Повторное подключение #" + reconnectAttempt + " через " + (delayMs / 1000) + " сек.");
        final Runnable retry = new Runnable() {
            @Override
            public void run() {
                if (pendingReconnect == this) pendingReconnect = null;
                if (isCurrentConnection(generation) && profileId.equals(lastProfileId)) {
                    startTunnelAsync(profileId, false, 0);
                }
            }
        };
        pendingReconnect = retry;
        handler.postDelayed(retry, delayMs);
    }

    private void cancelPendingReconnect() {
        Runnable retry = pendingReconnect;
        pendingReconnect = null;
        if (retry != null) handler.removeCallbacks(retry);
    }

    private void stopTunnelResources(boolean removeNotification) {
        if (tunnelEngine != null) tunnelEngine.stop();
        if (tunInterface != null) {
            try { tunInterface.close(); } catch (IOException ignored) {}
            tunInterface = null;
        }
        releaseWakeLock();
        if (removeNotification) stopForeground(true);
    }

    private void stopTunnel() {
        cancelPendingReconnect();
        stopTunnelResources(true);
        updateState(STATE_DISCONNECTED, "");
        LogStore.append(this, "VPN", "Туннель остановлен.");
    }

    private Notification buildNotification(String text) {
        Intent openIntent = new Intent(this, MainActivity.class);
        PendingIntent contentPi = PendingIntent.getActivity(this, 0, openIntent, PendingIntent.FLAG_UPDATE_CURRENT);

        Intent discIntent = new Intent(this, UniversalVpnService.class);
        discIntent.setAction(ACTION_DISCONNECT);
        PendingIntent discPi = PendingIntent.getService(this, 1, discIntent, PendingIntent.FLAG_UPDATE_CURRENT);

        Notification.Builder nb = new Notification.Builder(this);
        nb.setContentTitle(getString(R.string.app_name));
        nb.setContentText(text);
        nb.setSmallIcon(android.R.drawable.ic_lock_lock);
        nb.setOngoing(true);
        nb.setContentIntent(contentPi);
        nb.addAction(android.R.drawable.ic_menu_close_clear_cancel, getString(R.string.action_disconnect), discPi);
        return nb.build();
    }

    private void updateState(int state, String profileName) {
        currentState = state;
        activeProfileName = profileName == null ? "" : profileName;
        Intent intent = new Intent(ACTION_STATE_CHANGED);
        intent.putExtra("state", state);
        intent.putExtra("profile", activeProfileName);
        sendBroadcast(intent);
    }

    private void acquireWakeLock() {
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null && wakeLock == null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "${pkg}:vpn_wakelock");
            wakeLock.acquire();
        }
    }

    private void releaseWakeLock() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        wakeLock = null;
    }

    @Override
    public void onRevoke() {
        userStopped = true;
        connectionGeneration++;
        cancelPendingReconnect();
        LogStore.append(this, "VPN", "Система отозвала разрешение VPN.");
        try {
            lifecycleExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    stopTunnel();
                    stopSelf();
                }
            });
        } catch (RejectedExecutionException error) {
            stopTunnel();
            stopSelf();
        }
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        userStopped = true;
        connectionGeneration++;
        cancelPendingReconnect();
        try {
            lifecycleExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    stopTunnel();
                }
            });
            lifecycleExecutor.shutdown();
        } catch (RejectedExecutionException error) {
            stopTunnel();
            lifecycleExecutor.shutdown();
        }
        super.onDestroy();
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/MainActivity.java`,
    category: 'java',
    language: 'java',
    description: 'Главный экран Android 4.4.4: список профилей, VpnService.prepare(), переключение подключения, импорт URI и переход к логам.',
    content: `package ${pkg};

import android.app.Activity;
import android.app.AlertDialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.net.VpnService;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.ListView;
import android.widget.TextView;
import android.widget.Toast;

import ${pkg}.config.ProfileRepository;
import ${pkg}.config.VpnProfile;
import ${pkg}.net.LogStore;
import ${pkg}.parser.ConfigParser;
import ${pkg}.ui.LogViewerActivity;
import ${pkg}.ui.ProfileEditorActivity;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
    private static final int REQ_VPN_PERMISSION = 1001;

    private ProfileRepository repository;
    private List<VpnProfile> profiles = new ArrayList<VpnProfile>();
    private ArrayAdapter<String> adapter;
    private TextView statusText;
    private Button toggleBtn;
    private VpnProfile pendingProfile;

    private final BroadcastReceiver stateReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            renderState();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        repository = new ProfileRepository(this);

        statusText = (TextView) findViewById(R.id.tv_status);
        toggleBtn = (Button) findViewById(R.id.btn_toggle);
        ListView listView = (ListView) findViewById(R.id.list_profiles);
        Button addBtn = (Button) findViewById(R.id.btn_add);
        Button logsBtn = (Button) findViewById(R.id.btn_logs);

        adapter = new ArrayAdapter<String>(this, android.R.layout.simple_list_item_single_choice, new ArrayList<String>());
        listView.setChoiceMode(ListView.CHOICE_MODE_SINGLE);
        listView.setAdapter(adapter);

        listView.setOnItemClickListener(new AdapterView.OnItemClickListener() {
            @Override
            public void onItemClick(AdapterView<?> parent, View view, int position, long id) {
                VpnProfile chosen = profiles.get(position);
                repository.setActiveProfileId(chosen.id);
                renderState();
            }
        });

        listView.setOnItemLongClickListener(new AdapterView.OnItemLongClickListener() {
            @Override
            public boolean onItemLongClick(AdapterView<?> parent, View view, int position, long id) {
                Intent edit = new Intent(MainActivity.this, ProfileEditorActivity.class);
                edit.putExtra(UniversalVpnService.EXTRA_PROFILE_ID, profiles.get(position).id);
                startActivity(edit);
                return true;
            }
        });

        toggleBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                onToggleClicked();
            }
        });

        addBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                startActivity(new Intent(MainActivity.this, ProfileEditorActivity.class));
            }
        });

        logsBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                startActivity(new Intent(MainActivity.this, LogViewerActivity.class));
            }
        });

        handleIncomingIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        handleIncomingIntent(intent);
    }

    private void handleIncomingIntent(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) {
            return;
        }
        Uri data = intent.getData();
        if (data == null) return;
        try {
            VpnProfile p = ConfigParser.parse(data.toString(), null);
            repository.upsert(p);
            repository.setActiveProfileId(p.id);
            Toast.makeText(this, "Импортирован: " + p.name, Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "Ошибка импорта: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        registerReceiver(stateReceiver, new IntentFilter(UniversalVpnService.ACTION_STATE_CHANGED));
        reloadProfiles();
        renderState();
    }

    @Override
    protected void onPause() {
        unregisterReceiver(stateReceiver);
        super.onPause();
    }

    private void reloadProfiles() {
        profiles = repository.getAll();
        adapter.clear();
        String activeId = repository.getActiveProfileId();
        ListView listView = (ListView) findViewById(R.id.list_profiles);
        int selectedIdx = -1;
        for (int i = 0; i < profiles.size(); i++) {
            VpnProfile p = profiles.get(i);
            adapter.add(p.name + "\\n" + p.getSubtitle());
            if (p.id.equals(activeId)) selectedIdx = i;
        }
        adapter.notifyDataSetChanged();
        if (selectedIdx >= 0) listView.setItemChecked(selectedIdx, true);
    }

    private void onToggleClicked() {
        int state = UniversalVpnService.getState();
        if (state == UniversalVpnService.STATE_CONNECTED || state == UniversalVpnService.STATE_CONNECTING) {
            Intent stop = new Intent(this, UniversalVpnService.class);
            stop.setAction(UniversalVpnService.ACTION_DISCONNECT);
            startService(stop);
            return;
        }
        VpnProfile active = repository.getById(repository.getActiveProfileId());
        if (active == null) {
            Toast.makeText(this, "Сначала добавьте или выберите VPN-профиль", Toast.LENGTH_SHORT).show();
            return;
        }
        if (VpnProfile.PROTO_L2TP.equals(active.protocol)) {
            showL2tpSystemSettings(active);
            return;
        }
        pendingProfile = active;
        Intent permIntent = VpnService.prepare(this);
        if (permIntent != null) {
            startActivityForResult(permIntent, REQ_VPN_PERMISSION);
        } else {
            startVpn(active);
        }
    }

    private void showL2tpSystemSettings(final VpnProfile profile) {
        StringBuilder details = new StringBuilder();
        details.append("Android 4.4.4 управляет L2TP/IPsec системно. На API 19 стороннее приложение не может создать такой профиль программно.\\n\\n")
                .append("Тип: L2TP/IPsec PSK\\n")
                .append("Сервер: ").append(profile.server).append("\\n")
                .append("Общий ключ: ").append(profile.ipsecPsk == null ? "" : profile.ipsecPsk).append("\\n")
                .append("Имя пользователя: ").append(profile.username == null ? "" : profile.username).append("\\n")
                .append("Пароль: ").append(profile.password == null ? "" : profile.password).append("\\n\\n")
                .append("Нажмите «Открыть настройки», создайте профиль L2TP/IPsec PSK и введите эти данные.");
        new AlertDialog.Builder(this)
                .setTitle("Настройка системного VPN")
                .setMessage(details.toString())
                .setNegativeButton("Отмена", null)
                .setPositiveButton("Открыть настройки", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        LogStore.append(MainActivity.this, "L2TP", "Открываем системные настройки VPN Android 4.4.4 для " + profile.server);
                        startActivity(new Intent(Settings.ACTION_VPN_SETTINGS));
                    }
                })
                .show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_VPN_PERMISSION && resultCode == RESULT_OK && pendingProfile != null) {
            startVpn(pendingProfile);
        }
    }

    private void startVpn(VpnProfile profile) {
        Intent start = new Intent(this, UniversalVpnService.class);
        start.setAction(UniversalVpnService.ACTION_CONNECT);
        start.putExtra(UniversalVpnService.EXTRA_PROFILE_ID, profile.id);
        startService(start);
    }

    private void renderState() {
        int state = UniversalVpnService.getState();
        String name = UniversalVpnService.getActiveProfileName();
        if (state == UniversalVpnService.STATE_CONNECTED) {
            statusText.setText("Подключено: " + name);
            statusText.setTextColor(getResources().getColor(R.color.happ_green));
            toggleBtn.setBackgroundResource(R.drawable.bg_happ_power_active);
            toggleBtn.setText(R.string.action_disconnect);
        } else if (state == UniversalVpnService.STATE_CONNECTING) {
            statusText.setText("Подключение...");
            statusText.setTextColor(getResources().getColor(R.color.happ_amber));
            toggleBtn.setBackgroundResource(R.drawable.bg_happ_power_connecting);
            toggleBtn.setText(R.string.action_disconnect);
        } else if (state == UniversalVpnService.STATE_ERROR) {
            statusText.setText("Ошибка подключения (см. логи)");
            statusText.setTextColor(getResources().getColor(R.color.happ_red));
            toggleBtn.setBackgroundResource(R.drawable.bg_happ_power_idle);
            toggleBtn.setText(R.string.action_connect);
        } else {
            statusText.setText("Отключено");
            statusText.setTextColor(getResources().getColor(R.color.happ_text_secondary));
            toggleBtn.setBackgroundResource(R.drawable.bg_happ_power_idle);
            toggleBtn.setText(R.string.action_connect);
        }
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/ui/ProfileEditorActivity.java`,
    category: 'java',
    language: 'java',
    description: 'Экран добавления, импорта (URI / файл .ovpn/.conf) и удаления VPN-профилей.',
    content: `package ${pkg}.ui;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Toast;

import ${pkg}.R;
import ${pkg}.UniversalVpnService;
import ${pkg}.config.ProfileRepository;
import ${pkg}.config.VpnProfile;
import ${pkg}.parser.ConfigParser;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

public class ProfileEditorActivity extends Activity {
    private static final int REQ_OPEN_CONFIG = 2001;
    private ProfileRepository repository;
    private EditText nameInput;
    private EditText configInput;
    private String editingId;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_profile_editor);
        repository = new ProfileRepository(this);

        nameInput = (EditText) findViewById(R.id.et_profile_name);
        configInput = (EditText) findViewById(R.id.et_profile_config);
        Button saveBtn = (Button) findViewById(R.id.btn_save_profile);
        Button importBtn = (Button) findViewById(R.id.btn_import_profile);
        Button deleteBtn = (Button) findViewById(R.id.btn_delete_profile);

        importBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                chooseConfigFile();
            }
        });

        editingId = getIntent().getStringExtra(UniversalVpnService.EXTRA_PROFILE_ID);
        if (editingId != null) {
            VpnProfile existing = repository.getById(editingId);
            if (existing != null) {
                nameInput.setText(existing.name);
                configInput.setText(existing.rawConfig);
                deleteBtn.setVisibility(View.VISIBLE);
            }
        }

        saveBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                save();
            }
        });

        deleteBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                if (editingId != null) {
                    repository.delete(editingId);
                    finish();
                }
            }
        });
    }

    private void chooseConfigFile() {
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType("*/*");
        picker.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivityForResult(picker, REQ_OPEN_CONFIG);
        } catch (ActivityNotFoundException e) {
            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
            fallback.setType("*/*");
            fallback.addCategory(Intent.CATEGORY_OPENABLE);
            startActivityForResult(fallback, REQ_OPEN_CONFIG);
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_OPEN_CONFIG || resultCode != RESULT_OK || data == null) return;
        Uri uri = data.getData();
        if (uri == null) return;
        try {
            InputStream input = getContentResolver().openInputStream(uri);
            if (input == null) throw new IllegalStateException("Не удалось открыть выбранный файл.");
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            input.close();
            configInput.setText(output.toString("UTF-8"));

            Cursor cursor = getContentResolver().query(uri, null, null, null, null);
            if (cursor != null) {
                try {
                    int column = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                    if (column >= 0 && cursor.moveToFirst()
                            && nameInput.getText().toString().trim().length() == 0) {
                        String filename = cursor.getString(column);
                        if (filename != null) {
                            int dot = filename.lastIndexOf('.');
                            nameInput.setText(dot > 0 ? filename.substring(0, dot) : filename);
                        }
                    }
                } finally {
                    cursor.close();
                }
            }
            Toast.makeText(this, "Файл загружен. Проверьте конфигурацию и нажмите «Сохранить».", Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(this, "Не удалось прочитать файл: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void save() {
        String name = nameInput.getText().toString().trim();
        String raw = configInput.getText().toString().trim();
        try {
            VpnProfile parsed = ConfigParser.parse(raw, name);
            if (editingId != null) parsed.id = editingId;
            repository.upsert(parsed);
            repository.setActiveProfileId(parsed.id);
            Toast.makeText(this, "Сохранено: " + parsed.name, Toast.LENGTH_SHORT).show();
            finish();
        } catch (Exception e) {
            Toast.makeText(this, e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }
}
`,
  });

  files.push({
    path: `${javaRoot}/ui/LogViewerActivity.java`,
    category: 'java',
    language: 'java',
    description: 'Экран просмотра реальных логов туннеля и VpnService с копированием в буфер обмена.',
    content: `package ${pkg}.ui;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;
import android.widget.Toast;

import ${pkg}.R;
import ${pkg}.net.LogStore;

public class LogViewerActivity extends Activity {
    private TextView logView;

    private final BroadcastReceiver logReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            refresh();
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_log_viewer);
        logView = (TextView) findViewById(R.id.tv_logs);
        Button copyBtn = (Button) findViewById(R.id.btn_copy_logs);
        Button clearBtn = (Button) findViewById(R.id.btn_clear_logs);

        copyBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("vpn_logs", LogStore.dump()));
                    Toast.makeText(LogViewerActivity.this, "Логи скопированы", Toast.LENGTH_SHORT).show();
                }
            }
        });

        clearBtn.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                LogStore.clear();
                refresh();
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        registerReceiver(logReceiver, new IntentFilter(LogStore.ACTION_LOG_UPDATED));
        refresh();
    }

    @Override
    protected void onPause() {
        unregisterReceiver(logReceiver);
        super.onPause();
    }

    private void refresh() {
        String text = LogStore.dump();
        logView.setText(text.length() == 0 ? "Логи пусты. Нажмите «Подключить» на главном экране." : text);
    }
}
`,
  });

  if (config.enableBootAutoStart) {
    files.push({
      path: `${javaRoot}/receiver/BootReceiver.java`,
      category: 'java',
      language: 'java',
      description: 'Автозапуск выбранного VPN-профиля после перезагрузки устройства Android 4.4.4.',
      content: `package ${pkg}.receiver;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.VpnService;

import ${pkg}.UniversalVpnService;
import ${pkg}.config.ProfileRepository;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            return;
        }
        ProfileRepository repo = new ProfileRepository(context);
        String activeId = repo.getActiveProfileId();
        if (repo.isAutoConnectOnBoot() && activeId != null && VpnService.prepare(context) == null) {
            Intent svc = new Intent(context, UniversalVpnService.class);
            svc.setAction(UniversalVpnService.ACTION_CONNECT);
            svc.putExtra(UniversalVpnService.EXTRA_PROFILE_ID, activeId);
            context.startService(svc);
        }
    }
}
`,
    });
  }

  // 4. API 19 Happ-style dark XML layouts, colors, and pure <shape>/<layer-list> drawables
  files.push({
    path: 'app/src/main/res/values/colors.xml',
    category: 'res',
    language: 'xml',
    description: 'Тёмная OLED-палитра в стиле Happ для Android 4.4.4.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="happ_bg">#0A0B0E</color>
    <color name="happ_surface">#14161B</color>
    <color name="happ_surface_elevated">#1B1E26</color>
    <color name="happ_border">#23262F</color>
    <color name="happ_accent">#2F7CF6</color>
    <color name="happ_text_primary">#F3F4F6</color>
    <color name="happ_text_secondary">#9CA3AF</color>
    <color name="happ_green">#4ADE80</color>
    <color name="happ_amber">#FBBF24</color>
    <color name="happ_red">#F87171</color>
</resources>
`,
  });

  files.push({
    path: 'app/src/main/res/drawable/bg_happ_card.xml',
    category: 'res',
    language: 'xml',
    description: 'Скруглённая тёмная карточка (совместимо с API 19).',
    content: `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="@color/happ_surface" />
    <stroke android:width="1dp" android:color="@color/happ_border" />
    <corners android:radius="16dp" />
</shape>
`,
  });

  files.push({
    path: 'app/src/main/res/drawable/bg_happ_button_primary.xml',
    category: 'res',
    language: 'xml',
    description: 'Синяя акцентная кнопка в стиле Happ.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="@color/happ_accent" />
    <corners android:radius="12dp" />
</shape>
`,
  });

  files.push({
    path: 'app/src/main/res/drawable/bg_happ_button_secondary.xml',
    category: 'res',
    language: 'xml',
    description: 'Вторичная тёмная кнопка в стиле Happ.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="@color/happ_surface_elevated" />
    <stroke android:width="1dp" android:color="@color/happ_border" />
    <corners android:radius="12dp" />
</shape>
`,
  });

  files.push({
    path: 'app/src/main/res/drawable/bg_happ_power_idle.xml',
    category: 'res',
    language: 'xml',
    description: 'Круглая кнопка подключения (отключено) в стиле Happ.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="oval">
            <solid android:color="#191C23" />
            <stroke android:width="8dp" android:color="#111318" />
        </shape>
    </item>
    <item android:top="10dp" android:bottom="10dp" android:left="10dp" android:right="10dp">
        <shape android:shape="oval">
            <solid android:color="#1B1E26" />
            <stroke android:width="2dp" android:color="#323847" />
        </shape>
    </item>
</layer-list>
`,
  });

  files.push({
    path: 'app/src/main/res/drawable/bg_happ_power_connecting.xml',
    category: 'res',
    language: 'xml',
    description: 'Круглая кнопка подключения (состояние подключения).',
    content: `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="oval">
            <solid android:color="#261F10" />
            <stroke android:width="8dp" android:color="#1B160C" />
        </shape>
    </item>
    <item android:top="10dp" android:bottom="10dp" android:left="10dp" android:right="10dp">
        <shape android:shape="oval">
            <solid android:color="#2A2212" />
            <stroke android:width="2dp" android:color="@color/happ_amber" />
        </shape>
    </item>
</layer-list>
`,
  });

  files.push({
    path: 'app/src/main/res/drawable/bg_happ_power_active.xml',
    category: 'res',
    language: 'xml',
    description: 'Круглая кнопка подключения (активный туннель) в стиле Happ.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="oval">
            <solid android:color="#10213A" />
            <stroke android:width="8dp" android:color="#0C1728" />
        </shape>
    </item>
    <item android:top="10dp" android:bottom="10dp" android:left="10dp" android:right="10dp">
        <shape android:shape="oval">
            <solid android:color="#132949" />
            <stroke android:width="2dp" android:color="@color/happ_accent" />
        </shape>
    </item>
</layer-list>
`,
  });

  files.push({
    path: 'app/src/main/res/layout/activity_main.xml',
    category: 'res',
    language: 'xml',
    description: 'Главный экран в стиле Happ: тёмный OLED-фон, круглая кнопка подключения и карточка серверов.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@color/happ_bg"
    android:orientation="vertical"
    android:padding="16dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:background="@drawable/bg_happ_card"
        android:gravity="center_horizontal"
        android:orientation="vertical"
        android:padding="20dp">

        <Button
            android:id="@+id/btn_toggle"
            android:layout_width="156dp"
            android:layout_height="156dp"
            android:background="@drawable/bg_happ_power_idle"
            android:text="@string/action_connect"
            android:textColor="@color/happ_text_primary"
            android:textSize="15sp"
            android:textStyle="bold" />

        <TextView
            android:id="@+id/tv_status"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:paddingTop="14dp"
            android:text="@string/status_disconnected"
            android:textColor="@color/happ_text_secondary"
            android:textSize="15sp"
            android:textStyle="bold" />
    </LinearLayout>

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:paddingTop="12dp"
        android:paddingBottom="12dp">

        <Button
            android:id="@+id/btn_add"
            android:layout_width="0dp"
            android:layout_height="44dp"
            android:layout_marginRight="6dp"
            android:layout_weight="1"
            android:background="@drawable/bg_happ_button_primary"
            android:text="@string/action_add_profile"
            android:textColor="@color/happ_text_primary" />

        <Button
            android:id="@+id/btn_logs"
            android:layout_width="0dp"
            android:layout_height="44dp"
            android:layout_marginLeft="6dp"
            android:layout_weight="1"
            android:background="@drawable/bg_happ_button_secondary"
            android:text="@string/title_logs"
            android:textColor="@color/happ_text_primary" />
    </LinearLayout>

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1"
        android:background="@drawable/bg_happ_card"
        android:orientation="vertical"
        android:padding="8dp">

        <ListView
            android:id="@+id/list_profiles"
            android:layout_width="match_parent"
            android:layout_height="match_parent"
            android:cacheColorHint="@color/happ_surface"
            android:divider="@color/happ_border"
            android:dividerHeight="1dp" />
    </LinearLayout>
</LinearLayout>
`,
  });

  files.push({
    path: 'app/src/main/res/layout/activity_profile_editor.xml',
    category: 'res',
    language: 'xml',
    description: 'Форма добавления и импорта конфигурации VPN в тёмном стиле Happ.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<ScrollView xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@color/happ_bg">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="vertical"
        android:padding="16dp">

        <EditText
            android:id="@+id/et_profile_name"
            android:layout_width="match_parent"
            android:layout_height="46dp"
            android:background="@drawable/bg_happ_card"
            android:hint="@string/hint_profile_name"
            android:paddingLeft="12dp"
            android:paddingRight="12dp"
            android:singleLine="true"
            android:textColor="@color/happ_text_primary"
            android:textColorHint="@color/happ_text_secondary" />

        <EditText
            android:id="@+id/et_profile_config"
            android:layout_width="match_parent"
            android:layout_height="220dp"
            android:layout_marginTop="12dp"
            android:background="@drawable/bg_happ_card"
            android:gravity="top|start"
            android:hint="@string/hint_profile_config"
            android:inputType="textMultiLine|textNoSuggestions"
            android:padding="12dp"
            android:textColor="@color/happ_text_primary"
            android:textColorHint="@color/happ_text_secondary"
            android:typeface="monospace" />

        <Button
            android:id="@+id/btn_import_profile"
            android:layout_width="match_parent"
            android:layout_height="44dp"
            android:layout_marginTop="10dp"
            android:background="@drawable/bg_happ_button_secondary"
            android:text="@string/action_import_file"
            android:textColor="@color/happ_text_primary" />

        <Button
            android:id="@+id/btn_save_profile"
            android:layout_width="match_parent"
            android:layout_height="48dp"
            android:layout_marginTop="14dp"
            android:background="@drawable/bg_happ_button_primary"
            android:text="@string/action_save"
            android:textColor="@color/happ_text_primary" />

        <Button
            android:id="@+id/btn_delete_profile"
            android:layout_width="match_parent"
            android:layout_height="44dp"
            android:layout_marginTop="10dp"
            android:background="@drawable/bg_happ_button_secondary"
            android:text="@string/action_delete"
            android:textColor="@color/happ_red"
            android:visibility="gone" />
    </LinearLayout>
</ScrollView>
`,
  });

  files.push({
    path: 'app/src/main/res/layout/activity_log_viewer.xml',
    category: 'res',
    language: 'xml',
    description: 'Тёмный просмотрщик реальных логов туннеля в стиле Happ.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@color/happ_bg"
    android:orientation="vertical"
    android:padding="12dp">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="horizontal"
        android:paddingBottom="10dp">

        <Button
            android:id="@+id/btn_copy_logs"
            android:layout_width="0dp"
            android:layout_height="42dp"
            android:layout_marginRight="6dp"
            android:layout_weight="1"
            android:background="@drawable/bg_happ_button_primary"
            android:text="@string/action_copy"
            android:textColor="@color/happ_text_primary" />

        <Button
            android:id="@+id/btn_clear_logs"
            android:layout_width="0dp"
            android:layout_height="42dp"
            android:layout_marginLeft="6dp"
            android:layout_weight="1"
            android:background="@drawable/bg_happ_button_secondary"
            android:text="@string/action_clear"
            android:textColor="@color/happ_text_primary" />
    </LinearLayout>

    <ScrollView
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1"
        android:background="@drawable/bg_happ_card"
        android:padding="12dp">

        <TextView
            android:id="@+id/tv_logs"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:textColor="@color/happ_text_primary"
            android:textSize="12sp"
            android:typeface="monospace" />
    </ScrollView>
</LinearLayout>
`,
  });

  files.push({
    path: 'app/src/main/res/values/strings.xml',
    category: 'res',
    language: 'xml',
    description: 'Строковые ресурсы приложения на русском языке.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${escapeXml(config.appName)}</string>
    <string name="status_disconnected">Отключено</string>
    <string name="action_connect">Подключить</string>
    <string name="action_disconnect">Отключить</string>
    <string name="action_add_profile">Добавить профиль</string>
    <string name="action_import_file">Загрузить конфигурацию из файла</string>
    <string name="action_save">Сохранить</string>
    <string name="action_delete">Удалить</string>
    <string name="action_copy">Копировать</string>
    <string name="action_clear">Очистить</string>
    <string name="title_edit_profile">Редактор профиля</string>
    <string name="title_logs">Логи</string>
    <string name="hint_profile_name">Название профиля (необязательно)</string>
    <string name="hint_profile_config">Вставьте VPN-ссылку, содержимое .ovpn/WireGuard .conf или L2TP/IPsec PSK</string>
</resources>
`,
  });

  files.push({
    path: 'app/src/main/res/values/styles.xml',
    category: 'res',
    language: 'xml',
    description: 'Тёмная тема Holo для Android 4.4.4 в стиле Happ.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="android:Theme.Holo">
        <item name="android:windowBackground">@color/happ_bg</item>
        <item name="android:actionBarStyle">@style/HappActionBar</item>
    </style>

    <style name="HappActionBar" parent="android:Widget.Holo.ActionBar.Solid">
        <item name="android:background">@color/happ_surface</item>
    </style>
</resources>
`,
  });

  // 5. Seeded real user profiles in assets/profiles/
  const assetsIndex = profiles.map((p) => ({
    id: p.id,
    name: p.name,
    protocol: p.protocol,
    server: p.server,
    port: p.port,
    transport: p.transport,
    cipher: p.cipher || '',
    username: p.username || '',
    password: p.password || '',
    uuid: p.uuid || '',
    sni: p.sni || '',
    tls: Boolean(p.tls),
    security: p.security || 'none',
    publicKey: p.publicKey || '',
    privateKey: p.privateKey || '',
    presharedKey: p.presharedKey || '',
    shortId: p.shortId || '',
    flow: p.flow || '',
    wsPath: p.wsPath || '',
    address: p.address || '',
    allowedIps: p.allowedIps || '0.0.0.0/0',
    dns: p.dns || '',
    mtu: p.mtu || config.defaultMtu,
    ipsecPsk: p.ipsecPsk || '',
    rawConfig: p.rawConfig,
  }));

  files.push({
    path: 'app/src/main/assets/profiles/index.json',
    category: 'profiles',
    language: 'json',
    description: 'Профили, которые загрузятся в APK при первом запуске на устройстве.',
    content: JSON.stringify(assetsIndex, null, 2),
  });

  const exportedProfilePaths = new Set<string>();
  for (const profile of profiles) {
    const exported = exportProfileConfig(profile);
    const extensionIndex = exported.filename.indexOf('.');
    const filenameBase = extensionIndex > 0 ? exported.filename.slice(0, extensionIndex) : exported.filename;
    const extension = extensionIndex > 0 ? exported.filename.slice(extensionIndex) : '';
    let filename = exported.filename;
    let suffix = 2;
    while (exportedProfilePaths.has(filename)) {
      filename = `${filenameBase}-${suffix}${extension}`;
      suffix += 1;
    }
    exportedProfilePaths.add(filename);
    files.push({
      path: `app/src/main/assets/profiles/${filename}`,
      category: 'profiles',
      language: exported.language,
      description: `Готовый конфиг протокола ${profile.protocol} для профиля "${profile.name}".`,
      content: exported.content,
    });
  }

  // 6. Native binary & APK build scripts
  files.push({
    path: 'scripts/build-native.sh',
    category: 'scripts',
    language: 'bash',
    description: 'Сборка HEV и WireGuard JNI для API 19; Xray не включается для неподтверждённых 32-битных ABI. OpenVPN adapter не подменяется фиктивным бинарником.',
    content: `#!/usr/bin/env bash
set -euo pipefail

# Reproducible upstream revisions whose Android/JNI interfaces are reflected in the Java templates.
HEV_REV=f07a24852ef48b90173d2621633e798db0365e75
WIREGUARD_ANDROID_REV=e7b3a3c118836e112620b1302a8ba1873ad4daac
API=19
PACKAGE_NAME="${pkg}"
TARGET_ABI="${config.targetAbi}"
BUILD_HEV="${config.includeProtocols.tun2socks}"
BUILD_WIREGUARD="${config.includeProtocols.wireguard}"
BUNDLE_MOZILLA_CA="${config.bundleMozillaCa}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
JNI_ROOT="$ROOT_DIR/app/src/main/jniLibs"
ASSETS_DIR="$ROOT_DIR/app/src/main/assets"
LICENSES_DIR="$ASSETS_DIR/third-party-licenses"
BUILD_TMP="$ROOT_DIR/.native-build"

case "$TARGET_ABI" in
  armeabi-v7a) ABIS=(armeabi-v7a) ;;
  x86) ABIS=(x86) ;;
  both) ABIS=(armeabi-v7a x86) ;;
  *) echo "Unsupported 32-bit ABI selection: $TARGET_ABI" >&2; exit 2 ;;
esac

JOBS="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)"
mkdir -p "$JNI_ROOT" "$ASSETS_DIR" "$BUILD_TMP"
for ABI in armeabi-v7a x86; do
  rm -f "$JNI_ROOT/$ABI/libhev-socks5-tunnel.so" "$JNI_ROOT/$ABI/libwg-go.so" "$JNI_ROOT/$ABI/libxray.so"
done
rm -f "$ASSETS_DIR/cacert.pem"
rm -rf "$LICENSES_DIR"
mkdir -p "$LICENSES_DIR"

retry_git() {
  local attempt=1 status
  while true; do
    if "$@"; then return 0; else status=$?; fi
    if [ "$attempt" -ge 3 ]; then
      echo "Git operation failed after $attempt attempts: $*" >&2
      return "$status"
    fi
    echo "Git operation failed (attempt $attempt/3); retrying in $((attempt * 5))s." >&2
    sleep "$((attempt * 5))"
    attempt=$((attempt + 1))
  done
}

fetch_revision() {
  local url="$1" destination="$2" revision="$3" attempt status
  if [ ! -d "$destination/.git" ]; then
    attempt=1
    while true; do
      rm -rf "$destination"
      if git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 clone --filter=blob:none --no-checkout "$url" "$destination"; then break; else status=$?; fi
      if [ "$attempt" -ge 3 ]; then return "$status"; fi
      echo "git clone failed (attempt $attempt/3); retrying in $((attempt * 5))s." >&2
      sleep "$((attempt * 5))"
      attempt=$((attempt + 1))
    done
  fi
  retry_git git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 -C "$destination" fetch --depth=1 origin "$revision"
  git -C "$destination" checkout --detach "$revision"
  retry_git git -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=30 -C "$destination" submodule update --init --recursive
}

copy_required_license() {
  local source="$1" destination="$2"
  [ -s "$source" ] || { echo "Required upstream license file missing: $source" >&2; exit 2; }
  cp "$source" "$LICENSES_DIR/$destination"
}

copy_go_module_licenses() {
  local module_root="$1" label="$2" module_list="$BUILD_TMP/$2-modules.tsv"
  (
    cd "$module_root"
    go mod download
    go list -m -f '{{printf "%s\\t%s" .Path .Dir}}' all > "$module_list"
  )
  while IFS=$'\\t' read -r module module_dir; do
    [ -n "$module" ] && [ -d "$module_dir" ] || continue
    [ "$module_dir" != "$module_root" ] || continue
    for license_file in \\
      "$module_dir"/LICENSE "$module_dir"/LICENSE.* \\
      "$module_dir"/COPYING "$module_dir"/COPYING.* \\
      "$module_dir"/NOTICE "$module_dir"/NOTICE.*; do
      [ -s "$license_file" ] || continue
      mkdir -p "$LICENSES_DIR/go-modules/$module"
      cp "$license_file" "$LICENSES_DIR/go-modules/$module/"
    done
  done < "$module_list"
}

version_at_least() {
  awk -v have="$1" -v need="$2" 'BEGIN {
    split(have, h, "."); split(need, n, ".");
    for (i = 1; i <= 3; i++) {
      hv = h[i] + 0; nv = n[i] + 0;
      if (hv > nv) exit 0;
      if (hv < nv) exit 1;
    }
    exit 0;
  }'
}

require_go() {
  local required="$1" actual
  command -v go >/dev/null 2>&1 || { echo "Go $required or newer is required for selected native engines." >&2; exit 2; }
  actual="$(go env GOVERSION | sed 's/^go//')"
  version_at_least "$actual" "$required" || { echo "Go $required or newer is required; found $actual." >&2; exit 2; }
}

setup_arch() {
  local abi="$1"
  if [ "$abi" = "armeabi-v7a" ]; then
    GOARCH=arm
    GOARM=7
    ANDROID_CC="$TOOLCHAIN/bin/armv7a-linux-androideabi\${API}-clang"
  else
    GOARCH=386
    GOARM=
    ANDROID_CC="$TOOLCHAIN/bin/i686-linux-android\${API}-clang"
  fi
  [ -x "$ANDROID_CC" ] || { echo "Android C compiler not found: $ANDROID_CC" >&2; exit 2; }
}

NEED_NDK=false
if [ "$BUILD_HEV" = "true" ] || [ "$BUILD_WIREGUARD" = "true" ]; then NEED_NDK=true; fi
if [ "$NEED_NDK" = "true" ]; then
  NDK_HOME="$(printenv ANDROID_NDK_HOME || printenv ANDROID_NDK_ROOT || true)"
  [ -n "$NDK_HOME" ] || { echo "Set ANDROID_NDK_HOME to an Android NDK that can target android-19." >&2; exit 2; }
  NDK_BUILD="$NDK_HOME/ndk-build"
  [ -x "$NDK_BUILD" ] || { echo "ndk-build not found under $NDK_HOME." >&2; exit 2; }
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) HOST_TAG=linux-x86_64 ;;
    Linux-aarch64|Linux-arm64) HOST_TAG=linux-aarch64 ;;
    Darwin-x86_64) HOST_TAG=darwin-x86_64 ;;
    Darwin-arm64) HOST_TAG=darwin-arm64 ;;
    *) echo "Unsupported NDK host: $(uname -s)-$(uname -m)" >&2; exit 2 ;;
  esac
  TOOLCHAIN="$NDK_HOME/toolchains/llvm/prebuilt/$HOST_TAG"
  [ -d "$TOOLCHAIN" ] || { echo "NDK toolchain not found: $TOOLCHAIN" >&2; exit 2; }
fi

if [ "$BUILD_WIREGUARD" = "true" ]; then require_go 1.24.3; fi

if [ "$BUNDLE_MOZILLA_CA" = "true" ]; then
  command -v curl >/dev/null 2>&1 || { echo "curl is required to download cacert.pem." >&2; exit 2; }
  echo "[1/4] Downloading Mozilla CA bundle..."
  curl -fsSL --retry 3 https://curl.se/ca/cacert.pem -o "$ASSETS_DIR/cacert.pem"
else
  echo "[1/4] Mozilla CA bundle disabled."
fi

if [ "$BUILD_HEV" = "true" ]; then
  echo "[2/4] Building HEV SOCKS5 tunnel for Android API $API..."
  HEV_DIR="$BUILD_TMP/hev-socks5-tunnel"
  fetch_revision https://github.com/heiher/hev-socks5-tunnel.git "$HEV_DIR" "$HEV_REV"
  copy_required_license "$HEV_DIR/LICENSE" "HEV-MIT.txt"
  # NDK r21e's Clang rejects this unsupported flag; disabling stack-clash probes is already its default.
  PATCHED_HEV_ANDROID_MK=false
  while IFS= read -r -d '' ANDROID_MK; do
    if grep -q -- '-fno-stack-clash-protection' "$ANDROID_MK"; then
      sed -i.bak 's/-fno-stack-clash-protection//g' "$ANDROID_MK"
      rm -f "$ANDROID_MK.bak"
      PATCHED_HEV_ANDROID_MK=true
    fi
  done < <(find "$HEV_DIR" -type f -name Android.mk -print0)
  [ "$PATCHED_HEV_ANDROID_MK" = true ] || { echo "Expected HEV compiler flag was not found in Android.mk files." >&2; exit 2; }
  # Android NDK API 19 headers do not expose Linux splice(2); use HEV's buffered fallback.
  TASK_SYSTEM_CONFIG="$HEV_DIR/third-part/hev-task-system/configs.mk"
  grep -q '^ENABLE_IO_SPLICE_SYSCALL := 1$' "$TASK_SYSTEM_CONFIG" || { echo "Expected HEV I/O splice setting was not found." >&2; exit 2; }
  sed -i.bak 's/^ENABLE_IO_SPLICE_SYSCALL := 1$/ENABLE_IO_SPLICE_SYSCALL := 0/' "$TASK_SYSTEM_CONFIG"
  rm -f "$TASK_SYSTEM_CONFIG.bak"
  grep -q '^ENABLE_IO_SPLICE_SYSCALL := 0$' "$TASK_SYSTEM_CONFIG" || { echo "Could not disable unavailable API 19 splice syscall." >&2; exit 2; }
  TASK_SOCKET_IO="$HEV_DIR/third-part/hev-task-system/src/lib/io/socket/hev-task-io-socket.c"
  [ -s "$TASK_SOCKET_IO" ] || { echo "HEV socket I/O source not found." >&2; exit 2; }
  # Android 4.4 lacks accept4/recvmmsg/sendmmsg; select the portable socket-call fallbacks.
  sed -i.bak '/hev_task_io_socket_accept/,/^}/ s/^#ifndef SOCK_NONBLOCK$/#if !defined(SOCK_NONBLOCK) || defined(__ANDROID__)/' "$TASK_SOCKET_IO"
  sed -i.bak 's/^#ifdef MSG_WAITFORONE$/#if defined(MSG_WAITFORONE) \\&\\& !defined(__ANDROID__)/' "$TASK_SOCKET_IO"
  rm -f "$TASK_SOCKET_IO.bak"
  [ "$(grep -c '^#if !defined(SOCK_NONBLOCK) || defined(__ANDROID__)$' "$TASK_SOCKET_IO")" -eq 2 ] || { echo "Could not select API 19 accept() fallback." >&2; exit 2; }
  [ "$(grep -c '^#if defined(MSG_WAITFORONE) && !defined(__ANDROID__)$' "$TASK_SOCKET_IO")" -eq 2 ] || { echo "Could not select API 19 sendmsg()/recvmsg() fallbacks." >&2; exit 2; }
  for ABI in "\${ABIS[@]}"; do
    echo "  ABI: $ABI"
    (
      cd "$HEV_DIR"
      "$NDK_BUILD" -j"$JOBS" \\
        NDK_PROJECT_PATH="$HEV_DIR" \\
        APP_BUILD_SCRIPT="$HEV_DIR/Android.mk" \\
        NDK_APPLICATION_MK="$HEV_DIR/Application.mk" \\
        APP_PLATFORM="android-$API" \\
        APP_ABI="$ABI" \\
        NDK_OUT="$BUILD_TMP/hev-obj-$ABI" \\
        NDK_LIBS_OUT="$JNI_ROOT"
    )
    [ -s "$JNI_ROOT/$ABI/libhev-socks5-tunnel.so" ] || { echo "HEV shared library missing for $ABI." >&2; exit 1; }
  done
else
  echo "[2/4] HEV tunnel disabled."
fi

if [ "$BUILD_WIREGUARD" = "true" ]; then
  echo "[3/4] Building WireGuard Android JNI backend..."
  WG_ANDROID_DIR="$BUILD_TMP/wireguard-android"
  fetch_revision https://github.com/WireGuard/wireguard-android.git "$WG_ANDROID_DIR" "$WIREGUARD_ANDROID_REV"
  copy_required_license "$WG_ANDROID_DIR/COPYING" "WireGuard-Android-Apache-2.0.txt"
  WG_GO_DIR="$WG_ANDROID_DIR/tunnel/tools/libwg-go"
  cat > "$WG_GO_DIR/jni.c" <<'JNI_C'
#include <jni.h>
#include <stdlib.h>

struct go_string { const char *str; long n; };
extern int wgTurnOn(struct go_string ifname, int tun_fd, struct go_string settings);
extern void wgTurnOff(int handle);
extern int wgGetSocketV4(int handle);
extern int wgGetSocketV6(int handle);
extern char *wgVersion(void);

static jint nativeTurnOn(JNIEnv *env, jclass klass, jstring ifname, jint tun_fd, jstring settings) {
    const char *name = (*env)->GetStringUTFChars(env, ifname, NULL);
    const char *config = (*env)->GetStringUTFChars(env, settings, NULL);
    if (name == NULL || config == NULL) {
        if (name != NULL) (*env)->ReleaseStringUTFChars(env, ifname, name);
        if (config != NULL) (*env)->ReleaseStringUTFChars(env, settings, config);
        return -1;
    }
    struct go_string go_name = { name, (*env)->GetStringUTFLength(env, ifname) };
    struct go_string go_config = { config, (*env)->GetStringUTFLength(env, settings) };
    int result = wgTurnOn(go_name, tun_fd, go_config);
    (*env)->ReleaseStringUTFChars(env, ifname, name);
    (*env)->ReleaseStringUTFChars(env, settings, config);
    return result;
}

static void nativeTurnOff(JNIEnv *env, jclass klass, jint handle) { wgTurnOff(handle); }
static jint nativeGetSocketV4(JNIEnv *env, jclass klass, jint handle) { return wgGetSocketV4(handle); }
static jint nativeGetSocketV6(JNIEnv *env, jclass klass, jint handle) { return wgGetSocketV6(handle); }
static jstring nativeVersion(JNIEnv *env, jclass klass) {
    char *version = wgVersion();
    if (version == NULL) return NULL;
    jstring result = (*env)->NewStringUTF(env, version);
    free(version);
    return result;
}

static JNINativeMethod methods[] = {
    { "wgTurnOn", "(Ljava/lang/String;ILjava/lang/String;)I", (void *)nativeTurnOn },
    { "wgTurnOff", "(I)V", (void *)nativeTurnOff },
    { "wgGetSocketV4", "(I)I", (void *)nativeGetSocketV4 },
    { "wgGetSocketV6", "(I)I", (void *)nativeGetSocketV6 },
    { "wgVersion", "()Ljava/lang/String;", (void *)nativeVersion },
};

JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM *vm, void *reserved) {
    JNIEnv *env = NULL;
    if ((*vm)->GetEnv(vm, (void **)&env, JNI_VERSION_1_6) != JNI_OK) return JNI_ERR;
    jclass klass = (*env)->FindClass(env, "${pkgPath}/net/WireGuardNative");
    if (klass == NULL) return JNI_ERR;
    jint result = (*env)->RegisterNatives(env, klass, methods, sizeof(methods) / sizeof(methods[0]));
    (*env)->DeleteLocalRef(env, klass);
    return result == JNI_OK ? JNI_VERSION_1_6 : JNI_ERR;
}
JNI_C

  for ABI in "\${ABIS[@]}"; do
    echo "  ABI: $ABI"
    setup_arch "$ABI"
    OUT_DIR="$BUILD_TMP/wg-go-$ABI"
    JNI_DIR="$JNI_ROOT/$ABI"
    mkdir -p "$OUT_DIR" "$JNI_DIR"
    (
      cd "$WG_GO_DIR"
      env GOOS=android GOARCH="$GOARCH" GOARM="$GOARM" CGO_ENABLED=1 CC="$ANDROID_CC" \\
        CGO_LDFLAGS="-Wl,-soname,libwg-go.so" \\
        go build -tags linux -trimpath -buildvcs=false \\
          -ldflags="-s -w -buildid= -X golang.zx2c4.com/wireguard/ipc.socketDirectory=/data/data/$PACKAGE_NAME/cache/wireguard" \\
          -buildmode=c-shared -o "$OUT_DIR/libwg-go.so" .
    )
    cp "$OUT_DIR/libwg-go.so" "$JNI_DIR/libwg-go.so"
    chmod 755 "$JNI_DIR/libwg-go.so"
  done
  copy_go_module_licenses "$WG_GO_DIR" "wireguard"
else
  echo "[3/4] WireGuard userspace disabled."
fi

echo "[4/4] Xray-core is not bundled: no validated Android API 19 32-bit build target."

if [ "${config.includeProtocols.openvpn}" = "true" ]; then
  echo "NOTICE: No OpenVPN Android TUN/protect JNI adapter is built by this script; libovpn.so must not be treated as supported until that adapter is supplied."
fi
{
  echo "Native components and pinned source revisions:"
  if [ "$BUILD_HEV" = "true" ]; then echo "HEV SOCKS5 tunnel: https://github.com/heiher/hev-socks5-tunnel/tree/\${HEV_REV} (MIT)"; fi
  if [ "$BUILD_WIREGUARD" = "true" ]; then echo "WireGuard Android JNI: https://github.com/WireGuard/wireguard-android/tree/\${WIREGUARD_ANDROID_REV} (Apache-2.0; Go module licenses are copied alongside)"; fi
  echo "Xray-core is not bundled for Android API 19's 32-bit ABIs; the app reports Xray profiles as unavailable."
  echo "License texts are included in this directory and app/src/main/assets/third-party-licenses inside the APK."
} > "$LICENSES_DIR/README.txt"
echo "Native build outputs:"
find "$JNI_ROOT" -type f -name '*.so' -print
`,
  });

  files.push({
    path: 'scripts/build-apk.sh',
    category: 'scripts',
    language: 'bash',
    description: 'Скрипт сборки реального APK и установки на телефон Android 4.4.4 по USB (adb).',
    content: `#!/usr/bin/env bash
set -euo pipefail

echo "Проверка наличия Android SDK..."
SDK_ROOT="\${ANDROID_HOME:-\${ANDROID_SDK_ROOT:-}}"
if [ -z "$SDK_ROOT" ]; then
  echo "Укажите ANDROID_HOME или ANDROID_SDK_ROOT." >&2
  exit 2
fi
export ANDROID_HOME="$SDK_ROOT"

echo "Сборка Debug APK для Android 4.4.4 (API 19)..."
if [ -x "./gradlew" ]; then
  ./gradlew --no-daemon assembleDebug
else
  gradle --no-daemon assembleDebug
fi

APK_PATH="app/build/outputs/apk/debug/app-debug.apk"
echo "APK собран: \${APK_PATH}"

if command -v adb >/dev/null 2>&1; then
  echo "Для установки на подключённое устройство выполните:"
  echo "  adb install -r \${APK_PATH}"
fi
`,
  });

  // 7. README.md (Russian, crystal clear, honest engineering guide)
  files.push({
    path: 'README.md',
    category: 'docs',
    language: 'markdown',
    description: 'Инструкция по сборке проекта Android API 19 с явным перечнем реализованных и неподтверждённых протоколов.',
    content: `# ${config.appName} — проект Android 4.4.4 (API 19)

Экспорт содержит исходники Android-приложения и сценарии сборки для выбранной конфигурации. **Это не готовый APK и не подтверждение работоспособности на устройстве.** Проект в текущем состоянии не реализует все запрошенные протоколы.

- Package: ${pkg}
- minSdkVersion: 19
- targetSdkVersion: ${targetSdkVersion}
- ABI: ${config.targetAbi}
- Встроенных профилей: ${profiles.length}

## Текущий статус протоколов

| Протокол | Путь в проекте | Ограничение |
| --- | --- | --- |
| SOCKS5 | HEV SOCKS5 tunnel через JNI, класс hev.htproxy.TProxyService | Нужны успешная native-сборка и тест на устройстве API 19. |
| Shadowsocks / VLESS / Trojan / VMess | Парсер профилей есть; Xray binary для API 19 не включён | Эти профили не подключаются в API 19 сборке. Текущие upstream build-примеры Xray для Android ориентированы на 64-битные ABI; 32-битные armeabi-v7a/x86 здесь не подтверждены. |
| WireGuard | wireguard-go Android JNI, передача TUN fd и protect() UDP sockets | Требуются совместимые NDK/Go native builds и проверка трафика на API 19; одной компиляции недостаточно. |
| OpenVPN | Не реализован | Нет Android adapter, передающего TUN fd и защищающего сокеты; попытка подключения завершается ошибкой. |
| L2TP/IPsec PSK | Переход в системные настройки Android | Профиль надо создать и подключить вручную; приложение не управляет системным racoon/mtpd. |

Android 4.4.4 не предоставляет стороннему приложению системный VPN lockdown; маршрутизация из VpnService не гарантирует защиту от утечки при остановке туннеля.

## Сборка native engines

Нужны Git, curl, Android NDK с поддержкой API 19 и Go:

- WireGuard Android JNI: Go 1.24.3 или новее.
- HEV собирается через ndk-build для выбранных 32-битных ABI.
- Xray-core не собирается и не включается: для API 19 доступны только 32-битные ABI, а опубликованные upstream-примеры сборки Xray для Android не подтверждают эти target ABI. Поддержка может быть заявлена только после появления и проверки совместимого бинарного файла.

Сценарий закрепляет конкретные upstream revisions, помещает библиотеки в app/src/main/jniLibs, сохраняет лицензионные тексты в app/src/main/assets/third-party-licenses и скачивает Mozilla CA bundle, если эта опция включена:

~~~bash
export ANDROID_NDK_HOME=/path/to/android-ndk
chmod +x scripts/build-native.sh scripts/build-apk.sh
./scripts/build-native.sh
~~~

Используются HEV f07a24852ef48b90173d2621633e798db0365e75 и WireGuard Android e7b3a3c118836e112620b1302a8ba1873ad4daac. Xray-core не включается в API 19 сборку, а OpenVPN Android adapter отсутствует. Лицензионные тексты собранных компонентов находятся в third-party-licenses/README.txt.

Сборка OpenVPN намеренно не подменяется произвольным CLI-файлом: для неё нужен отдельный Android TUN/protect adapter. Включение пункта OpenVPN в настройках не добавляет такой adapter.

## Сборка APK

Для Gradle нужен JDK 8 или 11 и версия Gradle, совместимая с Android Gradle Plugin 4.2.2 (рекомендуется JDK 11 и Gradle 6.7.1). Установите Android SDK Platform ${compileSdkVersion} и Build-Tools 29.0.3:

~~~bash
export ANDROID_HOME=/path/to/android-sdk
./scripts/build-apk.sh
~~~

Генератор не включает готовый APK или нативные библиотеки: их создают предыдущие команды сборки. Сценарий собирает Debug APK. Даже успешная компиляция не подтверждает работу VPN-трафика — перед распространением проверьте установку, запуск и каждый нужный протокол на реальном Android 4.4.4 устройстве.

## Данные профилей и безопасность

Профили, включённые при экспорте, сохраняются в app/src/main/assets/profiles/index.json. Удалите этот файл/секреты перед распространением APK, если не хотите встраивать пароли и ключи в пакет. Локальное хранилище пытается шифровать секреты через AndroidKeyStore, но при ошибке KeyStore текущая реализация сохраняет их открытым текстом; это не следует считать защищённым хранилищем. Встроенная копия профиля в assets всегда остаётся незашифрованной.
`,
  });

  return files;
}
