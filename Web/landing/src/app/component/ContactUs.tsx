"use client";
import { useState } from "react";
import { useT } from "@/lib/i18n";

const ContactUs = () => {
  const t = useT();
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    subject: "",
    message: "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Handle form submission
    console.log("Form submitted:", formData);
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    setFormData({
      ...formData,
      [e.target.id]: e.target.value,
    });
  };

  return (
    <section id="contact" className="py-20 md:py-28 bg-background">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-foreground mb-4 tracking-tight">
            {t("contact.title")}
          </h2>
          <p className="max-w-2xl mx-auto text-lg text-foreground-secondary leading-relaxed">
            {t("contact.intro")}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 max-w-6xl mx-auto">
          {/* Contact Information */}
          <div className="space-y-8">
            <div>
              <h3 className="text-2xl font-semibold text-foreground mb-6">
                {t("contact.infoTitle")}
              </h3>
              <p className="text-foreground-secondary leading-relaxed mb-8">
                {t("contact.infoBody")}
              </p>
            </div>

            <div className="space-y-6">
              <div className="flex items-start group">
                <div className="flex-shrink-0 w-12 h-12 rounded-lg bg-primary-subtle flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
                    />
                  </svg>
                </div>
                <div className="ml-4">
                  <h4 className="text-base font-semibold text-foreground mb-1">
                    {t("contact.email")}
                  </h4>
                  <a
                    href="mailto:support@yiglychecker.com"
                    className="text-foreground-secondary hover:text-primary transition-colors"
                  >
                    support@yiglychecker.com
                  </a>
                </div>
              </div>

              <div className="flex items-start group">
                <div className="flex-shrink-0 w-12 h-12 rounded-lg bg-primary-subtle flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
                    />
                  </svg>
                </div>
                <div className="ml-4">
                  <h4 className="text-base font-semibold text-foreground mb-1">
                    {t("contact.phone")}
                  </h4>
                  <a
                    href="tel:+11234567890"
                    className="text-foreground-secondary hover:text-primary transition-colors"
                  >
                    +1 (123) 456-7890
                  </a>
                </div>
              </div>

              <div className="flex items-start group">
                <div className="flex-shrink-0 w-12 h-12 rounded-lg bg-primary-subtle flex items-center justify-center text-primary group-hover:scale-110 transition-transform">
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                    />
                  </svg>
                </div>
                <div className="ml-4">
                  <h4 className="text-base font-semibold text-foreground mb-1">
                    {t("contact.office")}
                  </h4>
                  <p className="text-foreground-secondary">
                    123 Language Street
                    <br />
                    Lhasa, Tibet
                  </p>
                </div>
              </div>
            </div>

            {/* Business Hours */}
            <div className="pt-6 border-t border-border">
              <h4 className="text-base font-semibold text-foreground mb-3">
                {t("contact.hours")}
              </h4>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-foreground-secondary">
                    {t("contact.monFri")}
                  </span>
                  <span className="text-foreground">9:00 AM - 6:00 PM</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-secondary">{t("contact.saturday")}</span>
                  <span className="text-foreground">10:00 AM - 4:00 PM</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-secondary">{t("contact.sunday")}</span>
                  <span className="text-foreground">{t("contact.closed")}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Contact Form */}
          <div>
            <form
              onSubmit={handleSubmit}
              className="bg-surface-elevated border border-border rounded-xl p-8 shadow-md"
            >
              <div className="space-y-6">
                <div>
                  <label
                    className="block text-sm font-medium text-foreground mb-2"
                    htmlFor="name"
                  >
                    {t("contact.name")} <span className="text-error">*</span>
                  </label>
                  <input
                    className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                    type="text"
                    id="name"
                    value={formData.name}
                    onChange={handleChange}
                    placeholder={t("contact.namePlaceholder")}
                    required
                  />
                </div>

                <div>
                  <label
                    className="block text-sm font-medium text-foreground mb-2"
                    htmlFor="email"
                  >
                    {t("contact.email")} <span className="text-error">*</span>
                  </label>
                  <input
                    className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                    type="email"
                    id="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="your.email@example.com"
                    required
                  />
                </div>

                <div>
                  <label
                    className="block text-sm font-medium text-foreground mb-2"
                    htmlFor="subject"
                  >
                    {t("contact.subject")} <span className="text-error">*</span>
                  </label>
                  <input
                    className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                    type="text"
                    id="subject"
                    value={formData.subject}
                    onChange={handleChange}
                    placeholder={t("contact.subjectPlaceholder")}
                    required
                  />
                </div>

                <div>
                  <label
                    className="block text-sm font-medium text-foreground mb-2"
                    htmlFor="message"
                  >
                    {t("contact.message")} <span className="text-error">*</span>
                  </label>
                  <textarea
                    className="w-full px-4 py-3 bg-background border border-border rounded-lg text-foreground placeholder:text-foreground-tertiary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-none"
                    id="message"
                    rows={5}
                    value={formData.message}
                    onChange={handleChange}
                    placeholder={t("contact.messagePlaceholder")}
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="w-full bg-primary text-on-primary py-3 px-6 rounded-lg hover:bg-primary-hover active:bg-primary-active transition-colors font-medium shadow-sm"
                >
                  {t("contact.send")}
                </button>

                <p className="text-xs text-foreground-tertiary text-center">
                  {t("contact.replyNote")}
                </p>
              </div>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ContactUs;
