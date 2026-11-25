//! Lints every line of a file (or one built-in sentence) with harper-core, as the apps would:
//! curated dictionary, curated rules, British English. Prints init time, lint time and peak RSS.
//!   harper-probe [file-with-one-text-per-line]
use harper_core::linting::{LintGroup, Linter};
use harper_core::spell::FstDictionary;
use harper_core::{Dialect, Document};
use std::time::Instant;

fn peak_rss_kb() -> u64 {
    rss_kb(true)
}

/// Peak (or, with `peak` false, current) resident memory of this process in KB.
fn rss_kb(peak: bool) -> u64 {
    #[cfg(windows)]
    unsafe {
        use windows_sys::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
        use windows_sys::Win32::System::Threading::GetCurrentProcess;
        let mut c: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
        c.cb = std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
        GetProcessMemoryInfo(GetCurrentProcess(), &mut c, c.cb);
        (if peak { c.PeakWorkingSetSize } else { c.WorkingSetSize }) as u64 / 1024
    }
    #[cfg(not(windows))]
    {
        let s = std::fs::read_to_string("/proc/self/status").unwrap_or_default();
        let key = if peak { "VmHWM" } else { "VmRSS" };
        s.lines()
            .find(|l| l.starts_with(key))
            .and_then(|l| l.split_whitespace().nth(1))
            .and_then(|v| v.parse().ok())
            .unwrap_or(0)
    }
}

fn main() {
    let rss0 = peak_rss_kb();
    let t0 = Instant::now();
    let dict = FstDictionary::curated();
    let _ = Document::new_plain_english("Warm up.", &*dict);
    let dict_ms = t0.elapsed().as_secs_f64() * 1000.0;
    let rss_dict = peak_rss_kb();
    let mut linter = LintGroup::new_curated(dict.clone(), Dialect::British);
    // The first lint builds lazy state; count it as part of start-up.
    let _ = linter.lint(&Document::new_plain_english("Warm up.", &*dict));
    let init_ms = t0.elapsed().as_secs_f64() * 1000.0;
    let rss_init = peak_rss_kb();

    let texts: Vec<String> = match std::env::args().nth(1) {
        Some(p) => std::fs::read_to_string(p)
            .expect("read")
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(String::from)
            .collect(),
        None => vec!["She go to school yesterday and buyed a apple.".into()],
    };
    let mut times = Vec::with_capacity(texts.len());
    let mut lints = 0usize;
    let mut chars = 0usize;
    let mut worst = (0.0f64, 0usize, 0u64);
    for (i, t) in texts.iter().enumerate() {
        let before = peak_rss_kb();
        let s = Instant::now();
        let doc = Document::new_plain_english(t, &*dict);
        lints += linter.lint(&doc).len();
        let el = s.elapsed().as_secs_f64() * 1000.0;
        times.push(el);
        if el > worst.0 {
            worst = (el, i, peak_rss_kb() - before);
        }
        chars += t.chars().count();
    }
    eprintln!("resident now (after init + all texts): {} KB", rss_kb(false));
    eprintln!(
        "dictionary only: {:.1} ms, peak RSS {} KB; slowest text #{} ({} chars): {:.1} ms, raised peak RSS by {} KB",
        dict_ms,
        rss_dict,
        worst.1,
        texts[worst.1].chars().count(),
        worst.0,
        worst.2
    );
    times.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let q = |p: f64| times[((p * times.len() as f64) as usize).min(times.len() - 1)];
    let mean = times.iter().sum::<f64>() / times.len() as f64;
    println!(
        "{{\"texts\":{},\"avgChars\":{},\"lints\":{},\"initMs\":{:.1},\"lintMeanMs\":{:.3},\"lintP50Ms\":{:.3},\"lintP95Ms\":{:.3},\"lintMaxMs\":{:.3},\"peakRssStartKB\":{},\"peakRssAfterInitKB\":{},\"peakRssEndKB\":{}}}",
        texts.len(),
        chars / texts.len(),
        lints,
        init_ms,
        mean,
        q(0.5),
        q(0.95),
        times[times.len() - 1],
        rss0,
        rss_init,
        peak_rss_kb()
    );
}
