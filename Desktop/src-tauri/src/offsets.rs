//! Puts fixes whose offsets refer to the server's copy of the text onto the text in the field.
//! Port of Android `ServerOffsets.kt`.
//!
//! The server checks an NFC-normalised copy (`original` in the response). NFC splits some
//! precomposed letters a keyboard may type, for example Tibetan ཱི (U+0F73) into U+0F71 U+0F72, so
//! every such letter before a fix moves it one place. This maps offsets back cluster by cluster.

use unicode_normalization::UnicodeNormalization;
use unicode_segmentation::UnicodeSegmentation;

use crate::issue::{from_utf16, utf16, ReviewIssue};

/// `issues` with offsets into `server_text` moved onto `text`. Unchanged when the texts are equal
/// or `server_text` is not `text` normalised (then `ReviewIssue::anchor` still places each fix).
pub fn remap(issues: Vec<ReviewIssue>, text: &str, server_text: &str) -> Vec<ReviewIssue> {
    if issues.is_empty() || server_text.is_empty() || server_text == text {
        return issues;
    }
    let Some(map) = ClusterMap::of(text) else { return issues };
    if map.nfc != utf16(server_text) {
        return issues;
    }
    let client = utf16(text);
    issues.into_iter().map(|i| map.to_client(i, &client)).collect()
}

struct ClusterMap {
    nfc: Vec<u16>,
    client_starts: Vec<usize>,
    nfc_starts: Vec<usize>,
}

impl ClusterMap {
    fn of(text: &str) -> Option<ClusterMap> {
        let mut client_starts = Vec::new();
        let mut nfc_starts = Vec::new();
        let mut nfc: Vec<u16> = Vec::with_capacity(text.len() + 8);
        let mut client_at = 0usize;
        for cluster in text.graphemes(true) {
            client_starts.push(client_at);
            nfc_starts.push(nfc.len());
            nfc.extend(cluster.nfc().collect::<String>().encode_utf16());
            client_at += cluster.encode_utf16().count();
        }
        client_starts.push(client_at);
        nfc_starts.push(nfc.len());
        // Cluster by cluster must give the same as the whole text, or the map would be wrong.
        if nfc != utf16(&text.nfc().collect::<String>()) {
            return None;
        }
        Some(ClusterMap { nfc, client_starts, nfc_starts })
    }

    /// Index of the cluster that holds NFC offset `n` (the last one starting at or before it).
    fn cluster_at(&self, n: usize) -> usize {
        let (mut lo, mut hi) = (0usize, self.nfc_starts.len() - 1);
        while lo < hi {
            let mid = (lo + hi + 1) / 2;
            if self.nfc_starts[mid] <= n {
                lo = mid
            } else {
                hi = mid - 1
            }
        }
        lo
    }

    fn to_client(&self, issue: ReviewIssue, client: &[u16]) -> ReviewIssue {
        let (s, e) = (issue.start, issue.end);
        if e < s || e > self.nfc.len() || self.nfc[s..e] != *utf16(&issue.original) {
            return issue;
        }
        // Widen to whole clusters, so a fix inside a precomposed letter replaces the whole letter.
        let first = self.cluster_at(s);
        let nfc_start = self.nfc_starts[first];
        let last = if e == s { first } else { self.cluster_at(e - 1) };
        let nfc_end = if e == s && e == nfc_start { nfc_start } else { self.nfc_starts[last + 1] };
        let start = self.client_starts[first];
        let end = if nfc_end == nfc_start { start } else { self.client_starts[last + 1] };
        // Every replacement (a possible issue's options too) takes the rest of the widened clusters.
        let wrap = |r: &str| {
            let mut out = self.nfc[nfc_start..s].to_vec();
            out.extend(utf16(r));
            out.extend_from_slice(&self.nfc[e..nfc_end]);
            from_utf16(&out)
        };
        let options = issue.options.as_ref().map(|o| o.iter().map(|r| wrap(r)).collect());
        ReviewIssue {
            start,
            end,
            original: from_utf16(&client[start..end]),
            replacement: wrap(&issue.replacement),
            options,
            ..issue
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::issue::issue;

    #[test]
    fn same_text_is_unchanged() {
        let i = vec![issue(0, 0, 3, "teh", "the")];
        assert_eq!(remap(i.clone(), "teh", "teh"), i);
    }

    #[test]
    fn maps_past_a_decomposed_tibetan_letter() {
        // U+0F73 in the field becomes U+0F71 U+0F72 on the server: one unit longer.
        let text = "\u{0F40}\u{0F73}\u{0F0B}ཤིས";
        let server: String = text.nfc().collect();
        assert_ne!(utf16(text).len(), utf16(&server).len());
        let at = utf16(&server).len() - utf16("ཤིས").len();
        let fixed = remap(vec![issue(0, at, at + 3, "ཤིས", "ཤེས")], text, &server);
        let client_at = utf16(text).len() - 3;
        assert_eq!((fixed[0].start, fixed[0].end), (client_at, client_at + 3));
        assert_eq!(fixed[0].original, "ཤིས");
    }

    #[test]
    fn unrelated_server_text_is_left_alone() {
        let i = vec![issue(0, 0, 3, "teh", "the")];
        assert_eq!(remap(i.clone(), "teh cat", "something else"), i);
    }
}
