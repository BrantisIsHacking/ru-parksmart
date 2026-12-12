import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const NOW = new Date("2026-11-24T14:00:00Z");
const inMin = (m: number) => new Date(NOW.getTime() + m * 60_000);
const ok = (travel: number, clear: number) =>
  new Response(JSON.stringify({ routes: [{ summary: { travelTimeInSeconds: travel, noTrafficTravelTimeInSeconds: clear } }] }));

let traffic: typeof import("./traffic");
const fetchMock = vi.fn<(url: string) => Promise<Response>>();
const urls = () => fetchMock.mock.calls.map((c) => new URL(c[0]));

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("TOMTOM_API_KEY", "test-key");
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  fetchMock.mockReset().mockImplementation(async () => ok(1980, 1500));
  traffic = await import("./traffic");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("driveTimes", () => {
  it("reads minutes and how many of them are traffic", async () => {
    const t = await traffic.driveTimes("08817", ["busch"], inMin(30), NOW);
    expect(t?.get("busch")).toEqual({ min: 33, trafficMin: 8, live: true });
  });

  it("uses current roads for a trip soon, and a forecast for a later one", async () => {
    await traffic.driveTimes("08817", ["busch"], inMin(30), NOW);
    const later = await traffic.driveTimes("08817", ["busch"], inMin(187), NOW);
    const [soonUrl, laterUrl] = urls();
    expect(soonUrl.searchParams.has("arriveAt")).toBe(false);
    expect(laterUrl.searchParams.get("arriveAt")).toBe("2026-11-24T17:00:00.000Z");
    expect(later?.get("busch")?.live).toBe(false);
  });

  it("shares one lookup between students from the same ZIP, then refreshes it", async () => {
    await Promise.all([traffic.driveTimes("08817", ["busch"], inMin(30), NOW), traffic.driveTimes("08817", ["busch"], inMin(40), NOW)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await traffic.driveTimes("08817", ["busch"], inMin(30), inMin(6));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives nothing when one campus fails, and stops asking for a while", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("", { status: 403 }));
    expect(await traffic.driveTimes("08817", ["busch", "livingston"], inMin(30), NOW)).toBeNull();
    expect(await traffic.driveTimes("07030", ["busch"], inMin(30), inMin(1))).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await traffic.driveTimes("07030", ["busch"], inMin(30), inMin(6))).not.toBeNull();
  });

  it("stops at the daily cap, well inside TomTom's free plan", async () => {
    expect(traffic.MAX_CALLS_PER_DAY * 31).toBeLessThan(20_000);
    // A new 15-minute forecast slot each time, so nothing comes from the cache.
    for (let i = 0; i < traffic.MAX_CALLS_PER_DAY + 5; i++) await traffic.driveTimes("08817", ["busch"], inMin(120 + i * 15), NOW);
    expect(fetchMock).toHaveBeenCalledTimes(traffic.MAX_CALLS_PER_DAY);
  });

  it("does nothing without a key or for an unknown ZIP", async () => {
    expect(await traffic.driveTimes("00000", ["busch"], inMin(30), NOW)).toBeNull();
    vi.stubEnv("TOMTOM_API_KEY", "");
    expect(await traffic.driveTimes("08817", ["busch"], inMin(30), NOW)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
