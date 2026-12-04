import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Unavailable } from "../app/components/Unavailable";

it("shows the page's heading and the unavailable text", () => {
  const html = renderToStaticMarkup(
    createElement(Unavailable, { heading: "Report on Climate" }),
  );
  expect(html).toContain("<h1>Report on Climate</h1>");
  expect(html).toContain(
    "This information is unavailable right now. Please try again shortly.",
  );
});
