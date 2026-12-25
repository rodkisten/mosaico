import { describe, expect, it } from "vitest";
import { permits, validAccountId } from "../src/security/account-policy";
import {
  bearerCredential,
  credentialHash,
  generateCredential,
  validCredential,
} from "../src/security/account-credential";

describe("account permissions", () => {
  it("denies missing permissions", () => {
    expect(permits(undefined, "read")).toBe(false);
  });

  it("denies unknown permissions", () => {
    expect(permits("owner", "read")).toBe(false);
  });

  it("prevents read privilege escalation", () => {
    expect(permits("read", "write")).toBe(false);
    expect(permits("read", "admin")).toBe(false);
  });

  it("prevents write privilege escalation", () => {
    expect(permits("write", "admin")).toBe(false);
  });

  it("allows inherited permissions", () => {
    expect(permits("admin", "write")).toBe(true);
    expect(permits("admin", "read")).toBe(true);
    expect(permits("write", "read")).toBe(true);
  });

  it("accepts numeric account identities", () => {
    expect(validAccountId("123456")).toBe(true);
  });

  it("rejects usernames and malformed identities", () => {
    for (const value of ["", "@rod", "12/34", "12 34", "1".repeat(31), null]) {
      expect(validAccountId(value)).toBe(false);
    }
  });
});

describe("individual credentials", () => {
  it("generates unique opaque credentials", () => {
    const first = generateCredential();
    const second = generateCredential();

    expect(validCredential(first)).toBe(true);
    expect(first).not.toBe(second);
  });

  it("hashes credentials deterministically", async () => {
    const token = generateCredential();
    const hash = await credentialHash(token);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toBe(token);
    expect(await credentialHash(token)).toBe(hash);
  });

  it("rejects legacy administrative token format", () => {
    expect(bearerCredential("Bearer legacy")).toBeNull();
  });

  it("rejects missing or malformed authorization", () => {
    expect(bearerCredential(undefined)).toBeNull();
    expect(bearerCredential("Basic abc")).toBeNull();
    expect(bearerCredential("Bearer ")).toBeNull();
  });

  it("extracts a valid individual credential", () => {
    const token = generateCredential();
    expect(bearerCredential("Bearer " + token)).toBe(token);
  });

  it("rejects malformed credentials before hashing", async () => {
    await expect(credentialHash("invalid")).rejects.toThrow(
      "INVALID_CREDENTIAL",
    );
  });
});
