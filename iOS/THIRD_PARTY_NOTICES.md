# Third-party notices

Yigly Checker for iOS includes material from the projects below. These
notices must also be shown in the app (Acknowledgements) before release.

## 1. Tibetan stacking data — Unicode CLDR

Which form a letter takes under another (`TibetanScript.subjoined`) is adapted from
the Windows "Tibetan (PRC) - Updated" layout in the Unicode CLDR repository,
`keyboards/windows/bo-t-k0-windows-extended.xml` (tag `release-42`),
https://github.com/unicode-org/cldr. Changes: stack of ཝ gives U+0FAD and stack of
འ gives U+0F71. (The key positions came from it too until 2026-12-12; they now follow
the Monlam Tibetan keyboard's arrangement, with no Monlam code, data or artwork.)

```
COPYRIGHT AND PERMISSION NOTICE

Copyright © 2001–2026 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.

SPDX-License-Identifier: Unicode-3.0
```

## 2. Extended Wylie converter — buda-base/ewts-converter

`Packages/YiglyCore/Sources/YiglyCore/Tibetan/WylieConverter.swift` is a Swift
port of the Wylie-to-Unicode part of https://github.com/buda-base/ewts-converter.

```
Copyright (C) 2010 Roger Espel Llima
Copyright (c) 2011-2017 Buddhist Digital Resource Center (BDRC)

Licensed under the Apache License, Version 2.0. Modified: ported to Swift by
Kharag Edition (Yigly Checker), 2026; Wylie-to-Unicode direction only.
```

The test vectors in `Packages/YiglyCore/Tests/YiglyCoreTests/Resources/ewts-test.txt`
come from https://github.com/buda-base/jsewts (Apache License 2.0, © BDRC and
contributors). The full Apache License 2.0 text is in
`Packages/YiglyCore/Tests/YiglyCoreTests/Resources/EWTS-TEST-LICENSE.txt` and
at https://www.apache.org/licenses/LICENSE-2.0.

## 3. English suggestion engine and word list — AOSP LatinIME

`Packages/YiglyCore/Sources/YiglyEnglish/LatinSuggest.swift` and
`KeyboardGeometry.swift` are a Swift port of the typing part of the LatinIME
suggestion core (`native/jni/src/suggest/core/suggest.cpp`,
`suggest/policyimpl/typing/typing_traversal.h`, `typing_weighting.h`,
`typing_scoring.h`, `scoring_params.cpp`, `suggest/core/layout/proximity_info*`,
`additional_proximity_chars.cpp`) and of its autocorrect threshold logic
(`utils/autocorrection_threshold_utils.cpp`, `AutoCorrectionUtils.java`,
`config-auto-correction-thresholds.xml`). The word list, frequencies and
whitelist shortcuts in `Packages/YiglyCore/Sources/YiglyEnglish/Resources/en_US.ygld`
come from `dictionaries/en_US_wordlist.combined.gz`. Source:
https://android.googlesource.com/platform/packages/inputmethods/LatinIME,
commit `127336e9f29d69607eab55982324b210279ae8c5`. Provenance details:
`Tools/EnglishDictionary/README.md`.

```
Copyright (c) 2008, The Android Open Source Project

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.

Modified by Kharag Edition (Yigly Checker), 2026: ported from C++ to Swift
(typing only: no gesture input, multi-word results or digraphs); beam ordered
by cost plus the best reachable word frequency; word list re-encoded into
our own trie format with added next-word data.
```

The full Apache License 2.0 text is in
`Packages/YiglyCore/Tests/YiglyCoreTests/Resources/EWTS-TEST-LICENSE.txt` and
at https://www.apache.org/licenses/LICENSE-2.0.

## 4. English next-word data — Tatoeba

The next-word (bigram) statistics in `en_US.ygld` were counted from the English
sentences of Tatoeba (https://tatoeba.org), export of 2026-11-01. Only word-pair
statistics are included, no sentences. Tatoeba's data is released under
Creative Commons Attribution 2.0 France (CC BY 2.0 FR),
https://creativecommons.org/licenses/by/2.0/fr/ (some sentences under CC0).
Changes: sentences tokenized and counted into word-pair probabilities; the
names "Tom" and "Mary" and the word "Boston" left out of the counts.

## 5. Swift packages (fetched at build time)

- Firebase iOS SDK — Apache License 2.0 — https://github.com/firebase/firebase-ios-sdk
- Google Sign-In for iOS — Apache License 2.0 — https://github.com/google/GoogleSignIn-iOS
