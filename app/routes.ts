import { index, type RouteConfig, route } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("ballot", "routes/ballot.tsx"),
  route("explore", "routes/explore.tsx"),
  route("company/:ticker", "routes/company.tsx"),
  route("company/:ticker/:meetingDate/:number", "routes/item.tsx"),
  route("corrections", "routes/corrections.tsx"),
  route("roadmap", "routes/roadmap.tsx"),
  route("season", "routes/season-redirect.tsx"),
] satisfies RouteConfig;
