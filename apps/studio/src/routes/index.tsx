import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Overview } from "../overview";
import { StudioShell } from "../studio-shell";

const sections = [
  "home",
  "lists",
  "profiles",
  "recent",
  "collections",
  "relay",
  "settings",
] as const;
const platforms = ["all", "x", "instagram"] as const;

function validateSearch(raw: Record<string, unknown>) {
  return {
    section: sections.find((value) => value === raw.section) ?? "home",
    platform: platforms.find((value) => value === raw.platform) ?? "all",
    relayTab:
      (["overview", "queue", "deliveries", "channels", "media"] as const).find(
        (value) => value === raw.relayTab,
      ) ?? "overview",
    relayStatus:
      typeof raw.relayStatus === "string" &&
      [
        "queued",
        "processing",
        "retry",
        "uncertain",
        "sent",
        "failed",
        "cancelled",
      ].includes(raw.relayStatus)
        ? raw.relayStatus
        : "",
    relayDestination:
      typeof raw.relayDestination === "string" &&
      /^-?\d+(?::\d+)?$/.test(raw.relayDestination)
        ? raw.relayDestination
        : "",
    relayOffset: Math.min(
      100000,
      Math.max(0, Math.floor(Number(raw.relayOffset) || 0)),
    ),
    list:
      typeof raw.list === "string" &&
      (raw.list === "all" || /^\d{1,30}$/.test(raw.list))
        ? raw.list
        : "",
    q: typeof raw.q === "string" ? raw.q : "",
  };
}

const getOverview = createServerFn({ method: "GET" }).handler(async () => ({
  overview: await renderServerComponent(<Overview />),
}));

export const Route = createFileRoute("/")({
  validateSearch,
  loader: () => getOverview(),
  component: Home,
});

function Home() {
  const { overview } = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <StudioShell
      search={search}
      onChange={(patch) =>
        void navigate({
          search: (previous) => ({ ...previous, ...patch }),
          replace: patch.list === undefined,
        })
      }
    >
      {overview}
    </StudioShell>
  );
}
