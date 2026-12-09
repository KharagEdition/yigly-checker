import java.net.URI
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)

    id("kotlin-kapt")
    id("com.google.dagger.hilt.android")
    id("com.google.gms.google-services")
    id("com.google.firebase.crashlytics")
}

// Release signing. Priority: ANDROID_KEYSTORE_* environment variables (CI) → untracked
// keystore.properties next to settings.gradle.kts (local release builds) → the debug keystore with a
// warning, so Android Studio builds keep working. A debug-signed bundle can never be uploaded to Play.
val keystoreProps = Properties().apply {
    val file = rootProject.file("keystore.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

fun signingValue(envVar: String, propKey: String): String? =
    providers.environmentVariable(envVar).orNull?.takeIf { it.isNotBlank() }
        ?: keystoreProps.getProperty(propKey)?.takeIf { it.isNotBlank() }

val releaseStoreFile = signingValue("ANDROID_KEYSTORE_PATH", "storeFile")
val releaseStorePassword = signingValue("ANDROID_KEYSTORE_PASSWORD", "storePassword")
val releaseKeyAlias = signingValue("ANDROID_KEY_ALIAS", "keyAlias")
// PKCS12 keystores (the Android Studio default) use one password for store and key, so this one is optional.
val releaseKeyPassword = signingValue("ANDROID_KEY_PASSWORD", "keyPassword") ?: releaseStorePassword
// Amplitude project key (a client-side identifier, but kept out of git): AMPLITUDE_API_KEY env var (CI)
// or amplitudeApiKey in ~/.gradle/gradle.properties. Blank = Amplitude is switched off.
val amplitudeApiKey: String =
    providers.environmentVariable("AMPLITUDE_API_KEY").orNull?.takeIf { it.isNotBlank() }
        ?: providers.gradleProperty("amplitudeApiKey").getOrElse("")

// "Last updated" date on the About line: the date of the commit being built (YYYY-MM-DD, UTC), so every
// build of the same commit shows the same date and the phone's clock never matters. CI may pass
// -PbuildDate=YYYY-MM-DD; without git (a source zip) it falls back to today's UTC date at build time.
val buildDate: String = providers.gradleProperty("buildDate").orNull?.takeIf { it.matches(Regex("""\d{4}-\d{2}-\d{2}""")) }
    ?: runCatching {
        providers.exec {
            commandLine("git", "log", "-1", "--format=%cd", "--date=format-local:%Y-%m-%d")
            environment("TZ", "UTC")
            isIgnoreExitValue = true
        }.standardOutput.asText.get().trim()
    }.getOrNull()?.takeIf { it.matches(Regex("""\d{4}-\d{2}-\d{2}""")) }
    ?: LocalDate.now(ZoneOffset.UTC).toString()

val hasReleaseSigning =releaseStoreFile != null && releaseStorePassword != null &&
        releaseKeyAlias != null && releaseKeyPassword != null

// API the builds talk to. Release: always production. Debug: a backend on this computer (10.0.2.2 is
// the host from the emulator; `npm run dev` in backend/ listens on 3000), so debug builds never spend
// production budget or show up in production data. Point a debug build elsewhere (a phone over ngrok,
// a staging backend) with -PyiglyApiUrl=https://…/v1/ or `yigly.apiUrl=…` in local.properties. On a
// phone over USB: `adb reverse tcp:3000 tcp:3000` and yigly.apiUrl=http://localhost:3000/v1/.
val productionApiUrl = "https://yiglychecker-api-db06ea020fe1.herokuapp.com/v1/"
val localProps = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}
val debugApiUrl = (providers.gradleProperty("yiglyApiUrl").orNull?.takeIf { it.isNotBlank() }
    ?: localProps.getProperty("yigly.apiUrl")?.takeIf { it.isNotBlank() }
    ?: "http://10.0.2.2:3000/v1/")
    .let { if (it.endsWith("/")) it else "$it/" }
    .also { url ->
        // Debug builds allow plain HTTP only to these hosts (src/debug/res/xml/network_security_config.xml).
        val host = URI(url).host
        require(
            url.startsWith("https://") || (url.startsWith("http://") && host in setOf(
                "10.0.2.2",
                "localhost",
                "127.0.0.1"
            ))
        ) {
            "yiglyApiUrl must be https://, or http:// to 10.0.2.2 / localhost / 127.0.0.1 (phone: adb reverse tcp:3000 tcp:3000)."
        }
    }

android {
    namespace = "com.kharagedition.yiglychecker"
    compileSdk = 36
    // Pinned to the NDK preinstalled on GitHub's ubuntu-latest runners (used by ndk.debugSymbolLevel below).
    ndkVersion = "27.3.13750724"

    defaultConfig {
        applicationId = "com.kharagedition.yiglychecker"
        minSdk = 26
        targetSdk = 36
        // CI passes -PversionCode=<n> (and optionally -PversionName=<s>); the defaults keep local builds as before.
        versionCode = providers.gradleProperty("versionCode").map(String::toInt).getOrElse(60)
        versionName = providers.gradleProperty("versionName").getOrElse("1.60")

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

        buildConfigField("String", "AMPLITUDE_API_KEY", "\"$amplitudeApiKey\"")
        buildConfigField("String", "BUILD_DATE", "\"$buildDate\"")
        // Google Play Billing is merged dark (Tashi, 2026-12-09: no store payments for now; payments move
        // to the website later). -PplayBillingEnabled=true builds with the price page and purchases on.
        val playBillingEnabled = providers.gradleProperty("playBillingEnabled").map { it == "true" }.getOrElse(false)
        buildConfigField("boolean", "PLAY_BILLING_ENABLED", playBillingEnabled.toString())
        // Invite a friend (docs/billing/REFERRAL.md), also merged dark: -PreferralEnabled=true. The card lives
        // on the price page, so it shows only when Play billing is on too.
        val referralEnabled = providers.gradleProperty("referralEnabled").map { it == "true" }.getOrElse(false)
        buildConfigField("boolean", "REFERRAL_ENABLED", referralEnabled.toString())

        vectorDrawables {
            useSupportLibrary = true
        }
    }

    signingConfigs {
        create("release") {
            if (hasReleaseSigning) {
                storeFile = rootProject.file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            } else {
                logger.warn(
                    "WARNING: release signing is not configured (set the ANDROID_KEYSTORE_* environment " +
                            "variables or create keystore.properties). Using the debug keystore - do NOT upload this build."
                )
                storeFile = file(System.getProperty("user.home") + "/.android/debug.keystore")
                storePassword = "android"
                keyAlias = "androiddebugkey"
                keyPassword = "android"
            }
        }
    }

    buildTypes {
        debug {
            buildConfigField("String", "BASE_URL", "\"$debugApiUrl\"")
            buildConfigField("String", "ENV", "\"dev\"")
            versionNameSuffix = "-dev"
        }
        release {
            getByName("release") {
                ndk {
                    debugSymbolLevel = "FULL"
                }
            }
            buildConfigField("String", "BASE_URL", "\"$productionApiUrl\"")
            buildConfigField("String", "ENV", "\"prod\"")
            isMinifyEnabled = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
        // IEnglishRules: the app talks to Harper in its own process (assistant/rules/HarperService.kt).
        aidl = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = "2.2.0"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    // The keyboard's language models are the same files the iOS keyboard ships (one source of
    // truth): tibetan.ylm (syllable 3-gram, tools/tibetan-lm) and en_US.ygld (LatinIME-style
    // English dictionary, iOS/Tools/EnglishDictionary). They are memory-mapped from the APK, so
    // they must stay uncompressed. The unit tests read the shared fixtures the Swift tests use.
    sourceSets {
        getByName("main") {
            assets.srcDirs(
                "../../../iOS/Keyboard/Resources",
                "../../../iOS/Packages/YiglyCore/Sources/YiglyEnglish/Resources",
                // The Tibetan rules as one JS file, run on the device in QuickJS (assistant/rules/).
                // Generated from the TypeScript by tools/rules-bundle; CI fails when it is stale.
                "../../../shared/rules-bundle"
            )
        }
        // The on-device parity test (HarperDeviceParityTest) reads the English fixture from its assets.
        getByName("androidTest") {
            assets.srcDirs("../../../shared/rule-fixtures")
        }
        getByName("test") {
            resources.srcDirs(
                "../../../shared/keyboard-fixtures",
                "../../../shared/rule-fixtures",
                "../../../shared/rules-bundle"
            )
        }
    }
    androidResources {
        noCompress += listOf("ylm", "ygld")
    }

    // Disable language resource splitting for Android App Bundle
    // This ensures all language resources are included in the installed app,
    // allowing in-app language switching to work properly in release builds.
    bundle {
        language {
            @Suppress("UNSTABLE_CONFIGURATION")
            enableSplit = false
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {

    // Core Android
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.activity.compose)

    // Compose
    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)

    // Navigation
    implementation(libs.androidx.navigation.compose)

    // Hilt
    implementation(libs.hilt.android)
    kapt(libs.hilt.android.compiler)
    implementation(libs.androidx.hilt.navigation.compose)

    // Coroutines
    implementation(libs.kotlinx.coroutines.android)

    // Lifecycle
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    // App foreground/background for the event tracker (flush on ON_STOP)
    implementation("androidx.lifecycle:lifecycle-process:2.9.4")

    // anonId for the event tracker
    implementation("androidx.datastore:datastore-preferences:1.3.0")

    // Permissions
    implementation(libs.accompanist.permissions)

    // Retrofit / Networking
    implementation(libs.retrofit)
    implementation(libs.converter.gson)
    implementation(libs.logging.interceptor)

    // Testing
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    debugImplementation(libs.androidx.compose.ui.tooling)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
    implementation(libs.firebase.analytics)
    implementation(libs.firebase.crashlytics)
    implementation(libs.amplitude.analytics)
    implementation(platform(libs.firebase.bom.v3270))
    implementation(libs.firebase.auth.ktx)
    implementation(libs.firebase.messaging.ktx)
    implementation(libs.play.services.auth)
    implementation(libs.coil.compose)
    implementation(libs.googleid)
    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.retrofit)
    implementation(libs.converter.gson)
    implementation(libs.okhttp)
    implementation(libs.logging.interceptor)

    // Gson
    implementation(libs.gson)

    // Encrypted storage for JWT tokens
    implementation("androidx.security:security-crypto:1.1.0")

    // QuickJS (MIT) through quickjs-kt (Apache-2.0): runs the Tibetan rules bundle on the device.
    implementation(libs.quickjs.kt)

    // Google Play Billing (Apache-2.0): the in-app price page for Premium.
    implementation(libs.billing.ktx)
    implementation(libs.installreferrer)

    // Unit testing
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.11.0")
    testImplementation("io.mockk:mockk:1.14.12")
    testImplementation("com.google.truth:truth:1.4.5")
    // OkHttp's test server (Apache-2.0), same version as okhttp: HTTP/2 dead-connection tests.
    testImplementation("com.squareup.okhttp3:mockwebserver3:${libs.versions.okhttp.get()}")


}

// The English rule check on the device: harper-core (Automattic, Apache-2.0), the version of the
// harper.js every other client pins, built from Android/harper-native (Rust, a small JNI wrapper) with
// cargo-ndk for arm64-v8a (phones) and x86_64 (emulator). Needs rustup with the two Android targets and
// cargo-ndk (Android/harper-native/README.md). -Pyigly.skipHarper=true builds without it: the app then
// asks the server's quick check for English instead (assistant/rules/DeviceRules.kt).
val harperDir: File = rootProject.file("../harper-native")
val harperJniLibs = layout.buildDirectory.dir("harperJniLibs")
val skipHarper = providers.gradleProperty("yigly.skipHarper").map { it == "true" }.getOrElse(false)
val harperSources = fileTree(harperDir) { include("src/**", "Cargo.toml", "Cargo.lock") }

val buildHarperAndroid by tasks.registering(Exec::class) {
    description = "Builds libyigly_harper.so (harper-core) for arm64-v8a and x86_64 with cargo-ndk."
    workingDir = harperDir
    inputs.files(harperSources)
    outputs.dir(harperJniLibs)
    val outDir = harperJniLibs.get().asFile.absolutePath
    commandLine("cargo", "ndk", "-t", "arm64-v8a", "-t", "x86_64", "-P", "26", "-o", outDir, "build", "--release", "--locked")
    doFirst { environment("ANDROID_NDK_HOME", android.ndkDirectory.absolutePath) }
}

// The same crate for this computer, so the JVM unit tests run the real Harper (HarperParityTest).
val harperHostLib: File = harperDir.resolve("target/release").resolve(System.mapLibraryName("yigly_harper"))
val buildHarperHost by tasks.registering(Exec::class) {
    description = "Builds the Harper JNI library for this computer, for the unit tests."
    workingDir = harperDir
    inputs.files(harperSources)
    outputs.file(harperHostLib)
    commandLine("cargo", "build", "--release", "--locked")
}

if (!skipHarper) {
    android.sourceSets.getByName("main").jniLibs.srcDir(harperJniLibs)
    tasks.matching { it.name.startsWith("merge") && it.name.endsWith("JniLibFolders") }.configureEach {
        dependsOn(buildHarperAndroid)
    }
    tasks.withType<Test>().configureEach {
        dependsOn(buildHarperHost)
        systemProperty("yigly.harperLib", harperHostLib.absolutePath)
    }
}

// A desktop JVM cannot load quickjs-kt's Android .so: the local unit tests use its JVM artifact (same
// API, a native library for the desktop), so they run the real bundle in real QuickJS.
configurations.matching { it.name.endsWith("UnitTestRuntimeClasspath") }.configureEach {
    resolutionStrategy.dependencySubstitution {
        substitute(module("io.github.dokar3:quickjs-kt-android"))
            .using(module("io.github.dokar3:quickjs-kt-jvm:${libs.versions.quickjsKt.get()}"))
    }
}
