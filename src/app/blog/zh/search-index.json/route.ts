import { getSearchBodies } from "@/lib/devlog";

export const dynamic = "force-static";

export function GET() {
  return Response.json(getSearchBodies({ locale: "zh-Hans" }));
}
