"use client";
import { useState } from "react";
import { downloadUrlAction } from "@/app/actions/documents";
import { Button } from "@/components/ui";

export function ViewDocButton({ id }: { id: string }) {
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={async () => {
        setBusy(true);
        const r = await downloadUrlAction(id);
        setBusy(false);
        if (r.ok) window.location.assign(r.value);
        else setErr(r.error);
      }}>View</Button>
      {err && <span className="text-xs text-red">{err}</span>}
    </span>
  );
}
