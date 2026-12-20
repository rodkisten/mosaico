import type { Entry } from "./debug";

export type Area =
  | "lists"
  | "relay"
  | "mosaico"
  | "graphql"
  | "storage"
  | "system";
export type Severity = "error" | "warning" | "success" | "activity";
export type Diagnostic = {
  key: string;
  area: Area;
  title: string;
  severity: Severity;
  summary: string;
  events: Entry[];
  time: string;
  count: number;
  advice?: string;
  target?: "lists" | "relay" | "mosaico";
};

export const areaLabels: Record<Area, string> = {
  lists: "Listas",
  relay: "Relay e curtidas",
  mosaico: "Mosaico",
  graphql: "GraphQL",
  storage: "Armazenamento",
  system: "Sistema",
};

function severity(status: string): Severity {
  if (/error|fail|denied|429/i.test(status)) return "error";
  if (/warning|uncertain|blocked|partial/i.test(status)) return "warning";
  if (/^(ok|complete|sent|success)$/.test(status)) return "success";
  return "activity";
}

function area(events: Entry[]): Area {
  const feature = events[0].feature.toLowerCase();
  const description = events.map((e) => e.query + " " + e.detail).join(" ");
  if (/mosaico/.test(feature)) return "mosaico";
  if (/relay|likes/.test(feature)) return "relay";
  if (/list|member|smart-list/.test(feature)) return "lists";
  if (/indexeddb|storage/.test(feature)) return "storage";
  if (/relay|likes|curtidas/i.test(description)) return "relay";
  if (/list|member|lista/i.test(description)) return "lists";
  if (/graphql|mutation/.test(feature)) return "graphql";
  return "system";
}

function explain(message: string, group: Area): string {
  if (/429|rate.limit|limite de requisições|cooldown/i.test(message))
    return "Limite de requisições. Aguarde a retomada automática; não force novas tentativas.";
  if (/401|403|sessão indisponível|autenticação|conta alterada/i.test(message))
    return "Confira a sessão e as permissões da conta. Não repita a operação com outra conta.";
  if (/snapshot inválido|avatarUrl/i.test(message))
    return "O Mosaico rejeitou os dados da lista. Revise a pendência na sincronização; repetir sem corrigir os dados não resolve.";
  if (/operação indisponível|não descoberta|operation discovery/i.test(message))
    return "A operação do X ainda não está disponível. Abra a tela nativa correspondente para atualizar o catálogo.";
  if (
    /não confirmado|não confirmada|uncertain|referências remotas ausentes/i.test(
      message,
    )
  )
    return "O resultado não foi confirmado. Consulte o estado atual antes de repetir.";
  if (/cursor|paginação/i.test(message))
    return "A leitura não terminou. Não trate os dados parciais como uma lista completa.";
  if (/HTTP 5\d\d|falha de conexão|tempo limite|network/i.test(message))
    return "Serviço ou conexão indisponível. Aguarde o retry e confira a conectividade.";
  if (group === "relay")
    return "Confira o destino, a conexão e a fila de entregas no Relay.";
  if (group === "mosaico")
    return "Confira as listas pendentes e o estado da sincronização no Mosaico.";
  if (group === "lists")
    return "Confira a propriedade da lista e o progresso antes de repetir a ação.";
  if (group === "storage")
    return "Verifique o armazenamento do navegador. Não apague dados sem backup.";
  return "Abra os detalhes técnicos e copie o relatório para investigar a causa.";
}

function operationTitle(events: Entry[], trace: boolean): string {
  const first = events[events.length - 1];
  if (trace) {
    if (first.feature === "mosaico-trace") return "Sincronizar lista";
    if (first.status === "queued")
      return first.detail.split(" · ")[0] || "Operação";
    return first.feature === "mosaico-mutation"
      ? "Operação Mosaico"
      : "Operação X";
  }
  const latest = events[0];
  const match = latest.query.match(/\/graphql\/[^/]+\/([^/?]+)/);
  if (match) return match[1];
  if (latest.feature === "relay-likes" && latest.query === "import")
    return "Importar curtidas";
  if (latest.feature === "relay" && latest.query === "remote-status")
    return "Consultar fila remota";
  if (/^https?:\/\//.test(latest.query))
    return latest.feature === "graphql-bootstrap"
      ? "Descoberta GraphQL"
      : latest.feature;
  return latest.query || latest.feature;
}

export function buildDiagnostics(rows: Entry[]): Diagnostic[] {
  const groups = new Map<string, Entry[]>();
  for (const [index, row] of rows.entries()) {
    const trace = ["mutation", "mosaico-trace", "mosaico-mutation"].includes(
      row.feature,
    );
    const key = trace
      ? row.feature + ":" + row.query
      : "event:" + (row.id ?? index + ":" + row.time);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups].map(([key, events]) => {
    const latest = events[0];
    const trace = !key.startsWith("event:");
    const group = area(events);
    const level =
      latest.feature === "mosaico-trace" && latest.status === "ok"
        ? "activity"
        : severity(latest.status);
    const summary = latest.detail || latest.status;
    const target =
      group === "lists" || group === "relay" || group === "mosaico"
        ? group
        : undefined;
    return {
      key,
      area: group,
      title: operationTitle(events, trace),
      severity: level,
      summary,
      events,
      time: latest.time,
      count: trace ? 1 : latest.count,
      advice:
        level === "error" || level === "warning"
          ? explain(summary + " " + latest.query, group)
          : undefined,
      target,
    };
  });
}

export function diagnosticMatches(item: Diagnostic, query: string) {
  const term = query.trim().toLowerCase();
  if (!term) return true;
  return [
    item.title,
    item.summary,
    areaLabels[item.area],
    item.advice,
    ...item.events.flatMap((e) => [e.query, e.detail, e.feature, e.status]),
  ].some((value) => value?.toLowerCase().includes(term));
}
