import SwiftUI
import YiglyCore

/// Settings › Guides (docs/design/KEYBOARD-FEATURE-PLAN.md, H2; Android `GuidesScreen`). First
/// "Try it here" (the Home tab's box, where the keyboard and ✨ can be tried), then the guide videos
/// from `Guides`: a card with a still, the title and the length, opening the video in the browser.
/// Guides without a recording are hidden; until one is recorded the page says they are on the way.
struct GuidesView: View {
    @EnvironmentObject private var router: AppRouter
    @Environment(\.openURL) private var openURL

    private var videos: [(guide: Guide, link: URL)] { Guides.visible(language: AppLanguage.code) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                TryItCard { router.tab = .home }

                Text(L("Videos"))
                    .font(.footnote.weight(.semibold))
                    .textCase(.uppercase)
                    .foregroundColor(Palette.ink3)
                    .padding(.top, 8)
                    .padding(.leading, 4)

                if videos.isEmpty {
                    Text(L("Video guides in English and Tibetan are on the way."))
                        .font(.footnote)
                        .foregroundColor(Palette.ink3)
                        .padding(.leading, 4)
                } else {
                    ForEach(Array(videos.enumerated()), id: \.element.guide.id) { index, video in
                        GuideCard(guide: video.guide, big: index == 0) { openURL(video.link) }
                    }
                }
            }
            .padding(16)
        }
        .background(Palette.paper.ignoresSafeArea())
        .navigationTitle(L("Guides"))
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct TryItCard: View {
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 14) {
                Image(systemName: "hand.tap")
                    .foregroundColor(Palette.paper)
                    .frame(width: 44, height: 44)
                    .background(RoundedRectangle(cornerRadius: 8).fill(Palette.ink))
                VStack(alignment: .leading, spacing: 2) {
                    Text(L("Try it here"))
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundColor(Palette.ink)
                    Text(L("Opens Home: type in the box with the Yigly keyboard, then tap ✨ to check it."))
                        .font(.system(size: 13))
                        .foregroundColor(Palette.ink2)
                }
                Spacer(minLength: 0)
            }
            .padding(16)
            .background(RoundedRectangle(cornerRadius: 12).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Palette.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
    }
}

/// A video: still image (or a plain tile), title and length. The first one is shown large.
private struct GuideCard: View {
    let guide: Guide
    let big: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Group {
                if big {
                    VStack(alignment: .leading, spacing: 4) {
                        still.aspectRatio(16 / 9, contentMode: .fit).frame(maxWidth: .infinity)
                        titleAndLength.padding(.top, 6)
                    }
                } else {
                    HStack(spacing: 12) {
                        still.frame(width: 112, height: 63)
                        titleAndLength
                        Spacer(minLength: 0)
                    }
                }
            }
            .padding(12)
            .background(RoundedRectangle(cornerRadius: 12).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 12).stroke(Palette.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isLink)
    }

    private var titleAndLength: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(L(guide.title))
                .font(.system(size: 15, weight: big ? .semibold : .medium))
                .foregroundColor(Palette.ink)
            Text(verbatim: Guides.length(guide.seconds))
                .font(.system(size: 13))
                .foregroundColor(Palette.ink3)
        }
    }

    private var still: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8).fill(Palette.line)
            if Guides.isHttps(guide.imageUrl), let url = URL(string: guide.imageUrl) {
                AsyncImage(url: url) { image in
                    image.resizable().scaledToFill()
                } placeholder: {
                    Color.clear
                }
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            Image(systemName: "play.fill")
                .foregroundColor(Palette.paper)
                .frame(width: 36, height: 36)
                .background(RoundedRectangle(cornerRadius: 8).fill(Palette.ink.opacity(0.75)))
        }
        .clipped()
    }
}
