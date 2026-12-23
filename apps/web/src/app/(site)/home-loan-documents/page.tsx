import { ChecklistBuilder } from "@/components/calc/ChecklistBuilder";
import { Container, Notice, PageHeader } from "@/components/ui";

export const metadata = {
  title: "Home loan documents checklist",
  description: "The documents you'll need for a home loan, tailored to your loan purpose, how you earn and whether you have a co-applicant.",
  alternates: { canonical: "/home-loan-documents" },
};

export default function Page() {
  return (
    <Container className="py-12">
      <PageHeader title="Documents checklist" lead="Choose your situation to see what to gather. The same list drives your application, so nothing comes as a surprise later." />
      <div className="mt-8 space-y-6">
        <ChecklistBuilder />
        <Notice tone="info">Lenders can ask for more depending on your profile and the property. You&apos;ll never be asked to type your Aadhaar or PAN number on this site, or to share bank passwords. If you use Aadhaar as a document, mask the first eight digits.</Notice>
      </div>
    </Container>
  );
}
