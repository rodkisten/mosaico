import { ActivityIndicators } from "../../../packages/shared-ui/src/activity/activity-indicators";
import type { ActivitySnapshot } from "../../../packages/shared-ui/src/activity/activity-cache";
import { validActivityId } from "../../../packages/shared-ui/src/activity/activity-response";

export function MemberActivity({
  author,
  snapshot,
  loading,
  failed,
}: {
  author?: string;
  snapshot?: ActivitySnapshot;
  loading: boolean;
  failed: boolean;
}) {
  if (!validActivityId(author)) {
    return (
      <small className="text-xs opacity-60">
        Identidade do autor indisponível
      </small>
    );
  }

  if (snapshot) {
    return (
      <div className="grid min-w-0 gap-1">
        <ActivityIndicators counts={snapshot.counts} density="compact" />
        {failed && (
          <small className="text-xs opacity-60">Última consulta falhou</small>
        )}
      </div>
    );
  }

  return (
    <small className="text-xs opacity-60">
      {loading ? "Carregando atividade…" : "Atividade indisponível"}
    </small>
  );
}
