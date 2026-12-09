import SwiftUI
import YiglyCore

/// The app's feedback sheet (docs/design/FEEDBACK-AND-TRACKING.md 1.1, 1.4, 1.5), one view
/// for every entry:
/// - Report a problem (Home, Profile): what it's about, issue chips, a required comment and —
///   when there is text on the screen — "Include the text I'm working on" (off by default).
/// - "Report a problem with this check": grammar chips (`missed_error` first), a required
///   "What happened?", and "What should it be?" pre-filled with the text; the text, the
///   document and every suggestion with its status are sent, and a notice says so.
/// - 👎 / "Wrong suggestion?": chips, an optional comment and an empty "What should it be?".
/// Black and white, PROFILE.md tokens.
struct ReportProblemView: View {
    @ObservedObject var center: FeedbackCenter
    @FocusState private var focus: Field?

    private enum Field { case comment, expected }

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
                        if form.entry == .report {
                            section("What is it about?") {
                                ChipFlow(spacing: 8) {
                                    ForEach(Self.topics, id: \.feature) { topic in
                                        ChoiceChip(title: topic.title, selected: form.subject.feature == topic.feature) {
                                            center.setReportFeature(topic.feature)
                                        }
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
                        section(form.entry == .check ? "What happened?" : "Tell us what happened") {
                            commentBox(form)
                        }
                        if form.entry != .report {
                            section("What should it be?") {
                                expectedBox(form)
                            }
                        }
                        if form.entry == .report && form.subject.inputText != nil {
                            Toggle(isOn: Binding(get: { center.form?.includeText ?? false },
                                                 set: { center.form?.includeText = $0 })) {
                                Text("Include the text I'm working on").font(.subheadline)
                            }
                            .tint(Palette.ink)
                        }
                        Text(form.entry.notice)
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
                .navigationTitle(form.entry.title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItemGroup(placement: .keyboard) {
                        Spacer()
                        Button("Done") { focus = nil }
                    }
                }
            }
        }
        .tint(Palette.ink)
        .trackScreen((center.form?.entry ?? .report) == .check ? "check_report" : "report_problem")
    }

    private func commentBox(_ form: FeedbackForm) -> some View {
        VStack(alignment: .trailing, spacing: 4) {
            textBox(text: Binding(
                        get: { center.form?.comment ?? "" },
                        set: { center.form?.comment = String($0.prefix(FeedbackRequest.Limits.comment)) }),
                    placeholder: "Tell us more", field: .comment, minHeight: 120,
                    label: form.entry == .check ? "What happened?" : "Tell us what happened")
            Text("\(form.comment.count) / 2000")
                .font(.caption)
                .foregroundColor(Palette.ink3)
        }
    }

    /// "What should it be?" — the user's corrected text (`expectedText`), optional.
    private func expectedBox(_ form: FeedbackForm) -> some View {
        textBox(text: Binding(
                    get: { center.form?.expectedText ?? "" },
                    set: { center.form?.expectedText = String($0.prefix(FeedbackRequest.Limits.expectedText)) }),
                placeholder: "Correct the text here (optional)", field: .expected, minHeight: 100,
                label: "What should it be?")
    }

    private func textBox(text: Binding<String>, placeholder: LocalizedStringKey, field: Field,
                         minHeight: CGFloat, label: LocalizedStringKey) -> some View {
        ZStack(alignment: .topLeading) {
            if text.wrappedValue.isEmpty {
                Text(placeholder)
                    .foregroundColor(Palette.ink3)
                    .padding(.horizontal, 11)
                    .padding(.vertical, 14)
                    .allowsHitTesting(false)
            }
            TextEditor(text: text)
                .focused($focus, equals: field)
                .frame(minHeight: minHeight)
                .scrollContentBackground(.hidden)
                .padding(6)
        }
        .background(RoundedRectangle(cornerRadius: 10).fill(Palette.panel))
        .overlay(RoundedRectangle(cornerRadius: 10)
            .stroke(focus == field ? Palette.ink : Palette.line, lineWidth: 1))
        .accessibilityLabel(Text(label))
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
    /// The feedback sheet (Report a problem, the check report, 👎) and its "Thanks" alert,
    /// on a screen that won't unload.
    func reportProblemSheet(_ center: FeedbackCenter) -> some View {
        modifier(ReportProblemSheet(center: center))
    }
}

private struct ReportProblemSheet: ViewModifier {
    @ObservedObject var center: FeedbackCenter

    func body(content: Content) -> some View {
        content
            .sheet(isPresented: Binding(get: { center.form != nil },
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
