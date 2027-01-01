import { afterEach, describe, expect, it } from "vitest";
import { adminAuthError, isAdminPanelEnabled } from "../lib/admin-auth";

const original = process.env.ADMIN_TOKEN;
const originalEnabled = process.env.ADMIN_PANEL_ENABLED;

function requestWith(token?: string): Request {
  return new Request("http://localhost/api/admin/jobs", {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

afterEach(() => {
  if (original === undefined) delete process.env.ADMIN_TOKEN;
  else process.env.ADMIN_TOKEN = original;
  if (originalEnabled === undefined) delete process.env.ADMIN_PANEL_ENABLED;
  else process.env.ADMIN_PANEL_ENABLED = originalEnabled;
});

describe("adminAuthError", () => {
  it("returns 404 everywhere while the admin panel is disabled", () => {
    process.env.ADMIN_TOKEN = "a-very-long-admin-token-for-tests";
    delete process.env.ADMIN_PANEL_ENABLED;
    expect(isAdminPanelEnabled()).toBe(false);
    const response = adminAuthError(
      requestWith("a-very-long-admin-token-for-tests"),
    );
    expect(response?.status).toBe(404);
    process.env.ADMIN_PANEL_ENABLED = "false";
    expect(adminAuthError(requestWith())?.status).toBe(404);
  });

  it("fails closed when ADMIN_TOKEN is missing", () => {
    process.env.ADMIN_PANEL_ENABLED = "true";
    delete process.env.ADMIN_TOKEN;
    expect(adminAuthError(requestWith("anything"))?.status).toBe(503);
  });

  it("requires a matching bearer token", () => {
    process.env.ADMIN_PANEL_ENABLED = "true";
    process.env.ADMIN_TOKEN = "a-very-long-admin-token-for-tests";
    expect(adminAuthError(requestWith())?.status).toBe(401);
    expect(adminAuthError(requestWith("salah"))?.status).toBe(401);
    expect(adminAuthError(requestWith("a-very-long-admin-token-for-tests"))).toBeNull();
  });
});
