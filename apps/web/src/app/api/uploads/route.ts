import { NextResponse } from "next/server";
import { UPLOAD_LIMITS } from "@/lib/documents";
import { currentUser } from "@/server/auth/session";
import { uploadWithIntent } from "@/server/documents/service";
import { noStore, sameOrigin } from "@/server/http";

export const runtime = "nodejs";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return NextResponse.json({ ok: false, error: "Bad origin" }, { status: 403, headers: noStore });
  const user = await currentUser();
  if (!user) return NextResponse.json({ ok: false, error: "Please sign in again." }, { status: 401, headers: noStore });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > UPLOAD_LIMITS.maxBytes + 64 * 1024) return NextResponse.json({ ok: false, error: "Files must be 10 MB or smaller." }, { status: 413, headers: noStore });

  const form = await req.formData().catch(() => null);
  const token = form?.get("token");
  const file = form?.get("file");
  if (typeof token !== "string" || !(file instanceof File)) {
    return NextResponse.json({ ok: false, error: "Choose a file to upload." }, { status: 400, headers: noStore });
  }
  const result = await uploadWithIntent(user.id, token, { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) });
  return NextResponse.json(result, { status: result.ok ? 201 : result.code === "too_large" ? 413 : 422, headers: noStore });
}
