//! Driver for the Rust prototype.
//!
//!   seg equiv <lines.txt> <tokens.txt> [split]   one input per line → tokens (format: see write_tokens)
//!   seg nfc <lines.txt> <out.txt>                lookup form of each line (checks the NFC code)
//!   seg bench <dir with texts-<L>.txt> <out.json> 1,000 requests per length, latency + memory
//!   seg cold                                     load + segment one sentence, print the token count
use std::fs;
use std::io::{BufWriter, Write};
use std::time::Instant;
use yigly_segmenter_proto::*;

#[cfg(windows)]
mod mem {
    #[repr(C)]
    #[derive(Default)]
    struct Counters {
        cb: u32,
        page_fault_count: u32,
        peak_working_set_size: usize,
        working_set_size: usize,
        quota_peak_paged_pool_usage: usize,
        quota_paged_pool_usage: usize,
        quota_peak_non_paged_pool_usage: usize,
        quota_non_paged_pool_usage: usize,
        pagefile_usage: usize,
        peak_pagefile_usage: usize,
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcess() -> isize;
        fn K32GetProcessMemoryInfo(p: isize, c: *mut Counters, cb: u32) -> i32;
    }
    /// (working set, peak working set) in bytes.
    pub fn rss() -> (usize, usize) {
        let mut c = Counters { cb: std::mem::size_of::<Counters>() as u32, ..Default::default() };
        unsafe { K32GetProcessMemoryInfo(GetCurrentProcess(), &mut c, c.cb) };
        (c.working_set_size, c.peak_working_set_size)
    }
}
#[cfg(not(windows))]
mod mem {
    pub fn rss() -> (usize, usize) {
        (0, 0)
    }
}

fn lines(path: &str) -> Vec<String> {
    fs::read_to_string(path).expect(path).trim_start_matches('\u{feff}').lines().map(|s| s.to_string()).collect()
}

/// One line per token: start end kind known affixStart affixEnd (affix -1 -1 when none); an empty line ends an input.
fn write_tokens(w: &mut impl Write, toks: &[Token]) {
    for t in toks {
        let (a, b) = if t.aff_start == u32::MAX { (-1i64, -1i64) } else { (t.aff_start as i64, t.aff_end as i64) };
        writeln!(w, "{} {} {} {} {} {}", t.start, t.end, KIND_NAMES[t.kind as usize], t.known as u8, a, b).unwrap();
    }
    writeln!(w).unwrap();
}

fn pct(sorted: &[f64], p: f64) -> f64 {
    let i = ((p / 100.0) * sorted.len() as f64).ceil() as usize;
    sorted[i.max(1) - 1]
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    match args.get(1).map(|s| s.as_str()) {
        Some("equiv") => {
            let model = Model::load(DICTIONARY_DATA);
            let mut seg = Segmenter::default();
            let split = args.get(4).map(|s| s == "split").unwrap_or(false);
            let mut w = BufWriter::new(fs::File::create(&args[3]).unwrap());
            let (mut buf, mut out) = (Vec::new(), Vec::new());
            for l in lines(&args[2]) {
                segment_str(&model, &mut seg, &l, split, &mut buf, &mut out);
                write_tokens(&mut w, &out);
            }
        }
        Some("nfc") => {
            let mut w = BufWriter::new(fs::File::create(&args[3]).unwrap());
            for l in lines(&args[2]) {
                let u: Vec<u16> = l.encode_utf16().collect();
                let mut o = Vec::new();
                lookup_form(&u, &mut o);
                writeln!(w, "{}", String::from_utf16(&o).unwrap()).unwrap();
            }
        }
        Some("cold") => {
            let t0 = Instant::now();
            let model = Model::load(DICTIONARY_DATA);
            let load_ms = t0.elapsed().as_secs_f64() * 1e3;
            let mut seg = Segmenter::default();
            let (mut buf, mut out) = (Vec::new(), Vec::new());
            segment_str(&model, &mut seg, "བཀྲ་ཤིས་བདེ་ལེགས། བོད་ཀྱི་སྐད་ཡིག", false, &mut buf, &mut out);
            println!("{{\"tokens\":{},\"loadMs\":{:.3},\"firstResultMs\":{:.3}}}", out.len(), load_ms, t0.elapsed().as_secs_f64() * 1e3);
        }
        Some("bench") => bench(&args[2], &args[3]),
        _ => eprintln!("usage: seg equiv|nfc|bench|cold ..."),
    }
}

fn bench(dir: &str, out_path: &str) {
    let (rss0, _) = mem::rss();
    let t0 = Instant::now();
    let model = Model::load(DICTIONARY_DATA);
    let load_ms = t0.elapsed().as_secs_f64() * 1e3;
    let mut seg = Segmenter::default();
    let (mut buf, mut out) = (Vec::new(), Vec::new());
    segment_str(&model, &mut seg, "བཀྲ་ཤིས་བདེ་ལེགས།", false, &mut buf, &mut out);
    let (rss_idle, _) = mem::rss();
    let mut json = format!(
        "{{\"system\":\"rust-native\",\"loadMs\":{:.3},\"rssBeforeLoadMB\":{:.1},\"rssIdleMB\":{:.1},\"lengths\":[",
        load_ms,
        rss0 as f64 / 1e6,
        rss_idle as f64 / 1e6
    );
    for (li, len) in [50, 200, 1000, 5000, 20000].iter().enumerate() {
        let texts = lines(&format!("{dir}/texts-{len}.txt"));
        // warm-up: the first 100 texts once
        for t in texts.iter().take(100) {
            segment_str(&model, &mut seg, t, false, &mut buf, &mut out);
        }
        let mut lat = Vec::with_capacity(texts.len());
        let mut chars = 0usize;
        let mut tokens = 0usize;
        let mut peak_sampled = 0usize;
        for t in &texts {
            let s = Instant::now();
            segment_str(&model, &mut seg, t, false, &mut buf, &mut out);
            lat.push(s.elapsed().as_secs_f64() * 1e3);
            chars += buf.len();
            tokens += out.len();
            if *len == 20000 {
                peak_sampled = peak_sampled.max(mem::rss().0);
            }
        }
        let total: f64 = lat.iter().sum();
        let mut sorted = lat.clone();
        sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
        json += &format!(
            "{}{{\"len\":{},\"requests\":{},\"chars\":{},\"tokens\":{},\"p50\":{:.4},\"p95\":{:.4},\"p99\":{:.4},\"totalMs\":{:.2},\"charsPerSec\":{:.0}{}}}",
            if li > 0 { "," } else { "" },
            len,
            texts.len(),
            chars,
            tokens,
            pct(&sorted, 50.0),
            pct(&sorted, 95.0),
            pct(&sorted, 99.0),
            total,
            chars as f64 / (total / 1e3),
            if *len == 20000 { format!(",\"peakRssSampledMB\":{:.1}", peak_sampled as f64 / 1e6) } else { String::new() }
        );
    }
    let (_, peak) = mem::rss();
    json += &format!("],\"peakRssProcessMB\":{:.1}}}\n", peak as f64 / 1e6);
    fs::write(out_path, &json).unwrap();
    print!("{json}");
}
