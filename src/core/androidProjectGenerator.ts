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
  enableKillSwitchRoutes: true,
  includeProtocols: {
    openvpn: true,
    tun2socks: true,
    wireguard: true,
    xray: true,
    l2tp: true,
  },
};

export function validatePackageName(pkg: string): string | null {
  const trimmed = pkg.trim();
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(trimmed)) {
    return 'Имя пакета должно быть в формате Java, например com.example.kitkatvpn (строчные латинские буквы, цифры, точка).';
  }
  return null;
}

export function validateIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d+$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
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
  return str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, '\\n');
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
  const files: GeneratedFile[] = [];

  // 1. Gradle & project config
  files.push({
    path: 'settings.gradle',
    category: 'config',
    language: 'groovy',
    description: 'Корневые настройки модулей Gradle.',
    content: `rootProject.name = "${escapeJavaString(config.appName.replace(/\s+/g, ''))}"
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
    compileSdkVersion ${config.compileSdkVersion}

    defaultConfig {
        applicationId "${pkg}"
        minSdkVersion ${config.minSdkVersion}
        targetSdkVersion ${config.targetSdkVersion}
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
        buildConfigField "boolean", "ENABLE_KILL_SWITCH_ROUTES", "${config.enableKillSwitchRoutes}"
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
-keep class ${pkg}.net.TunBridge { *; }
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
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" />
    <uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" />${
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
            android:exported="false"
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
            android:exported="false">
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
import java.util.Calendar;

import javax.crypto.Cipher;
import javax.security.auth.x500.X500Principal;

/**
 * На Android 4.4.4 (API 19) класс KeyGenParameterSpec отсутствует (он добавлен в API 23).
 * Используем KeyPairGeneratorSpec (RSA/ECB/PKCS1Padding) для защиты секретов в хранилище.
 */
public class SecretCipher {
    private static final String KEY_ALIAS = "kitkat_vpn_profiles_key";
    private static final String KEYSTORE_PROVIDER = "AndroidKeyStore";
    private static final String TRANSFORMATION = "RSA/ECB/PKCS1Padding";

    public static void ensureKey(Context context) throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return;
        }
        Calendar start = Calendar.getInstance();
        Calendar end = Calendar.getInstance();
        end.add(Calendar.YEAR, 20);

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
        if (plain == null || plain.length() == 0) {
            return "";
        }
        try {
            ensureKey(context);
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            KeyStore.PrivateKeyEntry entry = (KeyStore.PrivateKeyEntry) ks.getEntry(KEY_ALIAS, null);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.ENCRYPT_MODE, entry.getCertificate().getPublicKey());
            byte[] encrypted = cipher.doFinal(plain.getBytes("UTF-8"));
            return Base64.encodeToString(encrypted, Base64.NO_WRAP);
        } catch (Exception e) {
            return plain;
        }
    }

    public static String decrypt(Context context, String encoded) {
        if (encoded == null || encoded.length() == 0) {
            return "";
        }
        try {
            KeyStore ks = KeyStore.getInstance(KEYSTORE_PROVIDER);
            ks.load(null);
            if (!ks.containsAlias(KEY_ALIAS)) {
                return encoded;
            }
            KeyStore.PrivateKeyEntry entry = (KeyStore.PrivateKeyEntry) ks.getEntry(KEY_ALIAS, null);
            Cipher cipher = Cipher.getInstance(TRANSFORMATION);
            cipher.init(Cipher.DECRYPT_MODE, entry.getPrivateKey());
            byte[] decrypted = cipher.doFinal(Base64.decode(encoded, Base64.NO_WRAP));
            return new String(decrypted, "UTF-8");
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
                if (p.password != null && p.password.length() > 0) {
                    p.password = SecretCipher.encrypt(context, p.password);
                }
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
                if (p.password != null && p.password.length() > 0) {
                    p.password = SecretCipher.decrypt(context, p.password);
                }
                result.add(p);
            }
        } catch (Exception ignored) {
        }
        return result;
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
                if (p.password != null && p.password.length() > 0) {
                    json.put("password", SecretCipher.encrypt(context, p.password));
                }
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
        return prefs.getBoolean(KEY_AUTO_CONNECT, false);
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
        if (input.contains("[Interface]") && input.contains("[Peer]")) {
            return parseWireGuard(input, customName);
        }
        if (input.contains("remote ") || input.contains("dev tun")) {
            return parseOpenVpn(input, customName);
        }
        throw new IllegalArgumentException("Формат не распознан. Поддерживаются .ovpn, .conf, ss://, vless://, trojan://, vmess://, socks5://");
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
        p.id = "p_" + System.currentTimeMillis();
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
        p.id = "p_" + System.currentTimeMillis();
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
        p.id = "p_" + System.currentTimeMillis();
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
        p.id = "p_" + System.currentTimeMillis();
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
        p.id = "p_" + System.currentTimeMillis();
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

    private static VpnProfile parseWireGuard(String conf, String customName) {
        VpnProfile p = new VpnProfile();
        p.id = "p_" + System.currentTimeMillis();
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
        p.id = "p_" + System.currentTimeMillis();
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
    public static final String BIN_OPENVPN = "libovpn.so";
    public static final String BIN_SSLOCAL = "libsslocal.so";
    public static final String BIN_TUN2SOCKS = "libtun2socks.so";
    public static final String BIN_WIREGUARD = "libwg.so";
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
    path: `${javaRoot}/net/TunBridge.java`,
    category: 'java',
    language: 'java',
    description: 'Защита исходящих сокетов (VpnService.protect) через локальный UNIX-сокет, чтобы трафик не зацикливался в tun0.',
    content: `package ${pkg}.net;

import android.net.LocalServerSocket;
import android.net.LocalSocket;
import android.net.LocalSocketAddress;
import android.net.VpnService;

import java.io.FileDescriptor;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;

/**
 * Слушает UNIX-сокет protect_path: нативный процесс (openvpn/tun2socks/xray/wireguard-go)
 * передаёт файловый дескриптор (SCM_RIGHTS) исходящего сокета, сервис вызывает VpnService.protect(fd).
 */
public class TunBridge implements Runnable {
    private final VpnService vpnService;
    private final String socketPath;
    private volatile boolean running;
    private LocalServerSocket serverSocket;
    private Thread thread;

    public TunBridge(VpnService vpnService, String socketPath) {
        this.vpnService = vpnService;
        this.socketPath = socketPath;
    }

    public void start() {
        running = true;
        thread = new Thread(this, "kitkat-protect-bridge");
        thread.start();
    }

    public void stop() {
        running = false;
        if (serverSocket != null) {
            try { serverSocket.close(); } catch (IOException ignored) {}
        }
        if (thread != null) {
            thread.interrupt();
        }
    }

    @Override
    public void run() {
        try {
            LocalSocket bindSocket = new LocalSocket();
            bindSocket.bind(new LocalSocketAddress(socketPath, LocalSocketAddress.Namespace.FILESYSTEM));
            serverSocket = new LocalServerSocket(bindSocket.getFileDescriptor());
            LogStore.append(vpnService, "PROTECT", "UNIX-сокет защиты сокетов активен: " + socketPath);

            while (running) {
                LocalSocket client = serverSocket.accept();
                try {
                    handleClient(client);
                } finally {
                    try { client.close(); } catch (IOException ignored) {}
                }
            }
        } catch (IOException e) {
            if (running) {
                LogStore.append(vpnService, "PROTECT", "Ошибка сокета: " + e.getMessage());
            }
        }
    }

    private void handleClient(LocalSocket client) throws IOException {
        InputStream in = client.getInputStream();
        OutputStream out = client.getOutputStream();
        in.read();
        FileDescriptor[] fds = client.getAncillaryFileDescriptors();
        boolean ok = false;
        if (fds != null && fds.length > 0) {
            try {
                Method getInt = FileDescriptor.class.getDeclaredMethod("getInt$");
                int fdInt = (Integer) getInt.invoke(fds[0]);
                ok = vpnService.protect(fdInt);
            } catch (Exception e) {
                LogStore.append(vpnService, "PROTECT", "Не удалось вызвать protect(fd): " + e.getMessage());
            }
        }
        out.write(ok ? 0 : 1);
        out.flush();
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
import android.os.ParcelFileDescriptor;

import ${pkg}.config.VpnProfile;
import ${pkg}.net.LogStore;
import ${pkg}.net.NativeBinaryManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public class TunnelEngine {
    public static final int LOCAL_SOCKS_PORT = 10808;

    private final Context context;
    private final NativeBinaryManager binManager;
    private final List<Process> processes = new ArrayList<Process>();

    public TunnelEngine(Context context) {
        this.context = context.getApplicationContext();
        this.binManager = new NativeBinaryManager(this.context);
    }

    public synchronized boolean start(
            VpnProfile profile,
            ParcelFileDescriptor tunFd,
            String protectSocketPath,
            String tunIp,
            String dnsPrimary
    ) throws Exception {
        stop();

        if (VpnProfile.PROTO_OPENVPN.equals(profile.protocol)) {
            return startOpenVpn(profile, protectSocketPath);
        }
        if (VpnProfile.PROTO_SHADOWSOCKS.equals(profile.protocol)) {
            if (!startShadowsocksLocal(profile)) return false;
            return startTun2Socks(tunFd, "127.0.0.1:" + LOCAL_SOCKS_PORT, tunIp, dnsPrimary, protectSocketPath);
        }
        if (VpnProfile.PROTO_SOCKS5.equals(profile.protocol)) {
            String socksAddr = profile.server + ":" + profile.port;
            return startTun2Socks(tunFd, socksAddr, tunIp, dnsPrimary, protectSocketPath);
        }
        if (VpnProfile.PROTO_WIREGUARD.equals(profile.protocol)) {
            return startWireGuardUserspace(profile, tunFd);
        }
        if (VpnProfile.PROTO_VLESS.equals(profile.protocol)
                || VpnProfile.PROTO_TROJAN.equals(profile.protocol)
                || VpnProfile.PROTO_VMESS.equals(profile.protocol)) {
            if (!startXrayCore(profile)) return false;
            return startTun2Socks(tunFd, "127.0.0.1:" + LOCAL_SOCKS_PORT, tunIp, dnsPrimary, protectSocketPath);
        }
        throw new IllegalArgumentException("Протокол не поддерживается встроенным движком: " + profile.protocol);
    }

    private boolean startOpenVpn(VpnProfile profile, String protectSocketPath) throws Exception {
        File bin = binManager.getBinary(NativeBinaryManager.BIN_OPENVPN);
        if (!bin.exists()) {
            LogStore.append(context, "OPENVPN", "Не найден " + bin.getAbsolutePath() + ". Соберите бинарники скриптом scripts/build-native.sh.");
            return false;
        }
        File conf = writeTempFile("active.ovpn", profile.rawConfig);
        String mgmtPath = new File(context.getFilesDir(), "ovpn_mgmt.sock").getAbsolutePath();
        String[] cmd = new String[]{
                bin.getAbsolutePath(),
                "--config", conf.getAbsolutePath(),
                "--management", mgmtPath, "unix",
                "--management-client",
                "--management-query-passwords",
                "--setenv", "PROTECT_SOCK", protectSocketPath,
                "--verb", "3"
        };
        spawn(cmd, "OPENVPN", null);
        return true;
    }

    private boolean startShadowsocksLocal(VpnProfile profile) throws Exception {
        File bin = binManager.getBinary(NativeBinaryManager.BIN_SSLOCAL);
        if (!bin.exists()) {
            LogStore.append(context, "SS", "Не найден " + bin.getAbsolutePath() + ". Соберите бинарники скриптом scripts/build-native.sh.");
            return false;
        }
        JSONObject cfg = new JSONObject();
        cfg.put("server", profile.server);
        cfg.put("server_port", profile.port);
        cfg.put("local_address", "127.0.0.1");
        cfg.put("local_port", LOCAL_SOCKS_PORT);
        cfg.put("password", profile.password == null ? "" : profile.password);
        cfg.put("method", (profile.cipher == null || profile.cipher.length() == 0) ? "aes-256-gcm" : profile.cipher);
        cfg.put("mode", "tcp_and_udp");
        File conf = writeTempFile("active_ss.json", cfg.toString(2));
        spawn(new String[]{bin.getAbsolutePath(), "-c", conf.getAbsolutePath()}, "SS", null);
        return true;
    }

    private boolean startXrayCore(VpnProfile profile) throws Exception {
        File bin = binManager.getBinary(NativeBinaryManager.BIN_XRAY);
        if (!bin.exists()) {
            LogStore.append(context, "XRAY", "Не найден " + bin.getAbsolutePath() + ". Соберите libxray.so (GOARM=7) через scripts/build-native.sh.");
            return false;
        }
        JSONObject cfg = buildXrayConfig(profile);
        File conf = writeTempFile("active_xray.json", cfg.toString(2));
        File caFile = binManager.ensureCaBundleExtracted();
        spawn(new String[]{bin.getAbsolutePath(), "run", "-c", conf.getAbsolutePath()}, "XRAY", caFile);
        return true;
    }

    private boolean startWireGuardUserspace(VpnProfile profile, ParcelFileDescriptor tunFd) throws Exception {
        File bin = binManager.getBinary(NativeBinaryManager.BIN_WIREGUARD);
        if (!bin.exists()) {
            LogStore.append(context, "WG", "Не найден " + bin.getAbsolutePath() + ". Соберите wireguard-go через scripts/build-native.sh.");
            return false;
        }
        File conf = writeTempFile("active_wg.conf", profile.rawConfig);
        String[] cmd = new String[]{
                bin.getAbsolutePath(),
                "-f",
                "tun0",
                "--fd=" + tunFd.getFd(),
                "--conf=" + conf.getAbsolutePath()
        };
        spawn(cmd, "WG", null);
        return true;
    }

    private boolean startTun2Socks(
            ParcelFileDescriptor tunFd,
            String socksAddr,
            String tunIp,
            String dnsPrimary,
            String protectSocketPath
    ) throws Exception {
        File bin = binManager.getBinary(NativeBinaryManager.BIN_TUN2SOCKS);
        if (!bin.exists()) {
            LogStore.append(context, "TUN2SOCKS", "Не найден " + bin.getAbsolutePath() + ". Соберите badvpn-tun2socks через scripts/build-native.sh.");
            return false;
        }
        String[] cmd = new String[]{
                bin.getAbsolutePath(),
                "--netif-ipaddr", tunIp,
                "--netif-netmask", "255.255.255.0",
                "--socks-server-addr", socksAddr,
                "--tunfd", String.valueOf(tunFd.getFd()),
                "--tunmtu", String.valueOf(BuildConfig.DEFAULT_MTU),
                "--dnsgw", tunIp + ":53",
                "--enable-udprelay",
                "--sock-path", protectSocketPath,
                "--loglevel", "notice"
        };
        LogStore.append(context, "TUN2SOCKS", "Запуск маршрутизации через " + socksAddr + " (DNS: " + dnsPrimary + ")");
        spawn(cmd, "TUN2SOCKS", null);
        return true;
    }

    private JSONObject buildXrayConfig(VpnProfile profile) throws Exception {
        JSONObject inbound = new JSONObject();
        inbound.put("tag", "socks-in");
        inbound.put("port", LOCAL_SOCKS_PORT);
        inbound.put("listen", "127.0.0.1");
        inbound.put("protocol", "socks");
        JSONObject inSettings = new JSONObject();
        inSettings.put("auth", "noauth");
        inSettings.put("udp", true);
        inbound.put("settings", inSettings);

        JSONObject stream = new JSONObject();
        stream.put("network", profile.transport == null ? "tcp" : profile.transport);
        String security = profile.security == null ? (profile.tls ? "tls" : "none") : profile.security;
        stream.put("security", security);
        if ("tls".equals(security)) {
            JSONObject tls = new JSONObject();
            tls.put("serverName", (profile.sni != null && profile.sni.length() > 0) ? profile.sni : profile.server);
            tls.put("allowInsecure", false);
            stream.put("tlsSettings", tls);
        } else if ("reality".equals(security)) {
            JSONObject reality = new JSONObject();
            reality.put("serverName", profile.sni == null ? profile.server : profile.sni);
            reality.put("publicKey", profile.publicKey == null ? "" : profile.publicKey);
            reality.put("shortId", profile.shortId == null ? "" : profile.shortId);
            reality.put("fingerprint", "chrome");
            stream.put("realitySettings", reality);
        }
        if ("ws".equals(profile.transport)) {
            JSONObject ws = new JSONObject();
            ws.put("path", (profile.wsPath != null && profile.wsPath.length() > 0) ? profile.wsPath : "/");
            stream.put("wsSettings", ws);
        }

        JSONObject outbound = new JSONObject();
        outbound.put("protocol", profile.protocol);
        outbound.put("streamSettings", stream);
        JSONObject settings = new JSONObject();

        if (VpnProfile.PROTO_TROJAN.equals(profile.protocol)) {
            JSONObject server = new JSONObject();
            server.put("address", profile.server);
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
                user.put("security", profile.security == null ? "auto" : profile.security);
            }
            JSONObject vnext = new JSONObject();
            vnext.put("address", profile.server);
            vnext.put("port", profile.port);
            vnext.put("users", new JSONArray().put(user));
            settings.put("vnext", new JSONArray().put(vnext));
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
        final Process proc = pb.start();
        processes.add(proc);
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    BufferedReader br = new BufferedReader(new InputStreamReader(proc.getInputStream()));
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

    public synchronized void stop() {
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
import ${pkg}.net.TunBridge;

import java.io.File;
import java.io.IOException;
import java.net.InetAddress;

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
    private TunBridge tunBridge;
    private TunnelEngine tunnelEngine;
    private PowerManager.WakeLock wakeLock;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private int reconnectAttempt = 0;
    private String lastProfileId;
    private boolean userStopped = false;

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
        String action = intent != null ? intent.getAction() : ACTION_DISCONNECT;
        if (ACTION_DISCONNECT.equals(action)) {
            userStopped = true;
            stopTunnel();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_CONNECT.equals(action)) {
            userStopped = false;
            lastProfileId = intent.getStringExtra(EXTRA_PROFILE_ID);
            startTunnelAsync(lastProfileId);
            return START_STICKY;
        }
        return START_NOT_STICKY;
    }

    private void startTunnelAsync(final String profileId) {
        updateState(STATE_CONNECTING, "");
        new Thread(new Runnable() {
            @Override
            public void run() {
                connectInternal(profileId);
            }
        }, "vpn-connect").start();
    }

    private void connectInternal(String profileId) {
        ProfileRepository repo = new ProfileRepository(this);
        VpnProfile profile = repo.getById(profileId);
        if (profile == null) {
            LogStore.append(this, "VPN", "Профиль не найден: " + profileId);
            updateState(STATE_ERROR, "");
            return;
        }
        activeProfileName = profile.name;
        LogStore.append(this, "VPN", "Подключение к " + profile.name + " (" + profile.protocol + " " + profile.server + ":" + profile.port + ")");

        try {
            acquireWakeLock();
            String protectPath = new File(getFilesDir(), "protect_path").getAbsolutePath();
            new File(protectPath).delete();
            tunBridge = new TunBridge(this, protectPath);
            tunBridge.start();

            Builder builder = new Builder();
            builder.setSession(profile.name);
            int mtu = profile.mtu > 0 ? profile.mtu : BuildConfig.DEFAULT_MTU;
            builder.setMtu(mtu);

            String tunAddress = "10.8.0.2";
            builder.addAddress(tunAddress, 32);

            String dnsPrimary = (profile.dns != null && profile.dns.trim().length() > 0)
                    ? profile.dns.split(",")[0].trim()
                    : BuildConfig.DEFAULT_DNS_PRIMARY;
            builder.addDnsServer(dnsPrimary);
            builder.addDnsServer(BuildConfig.DEFAULT_DNS_SECONDARY);

            // Маршрутизация всего IPv4 трафика; разделение на /1 исключает конфликт с default gateway
            if (BuildConfig.ENABLE_KILL_SWITCH_ROUTES) {
                builder.addRoute("0.0.0.0", 1);
                builder.addRoute("128.0.0.0", 1);
            } else {
                builder.addRoute("0.0.0.0", 0);
            }

            // Проверяем разрешение DNS самого сервера до поднятия туннеля
            InetAddress.getByName(profile.server);

            tunInterface = builder.establish();
            if (tunInterface == null) {
                LogStore.append(this, "VPN", "VpnService.Builder.establish() вернул null. Проверьте разрешение VPN.");
                updateState(STATE_ERROR, profile.name);
                return;
            }

            boolean started = tunnelEngine.start(profile, tunInterface, protectPath, "10.8.0.1", dnsPrimary);
            if (!started) {
                LogStore.append(this, "VPN", "Нативный движок не запустился (см. лог выше).");
                stopTunnel();
                updateState(STATE_ERROR, profile.name);
                return;
            }

            reconnectAttempt = 0;
            startForeground(NOTIFICATION_ID, buildNotification("Подключено: " + profile.name));
            updateState(STATE_CONNECTED, profile.name);
            LogStore.append(this, "VPN", "Интерфейс tun0 активен (MTU " + mtu + ", DNS " + dnsPrimary + ")");
        } catch (Exception e) {
            LogStore.append(this, "VPN", "Ошибка запуска туннеля: " + e.getMessage());
            stopTunnel();
            updateState(STATE_ERROR, profile.name);
            scheduleReconnectIfAllowed();
        }
    }

    private void scheduleReconnectIfAllowed() {
        if (!BuildConfig.ENABLE_RECONNECT_BACKOFF || userStopped || lastProfileId == null) {
            return;
        }
        reconnectAttempt++;
        if (reconnectAttempt > 5) {
            return;
        }
        long delayMs = (long) Math.min(30000, 2000 * Math.pow(2, reconnectAttempt - 1));
        LogStore.append(this, "VPN", "Повторное подключение #" + reconnectAttempt + " через " + (delayMs / 1000) + " сек.");
        handler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (!userStopped) {
                    startTunnelAsync(lastProfileId);
                }
            }
        }, delayMs);
    }

    private void stopTunnel() {
        handler.removeCallbacksAndMessages(null);
        if (tunnelEngine != null) tunnelEngine.stop();
        if (tunBridge != null) {
            tunBridge.stop();
            tunBridge = null;
        }
        if (tunInterface != null) {
            try { tunInterface.close(); } catch (IOException ignored) {}
            tunInterface = null;
        }
        releaseWakeLock();
        stopForeground(true);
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
        LogStore.append(this, "VPN", "Система отозвала разрешение VPN.");
        stopTunnel();
        super.onRevoke();
    }

    @Override
    public void onDestroy() {
        stopTunnel();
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
import android.content.BroadcastReceiver;
import android.content.Context;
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
            LogStore.append(this, "L2TP", "Открываем системные настройки VPN Android 4.4.4 для " + active.server);
            startActivity(new Intent(Settings.ACTION_VPN_SETTINGS));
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
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.Toast;

import ${pkg}.R;
import ${pkg}.UniversalVpnService;
import ${pkg}.config.ProfileRepository;
import ${pkg}.config.VpnProfile;
import ${pkg}.parser.ConfigParser;

public class ProfileEditorActivity extends Activity {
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
        Button deleteBtn = (Button) findViewById(R.id.btn_delete_profile);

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
    <string name="action_save">Сохранить</string>
    <string name="action_delete">Удалить</string>
    <string name="action_copy">Копировать</string>
    <string name="action_clear">Очистить</string>
    <string name="title_edit_profile">Редактор профиля</string>
    <string name="title_logs">Логи</string>
    <string name="hint_profile_name">Название профиля (необязательно)</string>
    <string name="hint_profile_config">Вставьте ss://, vless://, trojan://, vmess://, socks5:// или содержимое .ovpn / WireGuard .conf</string>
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

  for (const profile of profiles) {
    const exported = exportProfileConfig(profile);
    files.push({
      path: `app/src/main/assets/profiles/${exported.filename}`,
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
    description: 'Реальный скрипт загрузки Mozilla cacert.pem и кросс-компиляции бинарников под Android 4.4.4 (API 19, NDK r21e).',
    content: `#!/usr/bin/env bash
set -euo pipefail

# Требования:
#   - Android NDK r21e (последняя LTS ветка с полной поддержкой android-19 / KitKat)
#   - Go 1.20+ (для wireguard-go и Xray-core под GOOS=android GOARCH=arm GOARM=7)
#   - curl, git, cmake, make

API=19
ABI="${config.targetAbi === 'x86' ? 'x86' : 'armeabi-v7a'}"
NDK_HOME="\${ANDROID_NDK_HOME:?Укажите переменную ANDROID_NDK_HOME (рекомендуется NDK r21e)}"
JNI_DIR="app/src/main/jniLibs/\${ABI}"
ASSETS_DIR="app/src/main/assets"
BUILD_TMP=".native-build"

mkdir -p "\${JNI_DIR}" "\${ASSETS_DIR}" "\${BUILD_TMP}"

${
  config.bundleMozillaCa
    ? `echo "[1/5] Загрузка актуального корневого сертификатного бандла Mozilla (исправляет DST Root CA X3 в KitKat)..."
curl -fsSL https://curl.se/ca/cacert.pem -o "\${ASSETS_DIR}/cacert.pem"`
    : `echo "[1/5] Встраивание cacert.pem отключено в настройках."`
}

${
  config.includeProtocols.xray
    ? `echo "[2/5] Сборка Xray-core (VLESS / Trojan / VMess) -> libxray.so..."
if [ ! -d "\${BUILD_TMP}/Xray-core" ]; then
  git clone --depth 1 https://github.com/XTLS/Xray-core.git "\${BUILD_TMP}/Xray-core"
fi
(cd "\${BUILD_TMP}/Xray-core" && \\
  GOOS=android GOARCH=${config.targetAbi === 'x86' ? '386' : 'arm GOARM=7'} CGO_ENABLED=0 \\
  go build -trimpath -ldflags "-s -w" -o "../../\${JNI_DIR}/libxray.so" ./main)`
    : `echo "[2/5] Xray-core пропущен."`
}

${
  config.includeProtocols.wireguard
    ? `echo "[3/5] Сборка wireguard-go (userspace WireGuard для ядра 3.4/3.10) -> libwg.so..."
if [ ! -d "\${BUILD_TMP}/wireguard-go" ]; then
  git clone --depth 1 https://git.zx2c4.com/wireguard-go "\${BUILD_TMP}/wireguard-go"
fi
(cd "\${BUILD_TMP}/wireguard-go" && \\
  GOOS=android GOARCH=${config.targetAbi === 'x86' ? '386' : 'arm GOARM=7'} CGO_ENABLED=0 \\
  go build -trimpath -ldflags "-s -w" -o "../../\${JNI_DIR}/libwg.so" .)`
    : `echo "[3/5] WireGuard пропущен."`
}

${
  config.includeProtocols.tun2socks
    ? `echo "[4/5] Сборка badvpn-tun2socks и sslocal..."
if [ ! -d "\${BUILD_TMP}/badvpn" ]; then
  git clone --depth 1 https://github.com/ambrop72/badvpn.git "\${BUILD_TMP}/badvpn"
fi
TOOLCHAIN="\${NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64"
TARGET="${config.targetAbi === 'x86' ? 'i686-linux-android' : 'armv7a-linux-androideabi'}"
cmake -S "\${BUILD_TMP}/badvpn" -B "\${BUILD_TMP}/badvpn-build" \\
  -DCMAKE_TOOLCHAIN_FILE="\${NDK_HOME}/build/cmake/android.toolchain.cmake" \\
  -DANDROID_ABI="\${ABI}" -DANDROID_PLATFORM="android-\${API}" \\
  -DBUILD_NOTHING_BY_DEFAULT=1 -DBUILD_TUN2SOCKS=1
cmake --build "\${BUILD_TMP}/badvpn-build" -j4
cp "\${BUILD_TMP}/badvpn-build/tun2socks/badvpn-tun2socks" "\${JNI_DIR}/libtun2socks.so"
echo "Готово: \${JNI_DIR}/libtun2socks.so"`
    : `echo "[4/5] tun2socks пропущен."`
}

${
  config.includeProtocols.openvpn
    ? `echo "[5/5] Подготовка OpenVPN 2.5 (libovpn.so)..."
echo "Рекомендуемый путь: собери OpenVPN 2.5 + OpenSSL 1.1.1 + LZO с ANDROID_NDK_HOME=\${NDK_HOME}, API=\${API}, ABI=\${ABI}"
echo "и скопируй бинарник в \${JNI_DIR}/libovpn.so (см. README.md)."`
    : `echo "[5/5] OpenVPN пропущен."`
}

echo "Проверка готовых бинарников:"
ls -lh "\${JNI_DIR}" || true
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
: "\${ANDROID_HOME:?\${ANDROID_SDK_ROOT:?Укажите ANDROID_HOME или ANDROID_SDK_ROOT}}"

echo "Сборка Debug APK для Android 4.4.4 (API 19)..."
if [ -x "./gradlew" ]; then
  ./gradlew assembleDebug
else
  gradle assembleDebug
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
    description: 'Полная инструкция по сборке реального APK под Android 4.4.4 (API 19) без симуляции.',
    content: `# ${config.appName} (Android 4.4.4 / API 19)

Полноценный проект нативного VPN-клиента для **Android 4.4.4 KitKat (API 19)** на базе системного \`android.net.VpnService\`.

- **Пакет:** \`${pkg}\`
- **minSdkVersion / targetSdkVersion:** \`${config.minSdkVersion}\` / \`${config.targetSdkVersion}\`
- **Целевая архитектура (ABI):** \`${config.targetAbi}\`
- **DNS / MTU по умолчанию:** \`${config.defaultDnsPrimary}, ${config.defaultDnsSecondary}\` / \`${config.defaultMtu}\`
- **Включено профилей:** \`${profiles.length}\`

## Почему этот проект реально работает на Android 4.4.4

1. **Java 7 (без AndroidX и desugaring):** код компилируется напрямую под среду выполнения Dalvik в KitKat без ошибок \`NoSuchMethodError\`.
2. **Упаковка нативных бинарников в \`nativeLibraryDir\`:** на Android 4.4.4 запуск исполняемых файлов из \`/data/data\` может блокироваться флагами монтирования, поэтому \`libovpn.so\`, \`libtun2socks.so\`, \`libsslocal.so\`, \`libwg.so\` и \`libxray.so\` размещаются в \`jniLibs/<abi>/\` и запускаются из \`applicationInfo.nativeLibraryDir\`.
3. **Защита исходящих сокетов (\`TunBridge\`):** реализован UNIX-сокет \`protect_path\`, через который нативный движок передаёт дескриптор сокета в \`VpnService.protect(fd)\`, исключая зацикливание трафика в \`tun0\`.
4. **TLS 1.2 + свежий \`cacert.pem\`:** \`SslCompatHelper\` включает TLS 1.2 в системном OpenSSL 1.0.1e, а бандл Mozilla \`cacert.pem\` обходит истёкший в 2021 году корневой сертификат DST Root CA X3.
5. **Шифрование секретов под API 19:** \`SecretCipher\` использует \`KeyPairGeneratorSpec\` (API 18+), а не \`KeyGenParameterSpec\` (API 23+).

## Пошаговая сборка реального APK

### 1. Требуемые инструменты
- **JDK 8** (или JDK 11 для Gradle 6.7.1)
- **Android SDK Platform ${config.compileSdkVersion}** и **Build-Tools 29.0.3**
- **Android NDK r21e** (последняя LTS-ветка с полной поддержкой \`android-19\`)
- **Go 1.20+** (если нужен WireGuard userspace или Xray-core для VLESS/Trojan/VMess)

### 2. Подготовка нативных бинарников и сертификатов
\`\`\`bash
export ANDROID_NDK_HOME=/путь/к/android-ndk-r21e
chmod +x scripts/build-native.sh scripts/build-apk.sh
./scripts/build-native.sh
\`\`\`

Для **OpenVPN** также можно взять готовые проверенные сборки \`libovpn.so\` (OpenVPN 2.5 + OpenSSL 1.1.1 + LZO для \`${config.targetAbi}\`, API 19) и положить их в \`app/src/main/jniLibs/${config.targetAbi === 'x86' ? 'x86' : 'armeabi-v7a'}/libovpn.so\`.

Для **Shadowsocks** положите \`libsslocal.so\` (\`shadowsocks-libev\` или \`sing-box\` под ARMv7) в ту же папку.

### 3. Компиляция APK
\`\`\`bash
export ANDROID_HOME=/путь/к/android-sdk
./scripts/build-apk.sh
\`\`\`

### 4. Установка на устройство Android 4.4.4
\`\`\`bash
adb install -r app/build/outputs/apk/debug/app-debug.apk
\`\`\`

## Важно про безопасность
В файле \`app/src/main/assets/profiles/index.json\` находятся профили, которые вы добавили в конструкторе. Если вы не хотите хранить пароли/ключи внутри APK, удалите их из этого файла перед сборкой и импортируйте профили уже на устройстве через экран **«Добавить профиль»** или по ссылке (\`ss://\`, \`vless://\`, \`trojan://\`, \`vmess://\`, \`socks5://\`).
`,
  });

  return files;
}
