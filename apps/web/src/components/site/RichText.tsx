import Link from "next/link";
import { Fragment } from "react";

/**
 * Renders admin-written plain text safely, with a tiny formatting syntax:
 *   ## Heading      ### Smaller heading
 *   - list item     blank line = new paragraph
 *   **bold**        [link text](/internal-path or https://…)
 * Nothing is ever interpreted as HTML.
 */
function inline(text: string, keyBase: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(((?:\/[^\s)]*)|(?:https:\/\/[^\s)]+))\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={`${keyBase}-b${i++}`}>{m[1]}</strong>);
    else {
      const href = m[3] ?? "/";
      if (href.startsWith("/")) out.push(<Link key={`${keyBase}-l${i++}`} href={href}>{m[2]}</Link>);
      else out.push(<a key={`${keyBase}-l${i++}`} href={href} target="_blank" rel="noopener noreferrer nofollow">{m[2]}</a>);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks: React.ReactNode[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (para.length) blocks.push(<p key={`p${blocks.length}`}>{inline(para.join(" "), `p${blocks.length}`)}</p>);
    if (list.length) blocks.push(<ul key={`u${blocks.length}`}>{list.map((li, j) => <li key={j}>{inline(li, `u${blocks.length}-${j}`)}</li>)}</ul>);
    para = [];
    list = [];
  };
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (line.startsWith("### ")) { flush(); blocks.push(<h3 key={`h${blocks.length}`}>{line.slice(4)}</h3>); continue; }
    if (line.startsWith("## ")) { flush(); blocks.push(<h2 key={`h${blocks.length}`}>{line.slice(3)}</h2>); continue; }
    if (/^[-*] /.test(line)) { if (para.length) { const p = para; para = []; blocks.push(<p key={`p${blocks.length}`}>{inline(p.join(" "), `p${blocks.length}`)}</p>); } list.push(line.slice(2)); continue; }
    if (list.length) flush();
    para.push(line);
  }
  flush();
  return <div className={className}>{blocks.map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>;
}

/** Plain text of RichText source, for the SEO checker. */
export const richTextPlain = (text: string) => text.replace(/^#{2,3} /gm, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
