// swift-tools-version:5.9
import PackageDescription

// Code shared by the app and the keyboard extension. Kept free of UIKit so it
// builds and tests on macOS too: `swift test` in this folder.
//
// YiglyEnglish (the LatinIME-based English engine and its 7.7 MB dictionary)
// is a separate library so only the keyboard extension carries the dictionary.
let package = Package(
    name: "YiglyCore",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [
        .library(name: "YiglyCore", targets: ["YiglyCore"]),
        .library(name: "YiglyEnglish", targets: ["YiglyEnglish"]),
    ],
    targets: [
        .target(name: "YiglyCore"),
        .target(name: "YiglyEnglish", dependencies: ["YiglyCore"], resources: [.copy("Resources/en_US.ygld")]),
        // Test vectors and the fixture model are read from shared/keyboard-fixtures (SharedFixtures.swift),
        // the same files the Android unit tests use.
        .testTarget(name: "YiglyCoreTests", dependencies: ["YiglyCore", "YiglyEnglish"]),
    ]
)
