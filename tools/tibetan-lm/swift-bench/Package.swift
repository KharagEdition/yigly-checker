// swift-tools-version:5.9
import PackageDescription

// Benchmark driver for the Tibetan engine in YiglyCore. Build tool only; not
// part of the app. Run from tools/tibetan-lm with `python -m bench.run`.
let package = Package(
    name: "YiglyBench",
    platforms: [.macOS(.v13)],
    dependencies: [.package(path: "../../../iOS/Packages/YiglyCore")],
    targets: [
        .executableTarget(name: "yigly-bench", dependencies: [.product(name: "YiglyCore", package: "YiglyCore")]),
    ]
)
