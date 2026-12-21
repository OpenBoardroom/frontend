import { Link } from "react-router";

/** The footer on every page; it carries the link to the public revision history. */
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <Link to="/corrections">Revision History</Link>
      </div>
    </footer>
  );
}
