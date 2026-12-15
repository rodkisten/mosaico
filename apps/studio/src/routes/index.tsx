import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { Overview } from "../overview";
import { Counter } from "../counter";

const getOverview = createServerFn({ method: "GET" }).handler(async () => ({
  overview: await renderServerComponent(<Overview />),
}));

export const Route = createFileRoute("/")({
  loader: () => getOverview(),
  component: Home,
});

function Home() {
  const { overview } = Route.useLoaderData();
  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-12">
      {overview}
      <Counter />
    </main>
  );
}
