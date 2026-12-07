import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE } from "./profileSchema";
import { profileAfterSignIn } from "./profileSync";

const remote = { ...EMPTY_PROFILE, permitId: "commuter-busch" };
const visit = { ...EMPTY_PROFILE, permitId: "commuter-livingston" };
const cached = { ...EMPTY_PROFILE, permitId: "commuter-cook" };

describe("profileAfterSignIn", () => {
  it("uploads a local copy whose last save never reached the server", () => {
    expect(profileAfterSignIn({ remote, cache: { profile: cached, dirty: true }, visit })).toEqual({ profile: cached, upload: true });
  });

  it("uses the account's saved profile over what was entered this visit", () => {
    expect(profileAfterSignIn({ remote, cache: null, visit })).toEqual({ profile: remote, upload: false });
  });

  it("saves this visit's entries to an account that has no profile yet", () => {
    expect(profileAfterSignIn({ remote: null, cache: null, visit })).toEqual({ profile: visit, upload: true });
  });

  it("starts empty, without saving, when there's nothing anywhere", () => {
    expect(profileAfterSignIn({ remote: null, cache: null, visit: null })).toEqual({ profile: EMPTY_PROFILE, upload: false });
    expect(profileAfterSignIn({ remote: null, cache: null, visit: EMPTY_PROFILE })).toEqual({ profile: EMPTY_PROFILE, upload: false });
  });
});
