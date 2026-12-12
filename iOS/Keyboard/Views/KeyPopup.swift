import SwiftUI
import YiglyCore

/// Coordinate space of the whole keyboard (bar + keys). Key frames, finger
/// positions and the popup all use it, so the popup can rise above the top row.
let keyboardSpace = "keyboard"

/// What floats above the pressed key: an enlarged preview, or the long-press
/// strip of alternates. Kept out of `KeyboardModel` so that moving a finger
/// redraws only the popup, not every key.
@MainActor
final class KeyPressState: ObservableObject {
    struct Popup: Equatable {
        let keyID: String
        /// The visible key, in `keyboardSpace`.
        let keyFrame: CGRect
        let containerWidth: CGFloat
        let label: String
        /// Text each cell inserts, and what it shows.
        var alternates: [String] = []
        var alternateLabels: [String] = []
        var strip: AlternatesStrip?
        /// nil once the finger has slid away below the key (release cancels).
        var selected: Int?
        /// False for keys without the enlarged preview (the wide bar, the key to English): nothing
        /// shows until the strip opens.
        var balloon = true

        var isShowingAlternates: Bool { strip != nil }
    }

    @Published private(set) var popup: Popup?
    /// Setting "Key preview": off hides the enlarged balloon (the long-press strip still opens).
    @Published var previewVisible = true
    private var longPress: DispatchWorkItem?
    /// Where the finger is while no strip is open; the hold starts from there.
    private var fingerX: CGFloat = 0
    private var hold: AlternatesHold?

    func showPreview(keyID: String, label: String, keyFrame: CGRect, containerWidth: CGFloat, balloon: Bool = true,
                     fingerX: CGFloat? = nil) {
        cancelLongPress()
        self.fingerX = fingerX ?? keyFrame.midX
        hold = nil
        popup = Popup(keyID: keyID, keyFrame: keyFrame, containerWidth: containerWidth, label: label, balloon: balloon)
    }

    /// Opens the strip after the hold delay, if `keyID` is still the key shown. `base`, the key's own
    /// character, takes the cell over the key: the one chosen if the finger does not move.
    func scheduleAlternates(keyID: String, alternates: [String], base: String? = nil, after delay: TimeInterval = 0.4,
                            opened: @escaping () -> Void) {
        cancelLongPress()
        let work = DispatchWorkItem { [weak self] in
            guard let self, var popup = self.popup, popup.keyID == keyID else { return }
            let frame = popup.keyFrame
            // Words (ABC and wylie) need wider cells than letters.
            let words = alternates.contains { $0.count > 2 && $0.unicodeScalars.allSatisfy(\.isASCII) }
            let cell = words ? 64 : min(max(frame.width, 30), 48)
            let strip = AlternatesStrip(count: alternates.count + (base == nil ? 0 : 1), keyMinX: Double(frame.minX),
                                        keyWidth: Double(frame.width),
                                        preferredCellWidth: Double(cell),
                                        containerWidth: Double(popup.containerWidth))
            var cells = alternates
            if let base { cells.insert(base, at: strip.initialIndex) }
            popup.alternates = cells
            popup.alternateLabels = cells.map(LongPressAlternates.label(for:))
            popup.strip = strip
            self.hold = AlternatesHold(strip: strip, startX: Double(self.fingerX))
            popup.selected = strip.initialIndex
            self.popup = popup
            opened()
        }
        longPress = work
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: work)
    }

    /// Follows the finger while the strip is open.
    func track(keyID: String, location: CGPoint) {
        guard var popup, popup.keyID == keyID else { return }
        guard popup.strip != nil, hold != nil else {
            fingerX = location.x
            return
        }
        let selected = hold?.selection(atX: Double(location.x),
                                       belowKeyBottomBy: Double(location.y - popup.keyFrame.maxY),
                                       cancelDistance: Double(popup.keyFrame.height))
        guard selected != popup.selected else { return }
        popup.selected = selected
        self.popup = popup
    }

    /// Ends the press on `keyID`. Returns the alternate to insert if the strip
    /// was open (nil text means the user backed out), or nil if it never opened.
    func release(keyID: String) -> (wasShowingAlternates: Bool, text: String?) {
        cancelLongPress()
        guard let popup, popup.keyID == keyID else { return (false, nil) }
        self.popup = nil
        guard popup.isShowingAlternates else { return (false, nil) }
        return (true, popup.selected.map { popup.alternates[$0] })
    }

    /// Drops whatever is showing (the keys under it are being replaced).
    func cancel() {
        cancelLongPress()
        if popup != nil { popup = nil }
    }

    private func cancelLongPress() {
        longPress?.cancel()
        longPress = nil
    }
}

/// Draws the popup. Sits over the whole keyboard and never takes touches;
/// the key's own gesture keeps tracking the finger.
struct KeyPopupOverlay: View {
    @ObservedObject var press: KeyPressState

    var body: some View {
        if let popup = press.popup, popup.strip != nil || (press.previewVisible && popup.balloon) {
            let geometry = BalloonGeometry(popup: popup)
            ZStack(alignment: .topLeading) {
                Group {
                    RoundedRectangle(cornerRadius: 8).fill(Color.keyPopup)
                        .frame(width: geometry.bubble.width, height: geometry.bubble.height)
                        .offset(x: geometry.bubble.minX, y: geometry.bubble.minY)
                    BalloonNeck(top: geometry.neckTop, bottom: geometry.neckBottom).fill(Color.keyPopup)
                    RoundedRectangle(cornerRadius: 6).fill(Color.keyPopup)
                        .frame(width: popup.keyFrame.width, height: popup.keyFrame.height)
                        .offset(x: popup.keyFrame.minX, y: popup.keyFrame.minY)
                }
                .compositingGroup()
                .shadow(color: .keyShadow, radius: 2, x: 0, y: 1)

                if let strip = popup.strip {
                    ForEach(Array(popup.alternateLabels.enumerated()), id: \.offset) { index, label in
                        let selected = index == popup.selected
                        Text(label)
                            .font(.system(size: 24))
                            .lineLimit(1)
                            .minimumScaleFactor(0.5)
                            .foregroundColor(selected ? .onYigly : .keyText)
                            .frame(width: CGFloat(strip.cellWidth) - 2, height: geometry.bubble.height - 8)
                            .background(RoundedRectangle(cornerRadius: 6).fill(selected ? Color.yigly : Color.clear))
                            .offset(x: CGFloat(strip.cellMinX(index)) + 1, y: geometry.bubble.minY + 4)
                    }
                } else {
                    Text(popup.label)
                        .font(.system(size: 32))
                        .lineLimit(1)
                        .minimumScaleFactor(0.5)
                        .foregroundColor(.keyText)
                        .frame(width: geometry.bubble.width, height: geometry.bubble.height)
                        .offset(x: geometry.bubble.minX, y: geometry.bubble.minY)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
    }
}

/// Where the balloon's parts go, from the key frame.
private struct BalloonGeometry {
    let bubble: CGRect
    let neckTop: (minX: CGFloat, maxX: CGFloat, y: CGFloat)
    let neckBottom: (minX: CGFloat, maxX: CGFloat, y: CGFloat)

    init(popup: KeyPressState.Popup) {
        let key = popup.keyFrame
        let neck: CGFloat = 10
        // Top-row keys have only the bar above them, so the bubble shrinks rather than clip.
        let height = max(34, min(key.height * 1.1, key.minY - neck - 2))
        let top = key.minY - neck - height
        let flare = min(10, key.width * 0.3)

        if let strip = popup.strip {
            bubble = CGRect(x: strip.originX, y: Double(top), width: strip.width, height: Double(height))
        } else {
            let width = key.width + 2 * flare
            let x = min(max(key.midX - width / 2, 0), popup.containerWidth - width)
            bubble = CGRect(x: x, y: top, width: width, height: height)
        }
        neckTop = (max(key.minX - flare, bubble.minX), min(key.maxX + flare, bubble.maxX), bubble.maxY - 4)
        neckBottom = (key.minX, key.maxX, key.minY + 4)
    }
}

/// The curved join between the bubble and the key.
private struct BalloonNeck: Shape {
    let top: (minX: CGFloat, maxX: CGFloat, y: CGFloat)
    let bottom: (minX: CGFloat, maxX: CGFloat, y: CGFloat)

    func path(in _: CGRect) -> Path {
        var path = Path()
        let mid = (top.y + bottom.y) / 2
        path.move(to: CGPoint(x: top.minX, y: top.y))
        path.addLine(to: CGPoint(x: top.maxX, y: top.y))
        path.addCurve(to: CGPoint(x: bottom.maxX, y: bottom.y),
                      control1: CGPoint(x: top.maxX, y: mid), control2: CGPoint(x: bottom.maxX, y: mid))
        path.addLine(to: CGPoint(x: bottom.minX, y: bottom.y))
        path.addCurve(to: CGPoint(x: top.minX, y: top.y),
                      control1: CGPoint(x: bottom.minX, y: mid), control2: CGPoint(x: top.minX, y: mid))
        path.closeSubpath()
        return path
    }
}
