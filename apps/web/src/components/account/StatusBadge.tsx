import { Badge } from "@/components/ui";
import { STATUS_META, type ApplicationStatus } from "@/lib/domain";

export function StatusBadge({ status }: { status: ApplicationStatus }) {
  const m = STATUS_META[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export const WHO_LABEL = { you: "Waiting on you", us: "With our team", lender: "With the lender", none: "" } as const;
