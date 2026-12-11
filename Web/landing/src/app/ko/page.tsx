// /ko: the home page in this language (content: src/data/intl-pages.ts).

import IntlPageView from "@/components/intl/IntlPageView";
import { intlMetadata } from "@/lib/intl-metadata";

export const metadata = intlMetadata("ko", "");

export default function Page() {
  return <IntlPageView locale="ko" kind="" />;
}
