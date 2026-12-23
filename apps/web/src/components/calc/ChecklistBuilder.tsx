"use client";
import { useState } from "react";
import type { EmploymentType, LoanPurpose } from "@loanapp/finance";
import { Badge, Panel, Select } from "@/components/ui";
import { buildChecklist } from "@/lib/documents";
import { EMPLOYMENT_TYPES, LOAN_PURPOSES } from "@/lib/domain";

export function ChecklistBuilder() {
  const [purpose, setPurpose] = useState<LoanPurpose>("purchase");
  const [emp, setEmp] = useState<EmploymentType>("salaried");
  const [co, setCo] = useState(false);
  const [identified, setIdentified] = useState(true);
  const items = buildChecklist({ purpose, employmentType: emp, residentialStatus: emp === "nri_salaried" ? "nri" : "resident", hasCoApplicant: co, propertyIdentified: identified });
  return (
    <div className="grid gap-8 lg:grid-cols-[320px_1fr]">
      <Panel className="space-y-4 p-5">
        <div className="space-y-1.5">
          <label htmlFor="cp" className="text-sm font-semibold">Loan purpose</label>
          <Select id="cp" value={purpose} onChange={(e) => setPurpose(e.target.value as LoanPurpose)}>
            {LOAN_PURPOSES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="ce" className="text-sm font-semibold">How you earn</label>
          <Select id="ce" value={emp} onChange={(e) => setEmp(e.target.value as EmploymentType)}>
            {EMPLOYMENT_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </Select>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-blue" checked={identified} onChange={(e) => setIdentified(e.target.checked)} />I&apos;ve chosen the property</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-blue" checked={co} onChange={(e) => setCo(e.target.checked)} />Applying with a co-applicant</label>
      </Panel>
      <ul className="divide-y divide-line rounded-lg border border-line" aria-live="polite">
        {items.map((d) => (
          <li key={d.key} className="flex flex-col gap-1 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            <div>
              <p className="font-semibold">{d.label}</p>
              <p className="text-sm text-muted">{d.hint}</p>
            </div>
            {d.required ? <Badge tone="info">Needed</Badge> : <Badge>If available</Badge>}
          </li>
        ))}
      </ul>
    </div>
  );
}
