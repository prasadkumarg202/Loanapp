"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Badge, Button, Notice } from "@/components/ui";
import { downloadUrlAction, removeDocumentAction, uploadIntentAction } from "@/app/actions/documents";

export interface DocItem {
  key: string;
  label: string;
  hint: string;
  required: boolean;
  state: "missing" | "uploaded" | "accepted" | "rejected" | "blocked";
  latest: { id: string; original_filename: string; version: number; review_note: string | null; review_status: string; size_bytes: number } | null;
}

const STATE = {
  missing: { tone: "warn", text: "Needed" },
  uploaded: { tone: "info", text: "Uploaded, awaiting review" },
  accepted: { tone: "success", text: "Accepted" },
  rejected: { tone: "danger", text: "Please re-upload" },
  blocked: { tone: "danger", text: "Failed security scan" },
} as const;

export function DocumentList({ applicationId, items, canUpload, path }: { applicationId: string; items: DocItem[]; canUpload: boolean; path: string }) {
  return (
    <ul className="divide-y divide-line rounded-lg border border-line">
      {items.map((it) => <DocRow key={it.key} applicationId={applicationId} item={it} canUpload={canUpload} path={path} />)}
    </ul>
  );
}

function DocRow({ applicationId, item, canUpload, path }: { applicationId: string; item: DocItem; canUpload: boolean; path: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<null | "upload" | "open" | "remove">(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const st = item.state === "missing" && !item.required ? { tone: "neutral" as const, text: "Optional" } : STATE[item.state];

  async function onFile(file: File) {
    setMsg(null);
    if (file.size > 10 * 1024 * 1024) return setMsg({ tone: "danger", text: "Files must be 10 MB or smaller." });
    setBusy("upload");
    try {
      const intent = await uploadIntentAction(applicationId, item.key);
      if (!intent.ok) return setMsg({ tone: "danger", text: intent.error });
      const fd = new FormData();
      fd.set("token", intent.value);
      fd.set("file", file);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const json = (await res.json().catch(() => ({ ok: false, error: "Upload failed. Please try again." }))) as { ok: boolean; error?: string; version?: number };
      if (!json.ok) return setMsg({ tone: "danger", text: json.error ?? "Upload failed." });
      setMsg({ tone: "success", text: `Uploaded${json.version && json.version > 1 ? ` (version ${json.version})` : ""}.` });
      router.refresh();
    } catch {
      setMsg({ tone: "danger", text: "Network problem. Check your connection and try again." });
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <li className="px-4 py-4 sm:px-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">{item.label}</p>
            <Badge tone={st.tone}>{st.text}</Badge>
          </div>
          <p className="mt-0.5 text-sm text-muted">{item.hint}</p>
          {item.latest && (
            <p className="mt-1 truncate text-sm text-ink-soft">
              {item.latest.original_filename} <span className="text-muted">v{item.latest.version}, {Math.max(1, Math.round(item.latest.size_bytes / 1024))} KB</span>
            </p>
          )}
          {item.state === "rejected" && item.latest?.review_note && <p className="mt-1 text-sm text-red">Reviewer: {item.latest.review_note}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {item.latest && item.state !== "blocked" && (
            <Button type="button" size="sm" variant="ghost" disabled={!!busy} onClick={async () => {
              setBusy("open");
              const r = await downloadUrlAction(item.latest!.id);
              setBusy(null);
              if (r.ok) window.location.assign(r.value);
              else setMsg({ tone: "danger", text: r.error });
            }}>View</Button>
          )}
          {item.latest && item.latest.review_status === "pending" && canUpload && (
            <Button type="button" size="sm" variant="ghost" className="text-red" disabled={!!busy} onClick={async () => {
              setBusy("remove");
              const r = await removeDocumentAction(item.latest!.id, path);
              setBusy(null);
              if (!r.ok) setMsg({ tone: "danger", text: r.error });
              else router.refresh();
            }}>Remove</Button>
          )}
          {canUpload && (
            <>
              <input ref={input} type="file" accept="application/pdf,image/jpeg,image/png" className="sr-only" id={`f-${item.key}`} aria-label={`Choose a file for ${item.label}`} tabIndex={-1} onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
              <Button type="button" size="sm" variant={item.state === "missing" || item.state === "rejected" ? "primary" : "outline"} disabled={!!busy} onClick={() => input.current?.click()}>
                {busy === "upload" ? "Uploading…" : item.latest ? "Replace" : "Upload"}
              </Button>
            </>
          )}
        </div>
      </div>
      {msg && <Notice tone={msg.tone} className="mt-3">{msg.text}</Notice>}
    </li>
  );
}
