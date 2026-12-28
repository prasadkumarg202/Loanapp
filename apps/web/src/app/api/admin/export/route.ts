import { exportApplicationsCsv } from "@/server/admin/service";
import { AppError } from "@/server/applications/service";
import { currentUser } from "@/server/auth/session";
import { noStore } from "@/server/http";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return new Response("Sign in required", { status: 401, headers: noStore });
  const sp = new URL(req.url).searchParams;
  try {
    const csv = await exportApplicationsCsv(user, {
      q: sp.get("q") ?? undefined, status: sp.get("status") ?? undefined, from: sp.get("from") ?? undefined,
      to: sp.get("to") ?? undefined, partnerId: sp.get("partner") ?? undefined, mine: sp.get("mine") === "1",
      purpose: sp.get("purpose") ?? undefined, lowScore: sp.get("lowScore") === "1",
    });
    return new Response(csv, { headers: { ...noStore, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="applications-${new Date().toISOString().slice(0, 10)}.csv"` } });
  } catch (e) {
    if (e instanceof AppError && e.code === "forbidden") return new Response("Not permitted", { status: 403, headers: noStore });
    throw e;
  }
}
