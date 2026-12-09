//! PROTOTYPE, not shipped. A line-by-line Rust port of `backend/src/utils/tibetan/segmenter`
//! (chars.ts, dictionary.ts, segmenter.ts) for a speed test. Same dictionary (read from data.ts at build
//! time), same search, same tie-breaking. Offsets are UTF-16 code units, like the TypeScript version, so the
//! two outputs can be compared token for token.
//!
//! std only. Under `wasm32` a tiny C-style export (no wasm-bindgen) is compiled in; see `wasm` below.

use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};

/// The dictionary string of data.ts, extracted by build.rs.
pub const DICTIONARY_DATA: &str = include_str!(concat!(env!("OUT_DIR"), "/dictionary.txt"));

// ── a small fast hasher (FxHash-style); std's SipHash is slower for short keys ──────────────────────
const K: u64 = 0x517c_c1b7_2722_0a95;
#[derive(Default, Clone, Copy)]
pub struct Fx(u64);
impl Hasher for Fx {
    #[inline]
    fn write(&mut self, bytes: &[u8]) {
        let mut h = self.0;
        let mut it = bytes.chunks_exact(8);
        for c in &mut it {
            h = (h.rotate_left(5) ^ u64::from_le_bytes(c.try_into().unwrap())).wrapping_mul(K);
        }
        let r = it.remainder();
        if !r.is_empty() {
            let mut b = [0u8; 8];
            b[..r.len()].copy_from_slice(r);
            h = (h.rotate_left(5) ^ u64::from_le_bytes(b)).wrapping_mul(K);
        }
        self.0 = h;
    }
    #[inline]
    fn write_usize(&mut self, n: usize) {
        self.0 = (self.0.rotate_left(5) ^ n as u64).wrapping_mul(K);
    }
    #[inline]
    fn finish(&self) -> u64 {
        self.0
    }
}
type Map<V> = HashMap<Box<[u16]>, V, BuildHasherDefault<Fx>>;

// ── chars.ts ────────────────────────────────────────────────────────────────────────────────────────
const TSHEG: u16 = 0x0f0b;
const A_CHUNG: u16 = 0x0f60; // འ

#[inline]
fn is_tsheg(c: u16) -> bool {
    c == 0x0f0b || c == 0x0f0c
}
#[inline]
fn is_tibetan_letter(c: u16) -> bool {
    (0x0f40..=0x0fbc).contains(&c) && c != 0x0f85 || c == 0x0f00 || c == 0x0f18 || c == 0x0f19 || c == 0x0f35 || c == 0x0f37 || c == 0x0f39
}
#[inline]
fn is_tibetan_digit(c: u16) -> bool {
    (0x0f20..=0x0f33).contains(&c)
}
#[inline]
fn is_ascii_digit(c: u16) -> bool {
    (0x30..=0x39).contains(&c)
}
#[inline]
fn is_tibetan_block(c: u16) -> bool {
    (0x0f00..=0x0fff).contains(&c)
}
fn is_space(c: u16) -> bool {
    c == 0x20
        || (0x09..=0x0d).contains(&c)
        || c == 0xa0
        || c == 0x85
        || c == 0x1680
        || (0x2000..=0x200b).contains(&c)
        || c == 0x2028
        || c == 0x2029
        || c == 0x202f
        || c == 0x205f
        || c == 0x3000
        || c == 0xfeff
}
fn is_other_punctuation(c: u16) -> bool {
    (0x21..=0x2f).contains(&c)
        || (0x3a..=0x40).contains(&c)
        || (0x5b..=0x60).contains(&c)
        || (0x7b..=0x7e).contains(&c)
        || ((0xa1..=0xbf).contains(&c) && c != 0xaa && c != 0xb5 && c != 0xba)
        || (0x2010..=0x205e).contains(&c)
        || (0x3001..=0x303f).contains(&c)
        || (0xfe30..=0xfe6f).contains(&c)
        || (0xff01..=0xff0f).contains(&c)
        || (0xff1a..=0xff20).contains(&c)
        || (0xff3b..=0xff40).contains(&c)
        || (0xff5b..=0xff65).contains(&c)
}

#[inline]
fn nfc_changes(c: u16) -> bool {
    matches!(
        c,
        0x0f43 | 0x0f4d | 0x0f52 | 0x0f57 | 0x0f5c | 0x0f69 | 0x0f73 | 0x0f75 | 0x0f76 | 0x0f77 | 0x0f78 | 0x0f79 | 0x0f81 | 0x0f93 | 0x0f9d
            | 0x0fa2 | 0x0fa7 | 0x0fac | 0x0fb9
    )
}
#[inline]
fn is_reorderable(c: u16) -> bool {
    (0x0f71..=0x0f84).contains(&c)
        || c == 0x0f86
        || c == 0x0f87
        || c == 0x0fc6
        || c == 0x0f18
        || c == 0x0f19
        || c == 0x0f35
        || c == 0x0f37
        || c == 0x0f39
}

/// Canonical combining class of the Tibetan marks (Unicode Character Database); 0 for everything else.
fn ccc(c: u16) -> u8 {
    match c {
        0x0f18 | 0x0f19 | 0x0f35 | 0x0f37 | 0x0fc6 => 220,
        0x0f39 => 216,
        0x0f71 => 129,
        0x0f72 | 0x0f7a | 0x0f7b | 0x0f7c | 0x0f7d | 0x0f80 => 130,
        0x0f74 => 132,
        0x0f82 | 0x0f83 | 0x0f86 | 0x0f87 => 230,
        0x0f84 => 9,
        _ => 0,
    }
}
/// Canonical decomposition of the Tibetan precomposed letters (none of them recomposes under NFC:
/// they are all composition exclusions or non-starter decompositions; 0F77 / 0F79 are compatibility only).
fn decompose(c: u16, out: &mut Vec<u16>) {
    let pair: Option<[u16; 2]> = match c {
        0x0f43 => Some([0x0f42, 0x0fb7]),
        0x0f4d => Some([0x0f4c, 0x0fb7]),
        0x0f52 => Some([0x0f51, 0x0fb7]),
        0x0f57 => Some([0x0f56, 0x0fb7]),
        0x0f5c => Some([0x0f5b, 0x0fb7]),
        0x0f69 => Some([0x0f40, 0x0fb5]),
        0x0f73 => Some([0x0f71, 0x0f72]),
        0x0f75 => Some([0x0f71, 0x0f74]),
        0x0f76 => Some([0x0fb2, 0x0f80]),
        0x0f78 => Some([0x0fb3, 0x0f80]),
        0x0f81 => Some([0x0f71, 0x0f80]),
        0x0f93 => Some([0x0f92, 0x0fb7]),
        0x0f9d => Some([0x0f9c, 0x0fb7]),
        0x0fa2 => Some([0x0fa1, 0x0fb7]),
        0x0fa7 => Some([0x0fa6, 0x0fb7]),
        0x0fac => Some([0x0fab, 0x0fb7]),
        0x0fb9 => Some([0x0f90, 0x0fb5]),
        _ => None,
    };
    match pair {
        Some(p) => out.extend_from_slice(&p),
        None => out.push(c),
    }
}

/// NFC of a run of Tibetan letters: decompose, then stable-sort each run of marks by combining class.
fn nfc_tibetan(s: &[u16], out: &mut Vec<u16>) {
    let from = out.len();
    for &c in s {
        decompose(c, out);
    }
    let buf = &mut out[from..];
    let mut i = 0;
    while i < buf.len() {
        if ccc(buf[i]) == 0 {
            i += 1;
            continue;
        }
        let mut j = i;
        while j < buf.len() && ccc(buf[j]) != 0 {
            j += 1;
        }
        buf[i..j].sort_by_key(|&c| ccc(c)); // stable
        i = j;
    }
}

/// chars.ts `lookupForm`: the NFC form of one syllable, appended to `out`.
pub fn lookup_form(s: &[u16], out: &mut Vec<u16>) {
    let mut prev_mark = false;
    for &c in s {
        let mark = is_reorderable(c);
        if nfc_changes(c) || (mark && prev_mark) {
            nfc_tibetan(s, out);
            return;
        }
        prev_mark = mark;
    }
    out.extend_from_slice(s);
}

// ── dictionary.ts ───────────────────────────────────────────────────────────────────────────────────
const ALPHABET: &[u8] = b"0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz+-";
fn value(c: u16) -> f64 {
    ALPHABET.iter().position(|&a| a as u16 == c).map(|v| v as f64).unwrap_or(-1.0)
}

/// The six fused particles: འི ས ར འམ འང འོ.
fn affix_id(s: &[u16]) -> Option<usize> {
    match s {
        [0x0f60, 0x0f72] => Some(0),
        [0x0f66] => Some(1),
        [0x0f62] => Some(2),
        [0x0f60, 0x0f58] => Some(3),
        [0x0f60, 0x0f44] => Some(4),
        [0x0f60, 0x0f7c] => Some(5),
        _ => None,
    }
}

pub struct Model {
    pub cost: Map<f64>,
    pub max_len: Map<u32>,
    pub unknown_cost: f64,
    pub affix_cost: [f64; 6],
    pub syllables: Map<u32>,
    pub emit: Vec<f32>,
    pub unseen_emit: [f64; 3],
    pub guess_cost: Vec<f64>,
    particles: Map<()>,
}

/// Minimal JSON reader for the one-line header (numbers, strings, arrays, objects).
#[derive(Debug)]
enum J {
    N(f64),
    S(String),
    A(Vec<J>),
    O(Vec<(String, J)>),
}
fn parse_json(s: &[char], i: &mut usize) -> J {
    while s[*i] == ' ' {
        *i += 1;
    }
    match s[*i] {
        '{' => {
            *i += 1;
            let mut v = Vec::new();
            while s[*i] != '}' {
                let J::S(k) = parse_json(s, i) else { panic!("key") };
                *i += 1; // ':'
                let val = parse_json(s, i);
                v.push((k, val));
                if s[*i] == ',' {
                    *i += 1;
                }
            }
            *i += 1;
            J::O(v)
        }
        '[' => {
            *i += 1;
            let mut v = Vec::new();
            while s[*i] != ']' {
                v.push(parse_json(s, i));
                if s[*i] == ',' {
                    *i += 1;
                }
            }
            *i += 1;
            J::A(v)
        }
        '"' => {
            *i += 1;
            let mut t = String::new();
            while s[*i] != '"' {
                t.push(s[*i]);
                *i += 1;
            }
            *i += 1;
            J::S(t)
        }
        _ => {
            let st = *i;
            while *i < s.len() && !matches!(s[*i], ',' | ']' | '}') {
                *i += 1;
            }
            J::N(s[st..*i].iter().collect::<String>().parse().expect("number"))
        }
    }
}
fn get<'a>(o: &'a J, k: &str) -> &'a J {
    let J::O(v) = o else { panic!("object") };
    &v.iter().find(|(kk, _)| kk == k).expect(k).1
}
fn num(j: &J) -> f64 {
    let J::N(n) = j else { panic!("number") };
    *n
}
fn nums(j: &J) -> Vec<f64> {
    let J::A(v) = j else { panic!("array") };
    v.iter().map(num).collect()
}

fn read_front_coded(line: &[u16], n_costs: usize, mut each: impl FnMut(&[u16], usize)) {
    let mut prev: Vec<u16> = Vec::new();
    let mut i = 0;
    let n = line.len();
    while i < n {
        let shared = value(line[i]) as usize;
        i += 1;
        let mut j = i;
        while j < n && line[j] > 127 {
            j += 1;
        }
        prev.truncate(shared.min(prev.len()));
        prev.extend_from_slice(&line[i..j]);
        each(&prev, j);
        i = j + n_costs;
    }
}

fn set_max_len(max_len: &mut Map<u32>, word: &[u16]) {
    let Some(t) = word.iter().position(|&c| c == TSHEG) else { return };
    let k = 1 + word.iter().filter(|&&c| c == TSHEG).count() as u32;
    let first = &word[..t];
    match max_len.get_mut(first) {
        Some(v) => {
            if *v < k {
                *v = k
            }
        }
        None => {
            max_len.insert(first.into(), k);
        }
    }
}

fn add_syllables(word: &[u16], syllables: &mut Map<u32>, rows: &mut Vec<f64>, unseen: [f64; 3]) {
    for syl in word.split(|&c| c == TSHEG) {
        if !syllables.contains_key(syl) {
            syllables.insert(syl.into(), (rows.len() / 3) as u32);
            rows.extend_from_slice(&unseen);
        }
    }
}

const PARTICLES: &str = "གི ཀྱི གྱི ཡི འི གིས ཀྱིས གྱིས ཡིས ས སུ ར རུ དུ ཏུ ན ལ ནས ལས དང ཀྱང ཡང འང ནི ཏེ སྟེ གམ ངམ འམ ཅིང ཞིང ཤིང ཅེས ཞེས ཅིག ཞིག ཤིག པས བས གིན གྱིན ཀྱིན";

impl Model {
    pub fn load(data: &str) -> Model {
        let nl = data.find('\n').unwrap();
        let header: Vec<char> = data[..nl].chars().collect();
        let h = parse_json(&header, &mut 0);
        assert_eq!(num(get(&h, "format")), 1.0, "unknown dictionary format");
        let step = num(get(&h, "step"));
        let rest: Vec<u16> = data[nl + 1..].encode_utf16().collect();
        let nl2 = rest.iter().position(|&c| c == 0x0a).unwrap();
        let (words_line, syl_line) = (&rest[..nl2], &rest[nl2 + 1..]);
        let mut cost: Map<f64> = Map::default();
        let mut max_len: Map<u32> = Map::default();
        let mut order: Vec<Box<[u16]>> = Vec::new();
        read_front_coded(words_line, 1, |w, at| {
            let c = value(words_line[at]) * step;
            if cost.insert(w.into(), c).is_none() {
                order.push(w.into());
            }
            set_max_len(&mut max_len, w);
        });
        let mut rows: Vec<f64> = Vec::new();
        let mut syllables: Map<u32> = Map::default();
        read_front_coded(syl_line, 3, |s, at| {
            syllables.insert(s.into(), (rows.len() / 3) as u32);
            for k in 0..3 {
                rows.push(value(syl_line[at + k]) * step);
            }
        });
        let u = nums(get(&h, "unseen"));
        let unseen = [u[0], u[1], u[2]];
        for w in &order {
            add_syllables(w, &mut syllables, &mut rows, unseen);
        }
        let mut affix_cost = [f64::NAN; 6];
        let J::O(aff) = get(&h, "affix") else { panic!("affix") };
        for (k, v) in aff {
            let ku: Vec<u16> = k.encode_utf16().collect();
            if let Some(id) = affix_id(&ku) {
                affix_cost[id] = num(v);
            }
        }
        let mut guess_cost = vec![f64::INFINITY, f64::INFINITY];
        guess_cost.extend(nums(get(&h, "guess")));
        let mut particles: Map<()> = Map::default();
        for p in PARTICLES.split(' ') {
            particles.insert(p.encode_utf16().collect::<Vec<u16>>().into(), ());
        }
        Model {
            cost,
            max_len,
            unknown_cost: num(get(&h, "unknown")),
            affix_cost,
            syllables,
            emit: rows.iter().map(|&x| x as f32).collect(),
            unseen_emit: unseen,
            guess_cost,
            particles,
        }
    }
}

// ── segmenter.ts ────────────────────────────────────────────────────────────────────────────────────
pub const WORD: u8 = 0;
pub const PARTICLE: u8 = 1;
pub const UNKNOWN: u8 = 2;
pub const PUNCTUATION: u8 = 3;
pub const NUMBER: u8 = 4;
pub const SPACE: u8 = 5;
pub const OTHER: u8 = 6;
pub const KIND_NAMES: [&str; 7] = ["word", "particle", "unknown", "punctuation", "number", "space", "other"];

/// One token. Offsets are UTF-16 code units. `aff_start == u32::MAX` means no fused particle.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Token {
    pub start: u32,
    pub end: u32,
    pub kind: u8,
    pub known: bool,
    pub aff_start: u32,
    pub aff_end: u32,
}

#[derive(Clone, Copy)]
struct Syl {
    s: u32,
    le: u32,
    e: u32,
    core: u32, // start of the lookup form in `cores`
    core_len: u32,
    aff: u32,
    open: bool,
}

fn affix_length(core: &[u16]) -> u32 {
    let n = core.len();
    if n < 2 {
        return 0;
    }
    let last = core[n - 1];
    if last == 0x0f62 || last == 0x0f66 {
        return 1;
    }
    if n >= 3 && core[n - 2] == A_CHUNG && (last == 0x0f72 || last == 0x0f7c || last == 0x0f58 || last == 0x0f44) {
        return 2;
    }
    0
}
fn is_open_stem(stem: &[u16]) -> bool {
    if stem.len() == 1 {
        return true;
    }
    let c = stem[stem.len() - 1];
    (0x0f71..=0x0f84).contains(&c) || (0x0f8d..=0x0fbc).contains(&c)
}

const MAX_WORD_SYLLABLES: usize = 12;
const MAX_CHUNK: usize = 4096;
const DICT: u8 = 1;
const GUESS: u8 = 2;

/// Reusable buffers for the search (like the module-level typed arrays of segmenter.ts).
pub struct Segmenter {
    syls: Vec<Syl>,
    cores: Vec<u16>,
    best: Vec<f64>,
    back_len: Vec<u32>,
    back_aff: Vec<u8>,
    back_how: Vec<u8>,
    e_b: Vec<f64>,
    e_m: Vec<f64>,
    e_e: Vec<f64>,
    e_ea: Vec<f64>,
    key: Vec<u16>,
}

impl Default for Segmenter {
    fn default() -> Self {
        Segmenter {
            syls: Vec::with_capacity(MAX_CHUNK),
            cores: Vec::new(),
            best: vec![0.0; MAX_CHUNK + 1],
            back_len: vec![0; MAX_CHUNK + 1],
            back_aff: vec![0; MAX_CHUNK + 1],
            back_how: vec![0; MAX_CHUNK + 1],
            e_b: vec![0.0; MAX_CHUNK],
            e_m: vec![0.0; MAX_CHUNK],
            e_e: vec![0.0; MAX_CHUNK],
            e_ea: vec![0.0; MAX_CHUNK],
            key: Vec::with_capacity(256),
        }
    }
}

const C_LETTER: u8 = 0;
const C_TSHEG: u8 = 1;
const C_SPACE: u8 = 2;
const C_NUMBER: u8 = 3;
const C_PUNCT: u8 = 4;
const C_OTHER: u8 = 5;
const KIND_OF_CLASS: [u8; 6] = [WORD, PUNCTUATION, SPACE, NUMBER, PUNCTUATION, OTHER];

#[inline]
fn class_of(c: u16) -> u8 {
    if is_tibetan_letter(c) {
        C_LETTER
    } else if is_tsheg(c) {
        C_TSHEG
    } else if is_space(c) {
        C_SPACE
    } else if is_tibetan_digit(c) || is_ascii_digit(c) {
        C_NUMBER
    } else if is_tibetan_block(c) || is_other_punctuation(c) {
        C_PUNCT
    } else {
        C_OTHER
    }
}

impl Segmenter {
    /// segmenter.ts `segmentWith`. Tokens are appended to `out`.
    pub fn segment(&mut self, model: &Model, text: &[u16], split: bool, out: &mut Vec<Token>) {
        let n = text.len();
        self.syls.clear();
        self.cores.clear();
        let mut i = 0;
        while i < n {
            let c = text[i];
            let cls = class_of(c);
            if cls == C_LETTER {
                let mut j = i + 1;
                while j < n && is_tibetan_letter(text[j]) {
                    j += 1;
                }
                let le = j;
                while j < n && is_tsheg(text[j]) {
                    j += 1;
                }
                let cs = self.cores.len();
                lookup_form(&text[i..le], &mut self.cores);
                let core = &self.cores[cs..];
                let aff = affix_length(core);
                let open = aff > 0 && is_open_stem(&core[..core.len() - aff as usize]);
                self.syls.push(Syl { s: i as u32, le: le as u32, e: j as u32, core: cs as u32, core_len: core.len() as u32, aff, open });
                if j == le || self.syls.len() == MAX_CHUNK {
                    self.flush(model, text, split, out);
                }
                i = j;
                continue;
            }
            self.flush(model, text, split, out);
            let mut j = i + 1;
            if cls == C_NUMBER {
                while j < n {
                    let d = text[j];
                    if is_tibetan_digit(d) || is_ascii_digit(d) {
                        j += 1;
                    } else if (d == 0x2e || d == 0x2c) && j + 1 < n && is_ascii_digit(text[j + 1]) && is_ascii_digit(text[j - 1]) {
                        j += 2;
                    } else {
                        break;
                    }
                }
            } else {
                while j < n && class_of(text[j]) == cls {
                    j += 1;
                }
            }
            out.push(Token { start: i as u32, end: j as u32, kind: KIND_OF_CLASS[cls as usize], known: false, aff_start: u32::MAX, aff_end: u32::MAX });
            i = j;
        }
        self.flush(model, text, split, out);
    }

    fn flush(&mut self, model: &Model, text: &[u16], split: bool, out: &mut Vec<Token>) {
        if self.syls.is_empty() {
            return;
        }
        self.chunk(model, text, split, out);
        self.syls.clear();
        self.cores.clear();
    }

    #[inline]
    fn core(&self, x: usize) -> &[u16] {
        let s = &self.syls[x];
        &self.cores[s.core as usize..(s.core + s.core_len) as usize]
    }

    fn chunk(&mut self, m: &Model, _text: &[u16], split: bool, out: &mut Vec<Token>) {
        let n = self.syls.len();
        let max_guess = m.guess_cost.len() - 1;
        self.best[0] = 0.0;
        for i in 1..=n {
            self.best[i] = f64::INFINITY;
        }
        if max_guess >= 2 && n >= 2 {
            for i in 0..n {
                let sy = self.syls[i];
                let core = &self.cores[sy.core as usize..(sy.core + sy.core_len) as usize];
                match m.syllables.get(core) {
                    None => {
                        self.e_b[i] = m.unseen_emit[0];
                        self.e_m[i] = m.unseen_emit[1];
                        self.e_e[i] = m.unseen_emit[2];
                    }
                    Some(&row) => {
                        let r = row as usize * 3;
                        self.e_b[i] = m.emit[r] as f64;
                        self.e_m[i] = m.emit[r + 1] as f64;
                        self.e_e[i] = m.emit[r + 2] as f64;
                    }
                }
                self.e_ea[i] = f64::INFINITY;
                if sy.aff > 0 {
                    let cut = core.len() - sy.aff as usize;
                    let stem = &core[..cut];
                    let mut r2 = if sy.open { m.syllables.get(stem).copied() } else { None };
                    if r2.is_none() {
                        self.key.clear();
                        self.key.extend_from_slice(stem);
                        self.key.push(A_CHUNG);
                        r2 = m.syllables.get(&self.key[..]).copied();
                    }
                    if let Some(r2) = r2 {
                        self.e_ea[i] = m.emit[r2 as usize * 3 + 2] as f64 + m.affix_cost[affix_id(&core[cut..]).unwrap()];
                    }
                }
            }
        }

        for i in 0..n {
            let base = self.best[i];
            if base + m.unknown_cost < self.best[i + 1] {
                self.best[i + 1] = base + m.unknown_cost;
                self.back_len[i + 1] = 1;
                self.back_aff[i + 1] = 0;
                self.back_how[i + 1] = 0;
            }
            let dict_max = m.max_len.get(self.core(i)).copied().unwrap_or(1) as usize;
            let k_max = (n - i).min(dict_max.max(max_guess)).min(MAX_WORD_SYLLABLES);
            self.key.clear(); // the head: first k-1 syllables, each followed by a tsheg
            let mut inner = 0.0f64;
            for k in 1..=k_max {
                let li = i + k - 1;
                let last = self.syls[li];
                let lcore = &self.cores[last.core as usize..(last.core + last.core_len) as usize];
                let j = i + k;
                let in_dict = k <= dict_max;
                let head = self.key.len();
                let mut c: Option<f64> = None;
                let mut blocked = false;
                if in_dict {
                    self.key.extend_from_slice(lcore);
                    c = m.cost.get(&self.key[..]).copied();
                    self.key.truncate(head);
                    if let Some(cv) = c {
                        if cv == f64::INFINITY {
                            blocked = true;
                        } else if base + cv < self.best[j] {
                            self.best[j] = base + cv;
                            self.back_len[j] = k as u32;
                            self.back_aff[j] = 0;
                            self.back_how[j] = DICT;
                        }
                    }
                }
                let mut cs: Option<f64> = None;
                if last.aff > 0 && in_dict {
                    let cut = lcore.len() - last.aff as usize;
                    let stem = &lcore[..cut];
                    if last.open {
                        self.key.extend_from_slice(stem);
                        cs = m.cost.get(&self.key[..]).copied();
                        self.key.truncate(head);
                    }
                    self.key.extend_from_slice(stem);
                    self.key.push(A_CHUNG);
                    let cs2 = m.cost.get(&self.key[..]).copied();
                    self.key.truncate(head);
                    if let Some(v2) = cs2 {
                        if cs.is_none() || v2 < cs.unwrap() {
                            cs = Some(v2);
                        }
                    }
                    if let Some(csv) = cs {
                        if csv == f64::INFINITY {
                            blocked = true;
                        } else {
                            let v = base + csv + m.affix_cost[affix_id(&lcore[cut..]).unwrap()];
                            if v < self.best[j] {
                                self.best[j] = v;
                                self.back_len[j] = k as u32;
                                self.back_aff[j] = last.aff as u8;
                                self.back_how[j] = DICT;
                            }
                        }
                    }
                }
                if k == 1 {
                    inner = self.e_b[i];
                } else if k <= max_guess {
                    if c.is_none() && cs.is_none() && !blocked {
                        let g = base + m.guess_cost[k] + inner;
                        if g + self.e_e[li] < self.best[j] {
                            self.best[j] = g + self.e_e[li];
                            self.back_len[j] = k as u32;
                            self.back_aff[j] = 0;
                            self.back_how[j] = GUESS;
                        }
                        if g + self.e_ea[li] < self.best[j] {
                            self.best[j] = g + self.e_ea[li];
                            self.back_len[j] = k as u32;
                            self.back_aff[j] = last.aff as u8;
                            self.back_how[j] = GUESS;
                        }
                    }
                    inner += self.e_m[li];
                }
                let (cs0, cl) = (last.core as usize, last.core_len as usize);
                self.key.extend_from_slice(&self.cores[cs0..cs0 + cl]);
                self.key.push(TSHEG);
            }
        }

        // walk back
        let start_out = out.len();
        let mut j = n;
        while j > 0 {
            let k = self.back_len[j] as usize;
            let a = self.syls[j - k];
            let b = self.syls[j - 1];
            let how = self.back_how[j];
            let known = how == DICT;
            let mut kind = if known {
                if k == 1 && m.particles.contains_key(self.core(j - 1)) {
                    PARTICLE
                } else {
                    WORD
                }
            } else {
                UNKNOWN
            };
            if how == GUESS {
                kind = WORD;
                for x in j - k..j {
                    if m.syllables.contains_key(self.core(x)) {
                        continue;
                    }
                    if x == j - 1 && self.back_aff[j] > 0 {
                        continue;
                    }
                    kind = UNKNOWN;
                }
            }
            let aff = self.back_aff[j] as i64;
            if aff > 0 {
                let aff_start = (b.le as i64 - aff).max(b.s as i64 + 1) as u32;
                if split {
                    out.push(Token { start: aff_start, end: b.e, kind: PARTICLE, known: true, aff_start: u32::MAX, aff_end: u32::MAX });
                    out.push(Token { start: a.s, end: aff_start, kind, known, aff_start: u32::MAX, aff_end: u32::MAX });
                } else {
                    out.push(Token { start: a.s, end: b.e, kind, known, aff_start, aff_end: b.le });
                }
            } else {
                out.push(Token { start: a.s, end: b.e, kind, known, aff_start: u32::MAX, aff_end: u32::MAX });
            }
            j -= k;
        }
        out[start_out..].reverse();
    }
}

/// Convenience: segment a Rust string (UTF-8 in, UTF-16 offsets out).
pub fn segment_str(model: &Model, seg: &mut Segmenter, text: &str, split: bool, buf: &mut Vec<u16>, out: &mut Vec<Token>) {
    buf.clear();
    buf.extend(text.encode_utf16());
    out.clear();
    seg.segment(model, buf, split, out);
}

// ── WebAssembly: a plain C-style export (no wasm-bindgen) ───────────────────────────────────────────
#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    use std::cell::RefCell;

    struct State {
        model: Model,
        seg: Segmenter,
        input: Vec<u16>,
        toks: Vec<Token>,
        out: Vec<u32>,
    }
    thread_local! {
        static STATE: RefCell<Option<State>> = const { RefCell::new(None) };
    }

    /// Loads the built-in dictionary. Returns the number of words.
    #[no_mangle]
    pub extern "C" fn seg_init() -> u32 {
        STATE.with(|s| {
            let mut s = s.borrow_mut();
            if s.is_none() {
                *s = Some(State { model: Model::load(DICTIONARY_DATA), seg: Segmenter::default(), input: Vec::new(), toks: Vec::new(), out: Vec::new() });
            }
            s.as_ref().unwrap().model.cost.len() as u32
        })
    }

    /// Room for `len` UTF-16 code units; JS writes the text there.
    #[no_mangle]
    pub extern "C" fn seg_input(len: u32) -> *mut u16 {
        STATE.with(|s| {
            let mut s = s.borrow_mut();
            let st = s.as_mut().unwrap();
            st.input.resize(len as usize, 0);
            st.input.as_mut_ptr()
        })
    }

    /// Segments the input. Returns the number of tokens; read them at `seg_output()`, 6 u32 per token:
    /// start, end, kind, known, affix start (0xFFFFFFFF = none), affix end.
    #[no_mangle]
    pub extern "C" fn seg_run(len: u32, split: u32) -> u32 {
        STATE.with(|s| {
            let mut s = s.borrow_mut();
            let st = s.as_mut().unwrap();
            st.toks.clear();
            st.seg.segment(&st.model, &st.input[..len as usize], split != 0, &mut st.toks);
            st.out.clear();
            for t in &st.toks {
                st.out.extend_from_slice(&[t.start, t.end, t.kind as u32, t.known as u32, t.aff_start, t.aff_end]);
            }
            st.toks.len() as u32
        })
    }

    #[no_mangle]
    pub extern "C" fn seg_output() -> *const u32 {
        STATE.with(|s| s.borrow().as_ref().unwrap().out.as_ptr())
    }
}
