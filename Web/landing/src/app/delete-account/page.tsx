// /delete-account — how to delete a Yigly Checker account and its data. Public, works signed out.
// This is the "Delete account URL" (and "#delete-some-data" the "Delete data URL") given to Google
// Play, which requires the page to name the app and the developer, show the steps, and say what is
// deleted, what is kept and for how long.
//
// The facts below describe the backend. When one of these changes, change this page with it:
//   what is deleted, the 31-day marker ...... backend/src/modules/user/account.service.ts
//   audit log, 2 years ...................... backend/src/services/retention.service.ts
//   analytics 400 days ...................... backend/src/analytics/bigquery.sink.ts
//   feedback text 180 days .................. backend/src/domain/feedback.ts
//   AI result cache, 1 day .................. backend/src/utils/cache.ts
//   what the Android app sends to others .... docs/design/FEEDBACK-AND-TRACKING.md

import type { Metadata } from "next";
import Link from "next/link";
import NavBar from "../component/NavBar";
import Footer from "../component/Footer";
import { DeleteAccountPanel } from "@/components/account/DeleteAccountPanel";
import { BreadcrumbStructuredData } from "@/components/seo/StructuredData";
import { PUBLISHER, SITE_NAME, SUPPORT_EMAIL } from "@/lib/site";

const PATH = "/delete-account";
const TITLE = `Delete your ${SITE_NAME} account`;
const DESCRIPTION = `How to delete your ${SITE_NAME} account and data: delete it yourself on this page, or ask us by email. What is deleted, what is kept, and for how long.`;
const DELETION_MAIL = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Account deletion request")}`;

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { title: TITLE, description: DESCRIPTION, url: PATH },
  twitter: { title: TITLE, description: DESCRIPTION },
};

const DELETED = [
  "Your account and sign-in: email address, name and profile picture.",
  "Your profile: the details you gave about yourself, your writing preferences and your privacy choices.",
  "All your saved documents.",
  "Your plan, usage counts and limits.",
  "Feedback you sent while signed in, including any text or comment in it.",
  "Analytics events and feedback records that carry your account id. If this step fails, it is retried every day until it succeeds.",
];

const KEPT = [
  {
    what: "A record that a deletion happened, and the log of administrator actions on the account",
    detail:
      "The deletion record is stored under a one-way hash (SHA-256) of the account id, not the id, your email or your name. Log entries of actions our administrators took on the account, such as a suspension, name the account id.",
    period: "2 years, then deleted",
  },
  {
    what: "A marker with the account id",
    detail: "It makes sign-in tokens issued before the deletion stop working.",
    period: "Set to expire after 31 days",
  },
  {
    what: "Analytics events and feedback stored without an account id",
    detail:
      "For example, sent while signed out or while “Help improve the app” was off. They cannot be matched to you, so deleting the account does not remove them. A rating sent while signed out (thumbs up or down) stays, without a link to anyone.",
    period: "Text in that feedback is removed after 180 days; analytics records expire after 400 days",
  },
  {
    what: "Confirmed grammar and translation results",
    detail: "Held in an encrypted cache that is not linked to any account.",
    period: "Up to 1 day",
  },
];

const h2 = "text-2xl md:text-3xl font-bold text-foreground tracking-tight mb-6";
const link = "text-primary hover:underline";

export default function DeleteAccountPage() {
  return (
    <div className="min-h-screen bg-background">
      <BreadcrumbStructuredData
        items={[
          { name: "Home", path: "/" },
          { name: "Delete account", path: PATH },
        ]}
      />
      <NavBar />

      <main className="pt-24 md:pt-28">
        <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-12">
          <nav aria-label="Breadcrumb" className="text-sm text-foreground-tertiary mb-6">
            <Link href="/" className="hover:text-primary">
              Home
            </Link>
            <span className="mx-2">/</span>
            <span className="text-foreground-secondary">Delete account</span>
          </nav>
          <h1 className="text-4xl md:text-5xl font-bold text-foreground tracking-tight mb-5">{TITLE}</h1>
          <p className="text-lg md:text-xl text-foreground-secondary leading-relaxed max-w-3xl">
            {SITE_NAME} is the Tibetan and English writing assistant by {PUBLISHER.name}. The website, the Android app and its
            keyboard all use the same account. This page shows how to delete that account and the data stored with it, what is
            deleted, and what we keep and for how long.
          </p>
        </section>

        {/* How to delete */}
        <section className="bg-surface border-y border-border">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className={h2}>How to delete your account</h2>
            <ol className="space-y-5 mb-10">
              <li className="flex gap-4">
                <span className="w-8 h-8 flex-shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold">
                  1
                </span>
                <div className="pt-1">
                  <h3 className="font-semibold text-foreground mb-1">On this page</h3>
                  <p className="text-foreground-secondary leading-relaxed">
                    Sign in below with the account you want to delete, type DELETE and confirm. You are asked to sign in once more
                    to prove it is you. The account is deleted straight away, and this cannot be undone.
                  </p>
                </div>
              </li>
              <li className="flex gap-4">
                <span className="w-8 h-8 flex-shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold">
                  2
                </span>
                <div className="pt-1">
                  <h3 className="font-semibold text-foreground mb-1">If you use the Android app or keyboard</h3>
                  <p className="text-foreground-secondary leading-relaxed">
                    The app uses the same account. Open this page in your phone’s browser and sign in with the same email address
                    or Google account. In the app, Settings → Privacy and data → Delete account sends us the request by email
                    instead.
                  </p>
                </div>
              </li>
              <li className="flex gap-4">
                <span className="w-8 h-8 flex-shrink-0 rounded-full bg-primary text-on-primary flex items-center justify-center text-sm font-bold">
                  3
                </span>
                <div className="pt-1">
                  <h3 className="font-semibold text-foreground mb-1">If you can’t sign in: email us</h3>
                  <p className="text-foreground-secondary leading-relaxed">
                    Write to{" "}
                    <a href={DELETION_MAIL} className={link}>
                      {SUPPORT_EMAIL}
                    </a>{" "}
                    from the email address of your account, with the subject “Account deletion request”. Once we have confirmed
                    that the request comes from the account’s owner, we delete the account within 30 days.
                  </p>
                </div>
              </li>
            </ol>

            <DeleteAccountPanel />
          </div>
        </section>

        {/* What is deleted / kept */}
        <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
          <h2 className={h2}>What is deleted</h2>
          <ul className="space-y-3 list-disc pl-5 text-foreground-secondary leading-relaxed mb-14">
            {DELETED.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <h2 className={h2}>What is kept, and for how long</h2>
          <div className="space-y-4 mb-8">
            {KEPT.map((k) => (
              <div key={k.what} className="bg-surface-elevated border border-border rounded-xl p-5">
                <h3 className="font-semibold text-foreground mb-1.5">{k.what}</h3>
                <p className="text-sm text-foreground-secondary leading-relaxed mb-2">{k.detail}</p>
                <p className="text-sm font-medium text-foreground">{k.period}</p>
              </div>
            ))}
          </div>
          <p className="text-foreground-secondary leading-relaxed">
            If “Help improve the app” was on in the Android app, usage events (to Google Firebase Analytics and Amplitude) and
            crash reports (to Firebase Crashlytics) carried an internal account id, never your name, email or text. Deleting your
            account on this page does not reach those services. To ask for that data to be removed as well, email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className={link}>
              {SUPPORT_EMAIL}
            </a>
            .
          </p>
        </section>

        {/* Delete some data, keep the account */}
        <section id="delete-some-data" className="bg-surface border-t border-border scroll-mt-24">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <h2 className={h2}>Delete some data without deleting your account</h2>
            <ul className="space-y-3 list-disc pl-5 text-foreground-secondary leading-relaxed">
              <li>
                <b className="text-foreground">Documents.</b> In the{" "}
                <Link href="/writing" className={link}>
                  editor
                </Link>{" "}
                or the app, open your documents and delete the ones you no longer want. A deleted document is removed from our
                servers at once.
              </li>
              <li>
                <b className="text-foreground">Analytics and research.</b> In{" "}
                <Link href="/writing/profile#privacy" className={link}>
                  Settings → Privacy and data
                </Link>
                , turn off “Help improve the app” (usage events are then stored without your account id) and “Help improve
                Yigly” (your writing is then not used to train or improve Yigly).
              </li>
              <li>
                <b className="text-foreground">Anything else.</b> For example one feedback message you sent. Email{" "}
                <a href={`mailto:${SUPPORT_EMAIL}`} className={link}>
                  {SUPPORT_EMAIL}
                </a>{" "}
                from the email address of your account and tell us what to delete.
              </li>
            </ul>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
