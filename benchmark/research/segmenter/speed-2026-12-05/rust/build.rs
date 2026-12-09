//! Reads the dictionary string straight out of backend/src/utils/tibetan/segmenter/data.ts, so there is
//! no second copy of the data in the repository. The string is a `+`-joined list of JSON-escaped
//! double-quoted literals; this joins and unescapes them and writes `dictionary.txt` into OUT_DIR.
use std::{env, fs, path::PathBuf};

fn main() {
    let manifest = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let data_ts = manifest.join("../../../../../backend/src/utils/tibetan/segmenter/data.ts");
    println!("cargo:rerun-if-changed={}", data_ts.display());
    let src = fs::read_to_string(&data_ts).expect("read data.ts");
    let start = src.find("DICTIONARY_DATA").expect("DICTIONARY_DATA in data.ts");
    let chars: Vec<char> = src[start..].chars().collect();
    let mut out = String::new();
    let mut i = 0;
    let mut in_str = false;
    while i < chars.len() {
        let c = chars[i];
        if !in_str {
            if c == '"' {
                in_str = true;
            } else if c == ';' {
                break;
            }
            i += 1;
            continue;
        }
        match c {
            '"' => in_str = false,
            '\\' => {
                i += 1;
                match chars[i] {
                    'n' => out.push('\n'),
                    't' => out.push('\t'),
                    '"' => out.push('"'),
                    '\\' => out.push('\\'),
                    '/' => out.push('/'),
                    'u' => {
                        let hex: String = chars[i + 1..i + 5].iter().collect();
                        out.push(char::from_u32(u32::from_str_radix(&hex, 16).unwrap()).expect("BMP escape"));
                        i += 4;
                    }
                    e => panic!("unexpected escape \\{e} in data.ts"),
                }
            }
            _ => out.push(c),
        }
        i += 1;
    }
    assert!(out.starts_with("{\"format\":1"), "data.ts did not parse");
    let dest = PathBuf::from(env::var("OUT_DIR").unwrap()).join("dictionary.txt");
    fs::write(dest, out).unwrap();
}
