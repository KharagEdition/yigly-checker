// swift-tools-version:5.9
import PackageDescription

// Code shared by the app and the keyboard extension. Kept free of UIKit so it
// builds and tests on macOS too: `swift test` in this folder.
let package = Package(
    name: "YiglyCore",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [
        .library(name: "YiglyCore", targets: ["YiglyCore"]),
    ],
    targets: [
        .target(name: "YiglyCore"),
        .testTarget(name: "YiglyCoreTests", dependencies: ["YiglyCore"], resources: [.copy("Resources")]),
    ]
)
