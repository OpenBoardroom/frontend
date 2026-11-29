import type { ReactNode } from "react";

/**
 * A link that opens off-site pages (filings, sources, commits) in a new tab,
 * so readers keep their place here. Other hrefs (`mailto:`, on-site paths)
 * behave like a plain link.
 */
export function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  if (!/^https?:\/\//.test(href)) return <a href={href}>{children}</a>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
      {/* Warns screen-reader users of the new tab. The space is inside the
          hidden text so the visible underline doesn't end in a gap. */}
      <span className="visually-hidden">{" (opens in a new tab)"}</span>
    </a>
  );
}
