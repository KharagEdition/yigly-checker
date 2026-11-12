import type { Metadata } from "next";
import HomePage from "./component/HomePage";
import { FaqStructuredData } from "@/components/seo/StructuredData";
import { HOME_FAQS } from "@/data/faq";

// Title and description come from the root layout defaults.
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

export default function Page() {
  return (
    <>
      <FaqStructuredData faqs={HOME_FAQS} />
      <HomePage />
    </>
  );
}
