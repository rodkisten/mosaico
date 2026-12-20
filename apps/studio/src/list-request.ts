import { createServerFn } from "@tanstack/react-start";
import { env } from "cloudflare:workers";
type Request =
  | { action: "lists" | "users" | "backup" | "operations" | "refresh-history" }
  | { action: "refresh" | "resume"; id: string }
  | {
      action: "copy";
      sourceListId: string;
      targetListId: string;
      userIds: string[];
    };
function validMembers(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 80 &&
    value.every((x) => typeof x === "string" && /^\d{1,30}$/.test(x))
  );
}
function isOperationId(value: unknown): value is string {
  return typeof value === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);
}
function validate(value: unknown): Request {
  if (typeof value !== "object" || value === null) throw new Error("Invalid request");
  const v = value as Record<string, unknown>;
  const isId = (x: unknown): x is string =>
    typeof x === "string" && /^\d{1,30}$/.test(x);
  switch (v.action) {
    case "lists":
    case "users":
    case "backup":
    case "operations":
    case "refresh-history":
      return { action: v.action };
    case "refresh":
      if (isId(v.id)) return { action: v.action, id: v.id };
      break;
    case "resume":
      if (
        isOperationId(v.id)
      )
        return { action: v.action, id: v.id };
      break;
    case "copy":
      return validateCopy(v);
  }
  throw new Error("Invalid request");
}
function validateCopy(v: Record<string, unknown>): Request {
  const isId = (x: unknown): x is string => typeof x === "string" && /^\d{1,30}$/.test(x);
      if (
        isId(v.sourceListId) &&
        isId(v.targetListId) &&
        validMembers(v.userIds)
      )
        return {
          action: "copy",
          sourceListId: v.sourceListId,
          targetListId: v.targetListId,
          userIds: v.userIds,
        };
  throw new Error("Invalid request");
}
export const listRequest = createServerFn({ method: "POST" })
  .validator(validate)
  .handler(async ({ data }) => {
    const token = (env as unknown as { LISTS_API_TOKEN?: string })
      .LISTS_API_TOKEN;
    if (!token) throw new Error("List Manager is not configured");
    const path =
      data.action === "refresh"
        ? "/lists/" + data.id + "/refresh"
        : data.action === "resume"
          ? "/operations/" + data.id + "/resume"
          : data.action === "copy"
            ? "/operations"
            : "/" + data.action;
    const write = ["refresh", "copy", "resume"].includes(data.action);
    const api = (env as unknown as { MOSAICO_API?: { fetch: typeof fetch } })
      .MOSAICO_API;
    if (!api) throw new Error("Mosaico service binding missing");
    const response = await api.fetch(
      "https://dev.mosaico.migos.club/v1" + path,
      {
        method: write ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: data.action === "copy" ? JSON.stringify(data) : undefined,
      },
    );
    if (!response.ok) {
      console.error("mosaico.api.failure", {
        action: data.action,
        status: response.status,
      });
      throw new Error("List API: " + response.status);
    }
    return await response.json();
  });
