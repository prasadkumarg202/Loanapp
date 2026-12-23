import { currentUser } from "@/server/auth/session";
import { readForDownload } from "@/server/documents/service";
import { noStore } from "@/server/http";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await currentUser();
  if (!user) return new Response("Sign in to view this document.", { status: 401, headers: noStore });
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const res = await readForDownload(user, id, token);
  if (!res.ok) {
    const msg = { 403: "You don't have access to this document.", 404: "Document not found.", 410: "This link has expired. Open the document again from your account." }[res.status];
    return new Response(msg, { status: res.status, headers: noStore });
  }
  return new Response(new Uint8Array(res.bytes), {
    headers: {
      ...noStore,
      "Content-Type": res.mime,
      "Content-Disposition": `attachment; filename="${res.filename.replace(/"/g, "")}"`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
