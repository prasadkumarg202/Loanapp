import { getIndexNowKey } from "@/server/seo/service";

export const dynamic = "force-dynamic";

/** IndexNow ownership proof: search engines fetch this and compare it with the submitted key. */
export async function GET() {
  const key = await getIndexNowKey();
  if (!key) return new Response("Not found", { status: 404 });
  return new Response(key, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300" } });
}
