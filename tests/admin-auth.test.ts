import { afterEach, describe, expect, it } from "vitest";
import { adminAuthError, isAdminPanelEnabled } from "../lib/admin-auth";

const original = process.env.ADMIN_TOKEN;
const originalEnabled = process.env.ADMIN_PANEL_ENABLED;

function requestWith(token?: string): Request {
  return new Request("http://localhost/api/admin/usage", {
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
  it("returns 404 while ADMIN_PANEL_ENABLED is explicitly false", () => {
    process.env.ADMIN_TOKEN = "a-very-long-admin-token-for-tests";
    process.env.ADMIN_PANEL_ENABLED = "false";
    expect(isAdminPanelEnabled()).toBe(false);
    const response = adminAuthError(
      requestWith("a-very-long-admin-token-for-tests"),
    );
    expect(response?.status).toBe(404);
    expect(adminAuthError(requestWith())?.status).toBe(404);
  });

  it("stays hidden when neither the flag nor ADMIN_TOKEN is configured", () => {
    delete process.env.ADMIN_TOKEN;
    delete process.env.ADMIN_PANEL_ENABLED;
    expect(isAdminPanelEnabled()).toBe(false);
  });

  it("enables the panel automatically when ADMIN_TOKEN is configured", () => {
    process.env.ADMIN_TOKEN = "a-very-long-admin-token-for-tests";
    delete process.env.ADMIN_PANEL_ENABLED;
    expect(isAdminPanelEnabled()).toBe(true);
    expect(
      adminAuthError(requestWith("a-very-long-admin-token-for-tests")),
    ).toBeNull();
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
