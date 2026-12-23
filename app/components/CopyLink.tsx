import { useEffect, useState } from "react";

/** Copies `origin + path`; false when there is no Clipboard API or it refuses. */
export async function copyUrl(
  origin: string,
  path: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined,
): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(origin + path);
    return true;
  } catch {
    return false;
  }
}

/**
 * A small icon that copies the item page's absolute URL, for sharing. It is a
 * real link, so without JavaScript, or when copying fails, it still leads to
 * the page. Only a successful copy says "Link copied".
 */
export function CopyLink({ path, context }: { path: string; context: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <span className="copy-link">
      <a
        href={path}
        title="Copy link"
        onClick={(e) => {
          // Modified clicks keep their usual meaning (new tab, and so on).
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          if (!navigator.clipboard) return;
          e.preventDefault();
          void copyUrl(location.origin, path, navigator.clipboard).then((ok) =>
            ok ? setCopied(true) : location.assign(path),
          );
        }}
      >
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 16 16"
          width="1em"
          height="1em"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <path d="M6.5 9.5a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-1 1" />
          <path d="M9.5 6.5a3 3 0 0 0-4.2 0L3 8.8a3 3 0 0 0 4.2 4.2l1-1" />
        </svg>
        <span className="visually-hidden">Copy link to {context}</span>
      </a>
      <span className="copy-done" aria-live="polite">
        {copied ? "Link copied" : ""}
      </span>
    </span>
  );
}
