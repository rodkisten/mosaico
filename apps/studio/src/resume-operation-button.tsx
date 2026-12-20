import { useState } from "react";
import { Button } from "@/components/ui/button";
import { listRequest } from "./list-request";

export function ResumeOperationButton({
  id,
  onResume,
}: {
  id: string;
  onResume: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  async function resume() {
    setBusy(true);
    setFeedback("");
    try {
      await listRequest({ data: { action: "resume", id } });
      setFeedback("Operação devolvida à fila.");
      await onResume();
    } catch {
      setFeedback("Não foi possível retomar. Recarregue a fila.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-1">
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => void resume()}
      >
        {busy ? "Retomando…" : "Retomar"}
      </Button>
      <p role="status" className="text-xs text-zinc-400">
        {feedback}
      </p>
    </div>
  );
}
