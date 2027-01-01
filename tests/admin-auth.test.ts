import { afterEach, describe, expect, it } from "vitest";
import { adminAuthError } from "../lib/admin-auth";

const original = process.env.ADMIN_TOKEN;

function requestWith(token?: string): Request {
  return new Request("http://localhost/api/admin/jobs", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

afterEach(() => {
  if (original === undefined) delete process.env.ADMIN_TOKEN;
  else process.env.ADMIN_TOKEN = original;
});

describe("adminAuthError", () => {
  it("fails closed when ADMIN_TOKEN is missing", () => {
    delete process.env.ADMIN_TOKEN;
    expect(adminAuthError(requestWith("anything"))?.status).toBe(503);
  });

  it("requires a matching bearer token", () => {
    process.env.ADMIN_TOKEN = "a-very-long-admin-token-for-tests";
    expect(adminAuthError(requestWith())?.status).toBe(401);
    expect(adminAuthError(requestWith("salah"))?.status).toBe(401);
    expect(adminAuthError(requestWith("a-very-long-admin-token-for-tests"))).toBeNull();
  });
});
