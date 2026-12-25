import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import type { Server } from "node:http";
import { createApp } from "../src/app";

let server: Server;
let baseUrl = "";

before(async () => {
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe("LearnFlow API Security & Contract Smoke Tests", () => {
  it("GET /health returns status ok", async () => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as { status: string; timestamp: string };
    assert.equal(body.status, "ok");
    assert.ok(body.timestamp);
  });

  it("CORS allows PUT requests for frontend planner preferences", async () => {
    const res = await fetch(`${baseUrl}/me/planner-preferences`, {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "PUT",
      },
    });
    assert.ok(res.status === 200 || res.status === 204);
    const allowMethods = res.headers.get("access-control-allow-methods") ?? "";
    assert.ok(allowMethods.includes("PUT"), `Expected PUT in Access-Control-Allow-Methods, got: ${allowMethods}`);
  });

  it("rejects unauthenticated requests to protected LMS and Planner endpoints with { error: { code, message } }", async () => {
    const protectedEndpoints = [
      { method: "GET", path: "/me" },
      { method: "POST", path: "/me/ensure-profile" },
      { method: "GET", path: "/account-switcher" },
      { method: "POST", path: "/account-switcher/link" },
      { method: "POST", path: "/account-switcher/switch" },
      { method: "POST", path: "/account-switcher/direct-switch" },
      { method: "GET", path: "/me/study-sessions" },
      { method: "GET", path: "/me/study-progress" },
      { method: "GET", path: "/me/study-availability" },
      { method: "POST", path: "/suggest" },
      { method: "POST", path: "/files/signed-upload" },
      { method: "GET", path: "/admin/users" },
      { method: "GET", path: "/admin/reported-posts" },
      { method: "DELETE", path: "/courses/00000000-0000-0000-0000-000000000000" },
    ];

    for (const ep of protectedEndpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: ep.method,
        headers: { "Content-Type": "application/json" },
        ...(ep.method === "POST" ? { body: "{}" } : {}),
      });
      assert.equal(res.status, 401, `${ep.method} ${ep.path} should return 401`);
      const json = (await res.json()) as { error?: { code?: string; message?: string } };
      assert.equal(json.error?.code, "UNAUTHORIZED");
      assert.ok(json.error?.message);
    }
  });
});
