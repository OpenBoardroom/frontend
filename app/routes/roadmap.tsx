import { Roadmap } from "~/components/Roadmap";
import { MILESTONES } from "~/content/milestones";
import { PAGES, ROADMAP_INTRO } from "~/content/pages";
import { canonicalUrl } from "~/lib/site";
import type { Route } from "./+types/roadmap";

const PAGE = PAGES.roadmap;

export function meta(_: Route.MetaArgs) {
  return [
    { title: `${PAGE.title} · OpenBoardroom` },
    { name: "description", content: PAGE.description },
    { property: "og:url", content: canonicalUrl("/roadmap") },
  ];
}

export const links: Route.LinksFunction = () => [
  { rel: "canonical", href: canonicalUrl("/roadmap") },
];

export default function RoadmapPage() {
  return (
    <main className="page roadmap">
      <h1>{PAGE.title}</h1>
      <p className="muted">{ROADMAP_INTRO}</p>
      <Roadmap milestones={MILESTONES} />
    </main>
  );
}
