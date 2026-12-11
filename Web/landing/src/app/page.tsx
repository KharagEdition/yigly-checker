import type { Metadata } from "next";
import HomePage from "./component/HomePage";
import { FaqStructuredData } from "@/components/seo/StructuredData";
import { HOME_FAQS } from "@/data/faq";
import { intlLanguagesForEnglishPath } from "@/data/intl-pages";

// Title and description come from the root layout defaults. hreflang: the home pages in Japanese,
// Chinese and Korean name this page as their English version, and it names them back.
export const metadata: Metadata = {
  alternates: { canonical: "/", languages: intlLanguagesForEnglishPath("/") },
};

export default function Page() {
  return (
    <>
      <FaqStructuredData faqs={HOME_FAQS} />
      <HomePage />
    </>
  );
}
