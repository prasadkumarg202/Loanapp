import { notFound, redirect } from "next/navigation";
import { stepByNumber } from "@/lib/wizard";
import { AppError, getOwnApplication } from "@/server/applications/service";
import { requireUserWithPhone } from "@/server/auth/session";

export default async function ResumePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserWithPhone(`/apply/${id}`);
  const full = await getOwnApplication(user, id).catch((e) => (e instanceof AppError ? null : Promise.reject(e)));
  if (!full) notFound();
  if (full.app.status !== "draft") redirect(`/account/applications/${id}`);
  redirect(`/apply/${id}/${stepByNumber(full.app.current_step).key}`);
}
