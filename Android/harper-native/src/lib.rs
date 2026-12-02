//! Yigly's English rule check on Android: harper-core (Automattic, Apache-2.0) behind a small JNI
//! wrapper, called from Kotlin (`assistant/rules/HarperNative.kt`).
//!
//! It must give exactly the lints harper.js 3.2.0 gives the web app, extension, desktop app and
//! backend, so the shared filter (backend/src/utils/basic-check/harper-lints.ts, run on Android in
//! the QuickJS rules bundle) turns them into the same answer. So [Engine] does what harper-wasm 3.2.0's
//! `Linter` does for `LocalLinter({ dialect: British }).lint(text, { language: "plaintext" })`:
//! the curated dictionary merged with the added words, the curated lint config, the plain-English
//! parser, overlapping lints removed (harper.js's `dedup` default), and spans in UTF-16 units like a
//! JavaScript string. The parity test is shared/rule-fixtures/english-basic-check.json.
//!
//! No text is logged or stored here; the words added are the Himalayan word list and the user's
//! personal dictionary, held in memory only.

use std::sync::Arc;

use harper_core::linting::{LintGroup, Linter as _, Suggestion};
use harper_core::parsers::PlainEnglish;
use harper_core::spell::{Dictionary, FstDictionary, MergedDictionary, MutableDictionary};
use harper_core::{CharString, Dialect, DialectFlags, DictWordMetadata, Document, IgnoredLints, Lrc, remove_overlaps};

/// One Harper linter with its added words (harper-wasm 3.2.0 `Linter`, the parts harper.js's
/// `LocalLinter` uses for a plain-text lint).
pub struct Engine {
    lint_group: LintGroup,
    user_dictionary: MutableDictionary,
    dictionary: Arc<MergedDictionary>,
    ignored_lints: IgnoredLints,
    dialect: Dialect,
}

/// One lint, as harper.js's `Lint` shows it: `lint_kind()`, `span()` (UTF-16), `message()` and
/// `suggestions()` (`kind()`: 0 replace, 1 remove, 2 insert after; `get_replacement_text()`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JsLint {
    pub kind: String,
    pub start: usize,
    pub end: usize,
    pub message: String,
    pub suggestions: Vec<(u8, String)>,
}

impl Engine {
    /// British English, as every other client (research run 2026-11-18). Builds the curated
    /// dictionary: the slowest step, done once.
    pub fn new() -> Self {
        let dialect = Dialect::British;
        let dictionary = construct_merged_dict(&MutableDictionary::default());
        let lint_group = LintGroup::new_curated_empty_config(dictionary.clone(), dialect);
        Self { lint_group, user_dictionary: MutableDictionary::new(), dictionary, ignored_lints: IgnoredLints::default(), dialect }
    }

    /// harper.js `importWords`: the words count as known, in this dialect.
    pub fn import_words<I: IntoIterator<Item = String>>(&mut self, words: I) {
        let init_len = self.user_dictionary.word_count();
        let flags = DialectFlags::from_dialect(self.dialect);
        self.user_dictionary.extend_words(
            words
                .into_iter()
                .map(|w| (w.chars().collect::<CharString>(), DictWordMetadata { dialects: flags, ..Default::default() })),
        );
        if self.user_dictionary.word_count() > init_len {
            self.synchronize_lint_dict();
        }
    }

    /// harper.js `clearWords`: forget every added word.
    pub fn clear_words(&mut self) {
        self.user_dictionary = MutableDictionary::new();
        self.synchronize_lint_dict();
    }

    fn synchronize_lint_dict(&mut self) {
        let lint_config = self.lint_group.config.clone();
        self.dictionary = construct_merged_dict(&self.user_dictionary);
        self.lint_group = LintGroup::new_curated_empty_config(self.dictionary.clone(), self.dialect);
        self.lint_group.config.merge_from(lint_config);
    }

    /// harper.js `lint(text, { language: "plaintext" })`: no forced headings, no regex mask,
    /// overlaps removed, English not isolated. Spans in UTF-16 units.
    pub fn lint(&mut self, text: &str) -> Vec<JsLint> {
        let source: Lrc<[char]> = text.chars().collect();
        let document = Document::new_from_chars(source.clone(), &PlainEnglish, &self.dictionary);

        let config = self.lint_group.config.clone();
        self.lint_group.config.fill_with_curated();
        let mut lints = self.lint_group.lint(&document);
        self.lint_group.config = config;

        self.ignored_lints.remove_ignored(&mut lints, &document);
        remove_overlaps(&mut lints);

        lints
            .into_iter()
            .map(|l| JsLint {
                kind: l.lint_kind.to_string_key(),
                start: utf16_index(l.span.start, &source),
                end: utf16_index(l.span.end, &source),
                message: l.message.clone(),
                suggestions: l
                    .suggestions
                    .iter()
                    .map(|s| match s {
                        Suggestion::ReplaceWith(chars) => (0, chars.iter().collect()),
                        Suggestion::Remove => (1, String::new()),
                        Suggestion::InsertAfter(chars) => (2, chars.iter().collect()),
                    })
                    .collect(),
            })
            .collect()
    }
}

impl Default for Engine {
    fn default() -> Self {
        Self::new()
    }
}

fn construct_merged_dict(user: &MutableDictionary) -> Arc<MergedDictionary> {
    let mut lint_dict = MergedDictionary::new();
    lint_dict.add_dictionary(FstDictionary::curated());
    lint_dict.add_dictionary(Arc::new(user.clone()));
    Arc::new(lint_dict)
}

/// harper-wasm's `char_idx_to_js_str_idx`: a char index as a UTF-16 index (a character outside the
/// BMP, an emoji, is two units).
fn utf16_index(char_idx: usize, source: &[char]) -> usize {
    source.iter().take(char_idx).map(|c| c.len_utf16()).sum()
}

/// The lints as JSON, every non-ASCII character a `\u` escape, so only ASCII crosses JNI (which
/// writes characters outside the BMP differently from UTF-8): `[{kind,start,end,message,suggestions:[{kind,text}]}]`.
pub fn lints_json(lints: &[JsLint]) -> String {
    let value: Vec<serde_json::Value> = lints
        .iter()
        .map(|l| {
            serde_json::json!({
                "kind": l.kind,
                "start": l.start,
                "end": l.end,
                "message": l.message,
                "suggestions": l.suggestions.iter().map(|(k, t)| serde_json::json!({ "kind": k, "text": t })).collect::<Vec<_>>(),
            })
        })
        .collect();
    ascii_json(&serde_json::Value::Array(value).to_string())
}

/// `json` with every non-ASCII UTF-16 unit written as `\uXXXX` (still the same JSON).
fn ascii_json(json: &str) -> String {
    let mut out = String::with_capacity(json.len());
    for c in json.chars() {
        if c.is_ascii() {
            out.push(c);
        } else {
            let mut buf = [0u16; 2];
            for unit in c.encode_utf16(&mut buf) {
                out.push_str(&format!("\\u{:04x}", unit));
            }
        }
    }
    out
}

/// The JNI functions of `com.kharagedition.yiglychecker.assistant.rules.HarperNative`. A panic or
/// a bad argument never crosses into the JVM: the call returns 0 / null and Kotlin falls back.
mod jni_api {
    use std::panic::{AssertUnwindSafe, catch_unwind};

    use jni::JNIEnv;
    use jni::objects::{JClass, JString};
    use jni::sys::{jlong, jstring};

    use super::{Engine, lints_json};

    fn engine<'a>(handle: jlong) -> Option<&'a mut Engine> {
        if handle == 0 {
            return None;
        }
        // SAFETY: the handle is a Box<Engine> made by nativeCreate and not yet destroyed; Kotlin
        // serialises every call on one engine (HarperNative's lock).
        Some(unsafe { &mut *(handle as *mut Engine) })
    }

    fn read(env: &mut JNIEnv, s: &JString) -> Option<String> {
        env.get_string(s).ok().map(|s| s.into())
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_kharagedition_yiglychecker_assistant_rules_HarperNative_nativeCreate(
        _env: JNIEnv,
        _class: JClass,
    ) -> jlong {
        catch_unwind(|| Box::into_raw(Box::new(Engine::new())) as jlong).unwrap_or(0)
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_kharagedition_yiglychecker_assistant_rules_HarperNative_nativeDestroy(
        _env: JNIEnv,
        _class: JClass,
        handle: jlong,
    ) {
        if handle != 0 {
            // SAFETY: made by nativeCreate; Kotlin destroys it once and never uses it again.
            let _ = catch_unwind(|| drop(unsafe { Box::from_raw(handle as *mut Engine) }));
        }
    }

    /// `words`: one word per line (a dictionary word never holds a line break). True when done.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_kharagedition_yiglychecker_assistant_rules_HarperNative_nativeImportWords(
        mut env: JNIEnv,
        _class: JClass,
        handle: jlong,
        words: JString,
    ) -> bool {
        let (Some(engine), Some(words)) = (engine(handle), read(&mut env, &words)) else { return false };
        catch_unwind(AssertUnwindSafe(|| {
            engine.import_words(words.split('\n').filter(|w| !w.is_empty()).map(str::to_owned).collect::<Vec<_>>())
        }))
        .is_ok()
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_kharagedition_yiglychecker_assistant_rules_HarperNative_nativeClearWords(
        _env: JNIEnv,
        _class: JClass,
        handle: jlong,
    ) -> bool {
        let Some(engine) = engine(handle) else { return false };
        catch_unwind(AssertUnwindSafe(|| engine.clear_words())).is_ok()
    }

    /// The lints of `text` as ASCII JSON ([lints_json]), or null on failure.
    #[unsafe(no_mangle)]
    pub extern "system" fn Java_com_kharagedition_yiglychecker_assistant_rules_HarperNative_nativeLint(
        mut env: JNIEnv,
        _class: JClass,
        handle: jlong,
        text: JString,
    ) -> jstring {
        let (Some(engine), Some(text)) = (engine(handle), read(&mut env, &text)) else { return std::ptr::null_mut() };
        let Ok(json) = catch_unwind(AssertUnwindSafe(|| lints_json(&engine.lint(&text)))) else { return std::ptr::null_mut() };
        env.new_string(json).map(|s| s.into_raw()).unwrap_or(std::ptr::null_mut())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_agreement_and_spelling_with_utf16_spans() {
        let mut e = Engine::new();
        let lints = e.lint("😀 She go to the the shop.");
        assert!(lints.iter().any(|l| l.kind == "Repetition" || l.kind == "Agreement" || l.kind == "Grammar"), "{lints:?}");
        // The emoji is two UTF-16 units: "She" starts at 3.
        assert!(lints.iter().all(|l| l.start >= 3));
    }

    #[test]
    fn imported_words_are_known() {
        let mut e = Engine::new();
        let text = "We met Tenzin in Dharamshala.";
        assert!(e.lint(text).iter().any(|l| l.kind == "Spelling"));
        e.import_words(["Tenzin".to_string(), "Dharamshala".to_string()]);
        assert!(!e.lint(text).iter().any(|l| l.kind == "Spelling"));
        e.clear_words();
        assert!(e.lint(text).iter().any(|l| l.kind == "Spelling"));
    }

    #[test]
    fn json_is_ascii() {
        let json = lints_json(&[JsLint { kind: "Spelling".into(), start: 0, end: 2, message: "“x” 😀".into(), suggestions: vec![(0, "é".into())] }]);
        assert!(json.is_ascii());
        let back: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(back[0]["message"], "“x” 😀");
        assert_eq!(back[0]["suggestions"][0]["text"], "é");
    }
}
