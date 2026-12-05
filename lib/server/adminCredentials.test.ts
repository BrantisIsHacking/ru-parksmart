import { describe, expect, it } from "vitest";
import { adminCredentialMode } from "./adminCredentials";

describe("adminCredentialMode", () => {
  it("prefers an explicit service account, even on Google infrastructure", () => {
    expect(adminCredentialMode({ FIREBASE_SERVICE_ACCOUNT: '{"a":1}', K_SERVICE: "web" })).toBe("service-account");
  });

  it("uses Google default credentials on App Hosting / Cloud Run", () => {
    expect(adminCredentialMode({ K_SERVICE: "web" })).toBe("google-default");
    expect(adminCredentialMode({ FIREBASE_CONFIG: '{"projectId":"p"}' })).toBe("google-default");
  });

  it("returns none locally with no Firebase env (in-memory store)", () => {
    expect(adminCredentialMode({})).toBe("none");
    expect(adminCredentialMode({ FIREBASE_SERVICE_ACCOUNT: "" })).toBe("none");
  });
});
