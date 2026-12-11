import type { Metadata } from "next";
import HomePage from "./component/HomePage";
import { FaqStructuredData } from "@/components/seo/StructuredData";
import { homeFaqs } from "@/data/faq";
import { platformLive } from "@/data/site-nav";
import { intlLanguagesForEnglishPath } from "@/data/intl-pages";

// Title and description come from the root layout defaults. hreflang: the home pages in Japanese,
// Chinese and Korean name this page as their English version, and it names them back.
export const metadata: Metadata = {
  alternates: { canonical: "/", languages: intlLanguagesForEnglishPath("/") },
};

export default function Page() {
  return (
    <>
      {/* Windows is named only once its installer is published, as in the hero. */}
      <FaqStructuredData faqs={homeFaqs(platformLive("windows"))} />
      <HomePage />
    </>
  );
}
