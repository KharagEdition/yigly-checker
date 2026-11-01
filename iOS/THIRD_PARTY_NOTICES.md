# Third-party notices

Yigly Checker for iOS includes material from the projects below. These
notices must also be shown in the app (Acknowledgements) before release.

## 1. Tibetan keyboard layout data — Unicode CLDR

The Tibetan letter page (`Keyboard/Layout/TibetanLayout.swift`) is adapted from
the Windows "Tibetan (PRC) - Updated" layout in the Unicode CLDR repository,
`keyboards/windows/bo-t-k0-windows-extended.xml` (tag `release-42`),
https://github.com/unicode-org/cldr. Changes: rearranged for a phone screen,
the `m` dead key replaced by a Stack key, stack of ཝ gives U+0FAD and stack of
འ gives U+0F71.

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

## 3. Swift packages (fetched at build time)

- Firebase iOS SDK — Apache License 2.0 — https://github.com/firebase/firebase-ios-sdk
- Google Sign-In for iOS — Apache License 2.0 — https://github.com/google/GoogleSignIn-iOS
