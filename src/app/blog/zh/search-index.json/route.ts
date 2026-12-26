import { searchIndex } from "@/lib/blog-search-index";

export const dynamic = "force-static";

export function GET() {
  return Response.json(searchIndex("zh-Hans"));
}
