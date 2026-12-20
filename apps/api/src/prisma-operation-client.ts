import { z } from "zod";

const id = z.string().regex(/^\d{1,30}$/);
const operationSchema = z.object({
  id: z.uuid(),
  account_id: id.nullable(),
  status: z.enum(["pending", "running", "complete", "failed"]),
  payload: z.string(),
  lease_until: z.number().nullable(),
  retry_at: z.number().nullable(),
  cooldown_until: z.number().nullable(),
  attempts: z.number().int(),
});

const payloadSchema = z
  .object({
    sourceListId: id,
    targetListId: id,
    userIds: z.array(id).min(1).max(80),
  })
  .refine((value) => value.sourceListId !== value.targetListId);

const pageSchema = z.object({
  items: z.array(operationSchema),
  nextCursor: z.string().nullable(),
});

const memberSchema = z.object({
  user_id: id,
  status: z.enum(["pending", "complete", "failed"]),
});

const claimSchema = operationSchema.omit({ cooldown_until: true }).extend({
  account_id: id,
  provider: z.literal("prisma"),
  lease_token: z.uuid(),
  lease_until: z.number().int(),
});

export type QueueOperation = z.infer<typeof operationSchema>;
export type OperationPayload = z.infer<typeof payloadSchema>;
export type QueueClaim = z.infer<typeof claimSchema>;

export type QueueRequest = (
  path: string,
  method: "GET" | "POST",
  body?: unknown,
  lease?: string,
) => Promise<Response>;

export function parseOperationPayload(
  operation: QueueOperation,
): OperationPayload {
  const parsed = payloadSchema.parse(JSON.parse(operation.payload));
  return { ...parsed, userIds: [...new Set(parsed.userIds)] };
}

export class PrismaQueueClient {
  constructor(private readonly request: QueueRequest) {}

  private async json(
    path: string,
    method: "GET" | "POST",
    body?: unknown,
    lease?: string,
  ): Promise<unknown> {
    const response = await this.request(path, method, body, lease);
    if (!response.ok) throw new Error("QUEUE_HTTP_" + response.status);
    return response.json();
  }

  async next(
    accountId: string,
    now = Date.now(),
    operationId?: string,
  ): Promise<QueueOperation | null> {
    if (operationId !== undefined) z.uuid().parse(operationId);
    let cursor: string | null = null;
    const seen = new Set<string>();
    do {
      if (seen.size >= 100) throw new Error("QUEUE_PAGE_LIMIT");
      const page = pageSchema.parse(
        await this.json(
          "/operations?limit=100" +
            (cursor ? "&after=" + encodeURIComponent(cursor) : ""),
          "GET",
        ),
      );
      const next = page.items.find(
        (item) =>
          (operationId === undefined || item.id === operationId) &&
          item.account_id === accountId &&
          item.attempts < 5 &&
          Math.max(item.retry_at ?? 0, item.cooldown_until ?? 0) <= now &&
          (item.status === "pending" ||
            (item.status === "running" && (item.lease_until ?? 0) <= now)),
      );
      if (next) return next;
      cursor = page.nextCursor;
      if (cursor) {
        if (seen.has(cursor)) throw new Error("QUEUE_CURSOR_REPEATED");
        seen.add(cursor);
      }
    } while (cursor);
    return null;
  }

  async claim(operationId: string, accountId: string): Promise<QueueClaim> {
    const claim = claimSchema.parse(
      await this.json("/operations/" + operationId + "/claim", "POST", {
        provider: "prisma",
        accountId,
      }),
    );
    if (claim.id !== operationId || claim.account_id !== accountId) {
      throw new Error("QUEUE_CLAIM_MISMATCH");
    }
    return claim;
  }

  async heartbeat(claim: QueueClaim): Promise<number> {
    const result = z
      .object({ leaseUntil: z.number().int() })
      .parse(
        await this.json(
          "/operations/" + claim.id + "/heartbeat",
          "POST",
          undefined,
          claim.lease_token,
        ),
      );
    return result.leaseUntil;
  }

  async members(claim: QueueClaim) {
    return z
      .array(memberSchema)
      .parse(await this.json("/operations/" + claim.id + "/members", "GET"));
  }

  async authorizeMember(claim: QueueClaim, listId: string, userId: string) {
    const result = z
      .object({ authorized: z.literal(true), leaseUntil: z.number().int() })
      .parse(
        await this.json(
          "/operations/" + claim.id + "/authorize-member",
          "POST",
          {
            accountId: claim.account_id,
            listId,
            userId,
            action: "add",
          },
          claim.lease_token,
        ),
      );
    if (result.leaseUntil <= Date.now() + 5000) throw new Error("LEASE_LOST");
  }

  async checkpoint(claim: QueueClaim, userId: string) {
    await this.json(
      "/operations/" + claim.id + "/members/" + userId,
      "POST",
      { status: "complete" },
      claim.lease_token,
    );
  }

  async result(claim: QueueClaim, body: unknown) {
    await this.json(
      "/operations/" + claim.id + "/result",
      "POST",
      body,
      claim.lease_token,
    );
  }
}
