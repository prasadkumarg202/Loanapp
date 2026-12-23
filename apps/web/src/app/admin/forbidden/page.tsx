import Link from "next/link";
export default function Forbidden() {
  return (
    <div className="max-w-lg">
      <h1 className="text-2xl">You don&apos;t have access to this area</h1>
      <p className="mt-2 text-muted">Your role doesn&apos;t include this page. Ask a super administrator if you need it.</p>
      <p className="mt-4"><Link href="/admin">Back to the dashboard</Link></p>
    </div>
  );
}
