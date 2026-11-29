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
    </a>
  );
}
