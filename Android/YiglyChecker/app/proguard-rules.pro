# Add project specific ProGuard rules here.

# Keep logging for debugging
-keepattributes SourceFile,LineNumberTable
-assumenosideeffects class android.util.Log {
    public static *** d(...);
    public static *** v(...);
    public static *** i(...);
    public static *** e(...);
}
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# Ignore warnings from missing dependencies
-dontwarn com.google.api.client.**
-dontwarn org.joda.time.**
-dontwarn com.google.crypto.tink.**

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
-keepattributes SourceFile,LineNumberTable
-keepattributes *Annotation*
-keepattributes Signature
-keepattributes InnerClasses
-keepattributes EnclosingMethod

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile
-keep class com.google.android.gms.** { *; }
-keep class com.google.firebase.** { *; }

# ========================================
# GSON RULES - CRITICAL FOR JSON SERIALIZATION
# ========================================

# Keep Gson attributes and classes
-keepattributes Signature
-keepattributes *Annotation*
-keep class com.google.gson.** { *; }
-keep class com.google.gson.reflect.TypeToken { *; }
-keep class * extends com.google.gson.reflect.TypeToken

# Keep all classes with @SerializedName annotations - DO NOT allow obfuscation
-keep class * {
    @com.google.gson.annotations.SerializedName <fields>;
}

# ========================================
# KEEP DATA CLASSES USED WITH GSON
# NO OBFUSCATION ALLOWED
# ========================================

# Keep ALL DTO classes - no obfuscation, no shrinking
-keep class com.kharagedition.yiglychecker.data.remote.dto.** {
    public <init>(...);
    private <fields>;
    public <fields>;
}

# Keep ALL domain model classes - no obfuscation, no shrinking
-keep class com.kharagedition.yiglychecker.domain.model.** {
    public <init>(...);
    private <fields>;
    public <fields>;
}

# Keep all fields with @SerializedName - NO obfuscation
-keepclassmembers class * {
    @com.google.gson.annotations.SerializedName <fields>;
}

# ========================================
# USER QUOTA DTOs
# ========================================

# Keep quota DTOs
-keep class com.kharagedition.yiglychecker.data.remote.dto.QuotaResponse { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.Quota { *; }
-keep class com.kharagedition.yiglychecker.domain.model.UserQuota { *; }

# ========================================
# KOTLIN DATA CLASS SUPPORT
# ========================================

# Keep Kotlin metadata for data classes
-keep class kotlin.Metadata { *; }

# Prevent inlining of data class methods
-keepclassmembers class com.kharagedition.yiglychecker.data.remote.dto.** {
    public *** copy(...);
    public *** component*();
    public *** component1();
    public *** component2();
    public *** component3();
    public *** component4();
    public *** component5();
    public *** component6();
    public *** component7();
    public *** component8();
}

-keepclassmembers class com.kharagedition.yiglychecker.domain.model.** {
    public *** copy(...);
    public *** component*();
    public *** component1();
    public *** component2();
    public *** component3();
    public *** component4();
    public *** component5();
    public *** component6();
    public *** component7();
    public *** component8();
}

# ========================================
# ENUM SUPPORT
# ========================================

# Keep enum classes and their values
-keepclassmembers enum com.kharagedition.yiglychecker.domain.model.** {
    **[] $VALUES;
    public *;
}

# Keep AppPreferences enums (used with SharedPreferences)
# ThemeMode and AppLanguage are top-level declarations in AppPreferences.kt
-keep enum com.kharagedition.yiglychecker.data.local.ThemeMode { *; }
-keep enum com.kharagedition.yiglychecker.data.local.AppLanguage { *; }
-keep class com.kharagedition.yiglychecker.data.local.AppPreferences { *; }
-keep class com.kharagedition.yiglychecker.data.local.AppPreferences$* { *; }

# ========================================
# SPECIFIC CLASS KEEPING
# ========================================

# Explicitly keep specific DTO classes
-keep class com.kharagedition.yiglychecker.data.remote.dto.GrammarCheckResponse { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.GrammarCorrection { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.CorrectionGroup { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.AiMeta { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.TranslateResponse { *; }

# Explicitly keep specific domain models
-keep class com.kharagedition.yiglychecker.domain.model.GrammarIssue { *; }
-keep class com.kharagedition.yiglychecker.domain.model.IssueType { *; }
-keep class com.kharagedition.yiglychecker.domain.model.ToneOption { *; }
-keep class com.kharagedition.yiglychecker.domain.model.ApiResult { *; }
-keep class com.kharagedition.yiglychecker.domain.model.Document { *; }
-keep class com.kharagedition.yiglychecker.domain.model.Suggestion { *; }
-keep class com.kharagedition.yiglychecker.domain.model.User { *; }
-keep class com.kharagedition.yiglychecker.domain.model.Language { *; }

# ========================================
# RESPONSE WRAPPER
# ========================================

# Explicitly keep ApiResponse wrapper
-keep class com.kharagedition.yiglychecker.data.remote.dto.ApiResponse { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.ApiErrorBody { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.ApiError { *; }

# Keep the generic type parameter field in ApiResponse
-keepclassmembers class com.kharagedition.yiglychecker.data.remote.dto.ApiResponse {
    @com.google.gson.annotations.SerializedName <fields>;
}

# ========================================
# DOCUMENT DTOs
# ========================================

-keep class com.kharagedition.yiglychecker.data.remote.dto.DocumentDto { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.CreateDocumentRequest { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.UpdateDocumentRequest { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.IncrementCorrectionsRequest { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.DocumentListData { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.DocumentData { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.DocumentListResponse { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.DocumentResponse { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.UserStatsDto { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.UserStatsData { *; }
-keep class com.kharagedition.yiglychecker.data.remote.dto.UserStatsResponse { *; }

# Keep UserStats domain model (cached via Gson in AppPreferences)
-keep class com.kharagedition.yiglychecker.domain.model.UserStats { *; }