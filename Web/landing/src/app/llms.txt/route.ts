import { llmsText } from "@/lib/llms";

// Built once with the site: the text only changes with a deploy.
export const dynamic = "force-static";

export function GET() {
  return new Response(llmsText(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
