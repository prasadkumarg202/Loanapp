export type Block =
  | { p: string }
  | { h: string }
  | { ul: string[] }
  | { ol: string[] }
  | { note: string; tone?: "info" | "warn" };

export interface ContentPage {
  slug: string;
  title: string;
  /** Meta description and on-page lead. */
  summary: string;
  body: Block[];
  cta?: { label: string; href: string }[];
  related?: { label: string; href: string }[];
  /** Pages that still need legal sign-off show a visible banner. */
  draftLegal?: boolean;
  faq?: { q: string; a: string }[];
}
