"use client";

// Contact: email only. There is no backend for a contact form, so the old form (which only logged
// what was typed to the browser console) became a mailto link, and the made-up phone number,
// office address and opening hours are gone.

import { useT } from "@/lib/i18n";
import { SUPPORT_EMAIL } from "@/lib/site";

export { SUPPORT_EMAIL };

const ContactUs = () => {
  const t = useT();
  const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(t("contact.mailSubject"))}`;

  return (
    <section id="contact" className="py-20 md:py-28 bg-background">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
          {t("contact.title")}
        </h2>
        <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed mb-10">
          {t("contact.intro")}
        </p>

        <div className="bg-surface-elevated border border-border rounded-xl p-8 shadow-md">
          <div className="mx-auto mb-4 w-12 h-12 rounded-lg bg-primary-subtle flex items-center justify-center text-primary">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
              />
            </svg>
          </div>
          <p className="text-foreground-secondary leading-relaxed mb-6">{t("contact.infoBody")}</p>
          <a
            href={mailto}
            data-cta="contact_email"
            data-cta-location="contact_section"
            className="inline-block bg-primary text-on-primary py-3 px-6 rounded-lg hover:bg-primary-hover active:bg-primary-active transition-colors font-medium shadow-sm"
          >
            {t("contact.send")}
          </a>
          <p className="mt-4 text-foreground-secondary">
            <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-primary transition-colors">
              {SUPPORT_EMAIL}
            </a>
          </p>
        </div>
      </div>
    </section>
  );
};

export default ContactUs;
