import { hasMosaicoCredential, mosaicoRequest } from "./mosaico-client";

export async function acquireSmartListLease(owner: string) {
  if (!(await hasMosaicoCredential(owner)))
    throw Error("Configure Mosaico para executar Smart Lists");
  const path = "/smart-lists/" + owner + "/lease/";
  const started = performance.now();
  const claim = await mosaicoRequest<{ token: string; ttl: number }>(
    owner,
    "POST",
    path + "claim",
  );
  let deadline = started + Math.min(claim.ttl, 120_000) - 5_000;
  let closed = false;
  let lost = false;
  let timer: ReturnType<typeof setTimeout>;
  const assert = () => {
    if (closed || lost || !(performance.now() < deadline))
      throw Error("Lease Smart Lists expirado ou perdido");
  };
  async function heartbeat() {
    if (closed || lost) return;
    const sent = performance.now();
    try {
      assert();
      const reply = await mosaicoRequest<{ ttl: number }>(
        owner,
        "POST",
        path + "heartbeat",
        undefined,
        claim.token,
      );
      deadline = sent + Math.min(reply.ttl, 120_000) - 5_000;
      if (!closed) timer = setTimeout(heartbeat, 30_000);
    } catch {
      lost = true;
    }
  }
  timer = setTimeout(heartbeat, 30_000);
  return {
    assert,
    async release() {
      closed = true;
      clearTimeout(timer);
      await mosaicoRequest(
        owner,
        "POST",
        path + "release",
        undefined,
        claim.token,
      );
    },
  };
}
