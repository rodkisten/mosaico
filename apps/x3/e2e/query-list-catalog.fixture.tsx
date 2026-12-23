import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { accountId, save, type List } from "../src/list-cache";
import {
  normalizeQueryLists,
  useQueryLists,
  queryListOptions,
} from "../src/use-query-lists";
import { queryListKey } from "../src/query-list-key";

const client = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      gcTime: 60_000,
    },
  },
});

const fixtures: Record<string, List[]> = {
  "10001": [
    { id: "501", name: "TypeScript", ownership: "owned" },
    { id: "502", name: "React", ownership: "external" },
    { id: "502", name: "React", ownership: "external" },
  ],
  "10002": [
    { id: "601", name: "Design", ownership: "owned" },
    { id: "602", name: "Backend", ownership: "external" },
  ],
};

function selectAccount(account: string) {
  document.cookie = account
    ? `twid=u%3D${account}; path=/`
    : "twid=; path=/; max-age=0";
}

async function seed() {
  for (const [account, lists] of Object.entries(fixtures)) {
    selectAccount(account);

    await save("lists", lists, account);
  }

  selectAccount("10001");
}

function Catalog() {
  const { lists, loading, error } = useQueryLists();

  const { data: shared = [] } = useQuery(queryListOptions(accountId()));

  const owned = shared.filter((list) => list.ownership === "owned");

  return (
    <main>
      <output data-testid="account">{accountId()}</output>

      <output data-testid="loading">{String(loading)}</output>

      <output data-testid="error">{error ? String(error) : ""}</output>

      <output data-testid="shared-lists">{JSON.stringify(shared)}</output>

      <output data-testid="owned-lists">{JSON.stringify(owned)}</output>

      <output data-testid="lists">{JSON.stringify(lists)}</output>

      <button type="button" onClick={() => selectAccount("10001")}>
        Conta A
      </button>

      <button type="button" onClick={() => selectAccount("10002")}>
        Conta B
      </button>

      <button type="button" onClick={() => selectAccount("10003")}>
        Conta vazia
      </button>

      <button type="button" onClick={() => selectAccount("")}>
        Logout
      </button>

      <button
        type="button"
        onClick={async () => {
          const account = accountId();

          await save("lists", [{ id: "999", name: "Atualizada" }], account);

          await client.invalidateQueries({
            queryKey: queryListKey(account),
            exact: true,
          });
        }}
      >
        Atualizar catálogo
      </button>
    </main>
  );
}

async function main() {
  const normalized = normalizeQueryLists([
    { id: "2", name: "Beta" },
    { id: "1", name: "Alpha" },
    { id: "2", name: "Beta" },
    { id: "invalid", name: "Inválida" },
    { id: "3", name: " " },
  ]);

  if (
    normalized.length !== 2 ||
    normalized[0].id !== "1" ||
    normalized[1].id !== "2"
  ) {
    throw new Error("Catalog normalization failed");
  }

  await seed();

  const root = document.getElementById("fixture");

  if (!root) {
    throw new Error("Fixture root missing");
  }

  createRoot(root).render(
    <QueryClientProvider client={client}>
      <Catalog />
    </QueryClientProvider>,
  );
}

void main().catch((error) => {
  console.error(error);

  document.body.dataset.fixtureError = String(error);

  throw error;
});
