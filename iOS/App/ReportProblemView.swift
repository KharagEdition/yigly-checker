import SwiftUI
import YiglyCore

/// "Report a problem" (docs/design/FEEDBACK-AND-TRACKING.md 1.4), opened from Home and
/// Profile: what it's about, issue chips, a required comment, and — when there is text
/// on the screen — "Include the text I'm working on" (off by default).
/// Black and white, PROFILE.md tokens.
struct ReportProblemView: View {
    @ObservedObject var center: FeedbackCenter
    @FocusState private var commentFocused: Bool

    private struct Topic {
        let feature: FeedbackRequest.Feature
        let title: LocalizedStringKey
    }

    /// Grammar · Rewrite · Humanize · Translate · Write · Keyboard · Something else.
    private static let topics: [Topic] = [
        Topic(feature: .grammar, title: "Grammar"), Topic(feature: .tone, title: "Rewrite"),
        Topic(feature: .humanize, title: "Humanize"), Topic(feature: .translation, title: "Translate"),
        Topic(feature: .content, title: "Write"), Topic(feature: .keyboard, title: "Keyboard"),
        Topic(feature: .general, title: "Something else"),
    ]

    var body: some View {
        NavigationStack {
            if let form = center.form {
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        section("What is it about?") {
                            ChipFlow(spacing: 8) {
                                ForEach(Self.topics, id: \.feature) { topic in
                                    ChoiceChip(title: topic.title, selected: form.subject.feature == topic.feature) {
                                        center.setReportFeature(topic.feature)
                                    }
                                }
                            }
                        }
                        section("What went wrong?") {
                            ChipFlow(spacing: 8) {
                                ForEach(form.choices, id: \.self) { issue in
                                    ChoiceChip(title: issue.label, selected: form.issues.contains(issue)) {
                                        center.toggle(issue)
                                    }
                                }
                            }
                        }
                        section("Tell us what happened") {
                            commentBox(form)
                        }
                        if form.subject.inputText != nil {
                            Toggle(isOn: Binding(get: { center.form?.includeText ?? false },
                                                 set: { center.form?.includeText = $0 })) {
                                Text("Include the text I'm working on").font(.subheadline)
                            }
                            .tint(Palette.ink)
                        }
                        Text("Your text and the result will be sent to the Yigly team so we can improve. Don't include private information.")
                            .font(.footnote)
                            .foregroundColor(Palette.ink3)
                            .fixedSize(horizontal: false, vertical: true)
                        if let error = form.error {
                            Text(LocalizedStringKey(error)).font(.footnote.weight(.semibold))
                        }
                        HStack(spacing: 8) {
                            Button("Cancel", action: center.dismiss)
                                .buttonStyle(SecondaryButtonStyle())
                                .disabled(form.isSending)
                            Button(action: center.send) {
                                if form.isSending { ProgressView().tint(Palette.paper) } else { Text("Send") }
                            }
                            .buttonStyle(PrimaryButtonStyle())
                            .disabled(!form.canSend)
                        }
                    }
                    .padding(16)
                }
                .background(Palette.paper.ignoresSafeArea())
                .foregroundColor(Palette.ink)
                .navigationTitle("Report a problem")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItemGroup(placement: .keyboard) {
                        Spacer()
                        Button("Done") { commentFocused = false }
                    }
                }
            }
        }
        .tint(Palette.ink)
        .trackScreen("report_problem")
    }

    private func commentBox(_ form: FeedbackForm) -> some View {
        VStack(alignment: .trailing, spacing: 4) {
            ZStack(alignment: .topLeading) {
                if form.comment.isEmpty {
                    Text("Tell us more")
                        .foregroundColor(Palette.ink3)
                        .padding(.horizontal, 11)
                        .padding(.vertical, 14)
                        .allowsHitTesting(false)
                }
                TextEditor(text: Binding(
                    get: { center.form?.comment ?? "" },
                    set: { center.form?.comment = String($0.prefix(FeedbackRequest.Limits.comment)) }))
                    .focused($commentFocused)
                    .frame(minHeight: 120)
                    .scrollContentBackground(.hidden)
                    .padding(6)
            }
            .background(RoundedRectangle(cornerRadius: 8).fill(Palette.panel))
            .overlay(RoundedRectangle(cornerRadius: 8)
                .stroke(commentFocused ? Palette.ink : Palette.line, lineWidth: 1))
            .accessibilityLabel(Text("Tell us what happened"))
            Text("\(form.comment.count) / 2000")
                .font(.caption)
                .foregroundColor(Palette.ink3)
        }
    }

    private func section<Content: View>(_ title: LocalizedStringKey,
                                        @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.footnote.weight(.semibold))
            content()
        }
    }
}

/// A button that opens Report a problem. `workingText` is offered (not sent) by the form.
/// The screen attaches the sheet with `.reportProblemSheet(center)`.
struct ReportProblemButton: View {
    let center: FeedbackCenter
    var workingText: String?

    var body: some View {
        Button {
            let text = workingText?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            center.openReport(workingText: text.isEmpty ? nil : workingText)
        } label: {
            Label("Report a problem", systemImage: "exclamationmark.bubble")
        }
    }
}

extension View {
    /// The Report a problem sheet and its "Thanks" alert, on a screen that won't unload.
    func reportProblemSheet(_ center: FeedbackCenter) -> some View {
        modifier(ReportProblemSheet(center: center))
    }
}

private struct ReportProblemSheet: ViewModifier {
    @ObservedObject var center: FeedbackCenter

    func body(content: Content) -> some View {
        content
            .sheet(isPresented: Binding(get: { center.form?.entry == .report },
                                        set: { if !$0 { center.dismiss() } })) {
                ReportProblemView(center: center)
            }
            .alert("Thanks — we got your report.",
                   isPresented: Binding(get: { center.reportSent },
                                        set: { if !$0 { center.reportConfirmationShown() } })) {
                Button("OK", role: .cancel) {}
            }
    }
}

/// Fully rounded chip: selected = `ink` fill, `paper` text (PROFILE.md).
private struct ChoiceChip: View {
    let title: LocalizedStringKey
    let selected: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(.subheadline.weight(selected ? .semibold : .regular))
                .foregroundColor(selected ? Palette.paper : Palette.ink2)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(Capsule().fill(selected ? Palette.ink : Palette.panel))
                .overlay(Capsule().stroke(selected ? Palette.ink : Palette.line, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isButton, .isSelected] : .isButton)
    }
}

/// Wrapping row of chips.
private struct ChipFlow: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(width: proposal.width ?? .infinity, subviews: subviews)
        let height = rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(rows.count - 1, 0))
        return CGSize(width: proposal.width ?? rows.map(\.width).max() ?? 0, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(width: bounds.width, subviews: subviews) {
            var x = bounds.minX
            for index in row.indices {
                let size = subviews[index].sizeThatFits(.unspecified)
                subviews[index].place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(size))
                x += size.width + spacing
            }
            y += row.height + spacing
        }
    }

    private struct Row {
        var indices: [Int] = []
        var width: CGFloat = 0
        var height: CGFloat = 0
    }

    private func arrange(width: CGFloat, subviews: Subviews) -> [Row] {
        var rows: [Row] = []
        var row = Row()
        for index in subviews.indices {
            let size = subviews[index].sizeThatFits(.unspecified)
            if !row.indices.isEmpty && row.width + spacing + size.width > width {
                rows.append(row)
                row = Row()
            }
            row.width += (row.indices.isEmpty ? 0 : spacing) + size.width
            row.height = max(row.height, size.height)
            row.indices.append(index)
        }
        if !row.indices.isEmpty { rows.append(row) }
        return rows
    }
}
