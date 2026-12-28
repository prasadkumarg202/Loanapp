# SEO and indexing from the admin panel

Admin → **SEO and indexing**. Available to **Super administrator** and **SEO manager** roles. Everything goes live immediately; no developer or redeploy is needed.

## Pages
Every public page is listed with its current Google title, focus keyword and an SEO score. **Edit SEO** lets you set:
- **Focus keyword**: the main search phrase for the page.
- **Title** and **meta description**, with a live Google-style preview and character counters.
- **More keywords** (comma separated).
- **Extra content**: a section with heading, text and FAQs added at the bottom of the page. This is how you work keywords into an existing page properly. The FAQs also produce FAQ structured data.
- **Advanced**: canonical URL, social share image, and **noindex** (hides the page from search engines and the sitemap).

**Reset to built-in** removes all custom SEO for the page.

## Keyword landing pages
Create a page for one Google search phrase: keyword → address (`/plot-loan-in-hyderabad`), title, description, heading, opening paragraph, body, FAQs and a button. Drafts are hidden; **Published** pages go live and into the sitemap.

Text formatting: `## Heading`, `### Smaller heading`, `- bullet`, `**bold**`, `[link text](/emi-calculator)`. HTML is never rendered.

## Keywords
Track the phrases you want to rank for and give each one a home:
- **Attach to an existing page**: the phrase is added to that page's keywords. Then use it in the page's title, description and extra text.
- **Create a new landing page**: opens the landing page editor with the keyword filled in.

Tip: Google Search Console → Performance shows the searches you already appear for.

## Indexing
- **Automatic (Bing, Yandex and other IndexNow engines):** pages are queued whenever you publish, edit, rename, unpublish or delete them here, and when lender products or rates change. Removed pages are sent too, so engines drop them. Everything waiting goes out together in **one** request (IndexNow takes up to 10,000 URLs per request) from the 15-minute background job, or straight away when you press a send button. The IndexNow key is created and published at `/indexnow-key.txt` automatically.
- **"Too many requests" (429):** the pages stay queued and are retried automatically with growing waits (15 min → 30 min → 1 h … up to 12 h, or whatever the engine's Retry-After says). The screen shows how many pages are waiting and when the next retry is, so there's no need to keep clicking.
- **Send all pages to search engines:** for launches and big updates. It skips pages already accepted in the last 24 hours, because resending unchanged pages is a common cause of 429.
- **Key or address problems (403/422):** shown on the screen in plain words, and retried every 6 hours in case you've fixed them.
- **Google:** Google doesn't use IndexNow. Add a URL-prefix property in Search Console, paste the HTML-tag verification code into **Site settings**, verify, and submit `/sitemap.xml`. For an important new page, **Request indexing in Google** opens Search Console's URL Inspection for that exact URL.
- `/sitemap.xml` and `/robots.txt` update by themselves. Nothing is sent while the site address (`NEXT_PUBLIC_SITE_URL`) isn't a live https:// domain; pages stay queued until it is.

## Site settings
Site name, title pattern (`%s | Brand`), default title, description and share image, Google/Bing verification codes, organisation name and logo (structured data), and extra paths to block in robots.txt.

## What this can and can't do
- No tool can force Google to index or rank a page. Google's Indexing API only accepts job-posting and livestream pages, so for everything else the sitemap plus Search Console is the official route.
- The SEO score checks on-page basics (lengths, keyword placement, text length, keyword stuffing). Ranking also depends on useful content, links from other sites, page speed and competition.
- Keywords are never injected automatically into page text. Repeating keywords is treated as spam by Google and can get the site demoted. The checker flags it.
- For calculators and main pages, the checker only has the page's summary, not its on-screen tool text. So it doesn't judge text length there; use the extra content section to add explanatory text.
