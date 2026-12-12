"use client";
// Home: a full-screen campus map (modeled on maps.rutgers.edu) with the plan in a
// bottom sheet (a side panel on wide screens). Students can plan to their next
// class, any building (search or tap) or any spot (tap empty ground).
import type { FeatureCollection, Geometry } from "geojson";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckinCard } from "@/components/CheckinCard";
import { CheckinOptIn } from "@/components/CheckinOptIn";
import { Evidence } from "@/components/Evidence";
import { lotParts } from "@/components/LotPicker";
import { MapView } from "@/components/MapView";
import type { ClassMark, MapFocus, MapLotRow, MapRoute, MapSelection } from "@/components/mapTypes";
import { SatisfactionPrompt } from "@/components/SatisfactionPrompt";
import { StatusBadge } from "@/components/StatusBadge";
import { api, track } from "@/lib/client/identity";
import {
  clearPending,
  getPending,
  optInState,
  setOptInState,
  setPending,
  subscribePush,
  type PendingTrip,
} from "@/lib/client/checkin";
import { clock } from "@/lib/client/format";
import { useProfile } from "@/lib/client/profile";
import { useBuildings } from "@/lib/client/buildings";
import { classRoom, classWhen, resolveClassBuilding } from "@/lib/classes";
import { byLotName, CAMPUS_BOUNDS, CAMPUS_LABEL, CAMPUS_ORDER, groupByCampus } from "@/lib/campus";
import { rankBuildings, rankLots } from "@/lib/search";
import busData from "@/data/busRoutes.json";
import type { TripOption, TripPlan } from "@/lib/planner/parkOrRide";
import type { ClassEntry, LatLng } from "@/lib/types";

interface RecommendResponse {
  nextClass: (ClassEntry & { startsAt: string }) | null;
  plan: TripPlan | null;
  leaveBy: string | null;
}

interface TripRequest {
  destination?: string;
  destinationPoint?: LatLng & { label?: string };
  arriveBy: string;
}

interface LotShapeProps {
  name: string;
  lotId: string | null;
}

/** "Park by 10:53 AM, then a 4 minute walk." / bus version. */
function routeSentence(o: TripOption): string {
  if (o.mode === "walk") return `Park by ${clock(o.parkBy)}, then a ${o.walkMin} minute walk.`;
  const b = o.bus!;
  return `Park by ${clock(o.parkBy)}. Walk ${b.walkToStopMin} min to ${b.fromStop} and take the ${b.routeId} at ${clock(b.departAt)}, a ${b.rideMin} minute ride.`;
}

const FIVE_MIN = 5 * 60 * 1000;

/** "HH:MM" in New Brunswick time, `addMin` from now, rounded up to 5 minutes. */
function campusClockIn(addMin: number): string {
  const d = new Date(Date.now() + addMin * 60_000);
  const [h, m] = d
    .toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/New_York" })
    .split(":")
    .map(Number);
  const total = Math.ceil((h * 60 + m) / 5) * 5;
  return `${String(Math.floor(total / 60) % 24).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

const BUS_STOPS = (() => {
  const seen = new Map<string, { name: string; center: LatLng }>();
  for (const r of busData.routes) for (const s of r.stops) if (!seen.has(s.name)) seen.set(s.name, { name: s.name, center: s.center });
  return [...seen.values()];
})();

/** Phone bottom sheet: just the map (handle only), a short middle view, or the whole screen. */
type Sheet = "map" | "mid" | "full";
const SHEET_ORDER: Sheet[] = ["map", "mid", "full"];
/** Height of the "map" position: the drag handle alone. Matches h-11. */
const SHEET_HANDLE_PX = 44;
/** The middle position, as a share of the map area. Matches h-[38%]. */
const SHEET_MID = 0.38;
type View = "plan" | "lot" | "place";

export default function Home() {
  const [profile, updateProfile] = useProfile();
  const openedAt = useRef<number>(Date.now());
  const [rec, setRec] = useState<RecommendResponse | null>(null);
  const [rows, setRows] = useState<MapLotRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState<TripOption | null>(null);
  const tripCall = useRef(0);
  const [askOptIn, setAskOptIn] = useState<TripOption | null>(null);
  const [checkin, setCheckin] = useState<PendingTrip | null>(null);
  /** The trip id this page stored as pending, so the check-in timer follows trip changes. */
  const [pendingId, setPendingId] = useState<string | null>(null);

  // Map state.
  const [lotShapes, setLotShapes] = useState<FeatureCollection<Geometry, LotShapeProps> | null>(null);
  const { shapes: buildingShapes, buildings } = useBuildings();
  const [showClasses, setShowClasses] = useState(true);
  const [selection, setSelection] = useState<MapSelection | null>(null);
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const focusKey = useRef(0);
  const [view, setView] = useState<View>("plan");
  const [sheet, setSheet] = useState<Sheet>("map");
  // Dragging the sheet: the height follows the finger, then snaps to the nearest position.
  const sheetRef = useRef<HTMLElement>(null);
  const drag = useRef<{ startY: number; startH: number; areaH: number; lastY: number; lastT: number; v: number; moved: boolean } | null>(null);
  const [dragH, setDragH] = useState<number | null>(null);
  /** Bring the sheet up when there's something new to read in it (a tapped place, a plan, a check-in). */
  const raiseSheet = useCallback(() => setSheet((s) => (s === "map" ? "mid" : s)), []);
  const [placeTime, setPlaceTime] = useState(() => campusClockIn(30));
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);

  // The "My classes" toggle is a per-phone preference.
  useEffect(() => {
    try {
      if (localStorage.getItem("rups.showClasses") === "0") setShowClasses(false);
    } catch {
      /* private mode: default on */
    }
  }, []);

  const flyTo = useCallback((f: Omit<MapFocus, "key">) => setFocus({ ...f, key: ++focusKey.current }), []);

  // Lot outlines are a static file; load them once. (Buildings come from useBuildings.)
  useEffect(() => {
    let live = true;
    fetch("/geo/lots.geojson")
      .then((r) => r.json())
      .then((lots) => {
        if (live) setLotShapes(lots);
      })
      .catch(() => {
        /* the map still works with lot markers only */
      });
    return () => {
      live = false;
    };
  }, []);

  const load = useCallback(
    async (override?: TripRequest) => {
      if (!profile) return;
      setLoading(true);
      setError(null);
      try {
        // No permit yet: the map still shows every lot and how full it's likely to be; the plan waits for a permit.
        if (!profile.permitId) {
          const status = (await fetch("/api/status").then((res) => res.json())) as { lots: MapLotRow[] };
          setRec(null);
          setRows(status.lots);
          return;
        }
        const [r, status] = await Promise.all([
          api<RecommendResponse>("/api/recommend", {
            permitId: profile.permitId,
            classes: profile.classes,
            // Residents already live on campus: no "leave home by" time.
            commuteMin: profile.permitId.startsWith("resident-") ? null : profile.commuteMin,
            homeZip: profile.permitId.startsWith("resident-") ? null : profile.homeZip,
            ...(override ?? {}),
          }),
          fetch(`/api/status?permit=${encodeURIComponent(profile.permitId)}`).then((res) => res.json() as Promise<{ lots: MapLotRow[] }>),
        ]);
        setRec(r);
        setRows(status.lots);
        setChosen(null);
        // Show the whole trip: the recommended lot and the destination.
        const best = r.plan?.recommended;
        const lot = best && status.lots.find((row) => row.lot.id === best.lotId)?.lot;
        if (r.plan && lot) flyTo({ bounds: [lot.center, r.plan.destinationCenter, ...(best?.bus ? [best.bus.fromStopCenter, best.bus.toStopCenter] : [])] });
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    },
    [profile, flyTo],
  );

  const profileReady = !!profile;
  useEffect(() => {
    if (!profile) return;
    if (profile.permitId) track("app_open");
    openedAt.current = Date.now();
    load();
    // Run once per profile load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileReady, profile?.permitId]);

  // Show the check-in card when the student opened the notification, or when park time + 5 min has passed.
  // Re-checked when the app comes back to the foreground, and by a timer while the page stays open.
  useEffect(() => {
    if (!profile?.permitId) return;
    const check = () => {
      const pending = getPending();
      const url = new URL(window.location.href);
      const fromLink = url.searchParams.get("checkin");
      if (fromLink !== null) {
        url.searchParams.delete("checkin");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
      if (pending && ((fromLink !== null && fromLink === pending.tripId) || Date.now() >= Date.parse(pending.parkBy) + FIVE_MIN)) {
        setCheckin((cur) => (cur?.tripId === pending.tripId ? cur : pending));
      }
    };
    check();
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", check);
    const pending = getPending();
    const wait = pending ? Date.parse(pending.parkBy) + FIVE_MIN - Date.now() : -1;
    // setTimeout overflows past ~24.8 days; trips are at most 24 h ahead.
    const timer = wait > 0 && wait < 2 ** 31 - 1 ? window.setTimeout(check, wait + 1000) : undefined;
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", check);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [profile?.permitId, pendingId]);

  // A failed trip never blocks the student.
  const startTrip = async (opt: TripOption, wantPush: boolean, askPermission = false) => {
    const mine = ++tripCall.current;
    clearPending(); // the old trip is replaced even if this one fails
    setCheckin(null);
    try {
      const push = wantPush ? await subscribePush(askPermission) : null;
      if (askPermission && !push) setOptInState("off");
      const { tripId } = await api<{ tripId: string }>("/api/trips", {
        lotId: opt.lotId,
        parkBy: opt.parkBy,
        ...(push ? { push } : {}),
      });
      if (mine === tripCall.current) {
        setPending({ tripId, lotId: opt.lotId, lotName: opt.lotName, parkBy: opt.parkBy });
        setPendingId(tripId);
      }
    } catch {
      /* swallowed */
    }
  };

  const answerOptIn = (on: boolean) => {
    const opt = askOptIn;
    setOptInState(on ? "on" : "off");
    setAskOptIn(null);
    if (opt) void startTrip(opt, on, on);
  };

  const choose = (opt: TripOption) => {
    const plan = rec?.plan;
    const followed = opt.lotId === plan?.recommended?.lotId;
    track("decision", { decisionMs: Date.now() - openedAt.current, followedRecommendation: followed, mode: opt.mode }, opt.lotId);
    if (plan?.parkAndRide && followed) track("parkorride_followed", { mode: opt.mode }, opt.lotId);
    updateProfile({ lastLotId: opt.lotId, decisions: (profile?.decisions ?? 0) + 1 });
    setChosen(opt);
    setView("plan");
    clearPending(); // a new choice replaces the old pending trip, even while the opt-in card is open
    setCheckin(null);
    if (optInState() === "unasked") setAskOptIn(opt);
    else void startTrip(opt, optInState() === "on");
  };

  useEffect(() => {
    if (checkin || askOptIn) raiseSheet();
  }, [checkin, askOptIn, raiseSheet]);

  // ---- sheet dragging (phones) ----
  // The handle and the sheet's content can both drag it. These helpers use only refs and
  // state setters, so the native touch listeners below can call them safely.
  const snapHeights = (areaH: number): Record<Sheet, number> => ({ map: SHEET_HANDLE_PX, mid: areaH * SHEET_MID, full: areaH });
  const dragStart = (y: number, t: number): boolean => {
    const el = sheetRef.current;
    if (!el?.parentElement) return false;
    drag.current = { startY: y, startH: el.getBoundingClientRect().height, areaH: el.parentElement.clientHeight, lastY: y, lastT: t, v: 0, moved: false };
    return true;
  };
  const dragMove = (y: number, t: number) => {
    const d = drag.current;
    if (!d) return;
    if (!d.moved && Math.abs(y - d.startY) < 6) return;
    d.moved = true;
    const dt = t - d.lastT;
    if (dt > 0) d.v = (y - d.lastY) / dt; // px per ms, positive = moving down
    d.lastY = y;
    d.lastT = t;
    setDragH(Math.min(d.areaH, Math.max(SHEET_HANDLE_PX, d.startH - (y - d.startY))));
  };
  /** Ends a drag and snaps. Returns false if the finger never moved (a tap). */
  const dragEnd = (y: number, t: number): boolean => {
    const d = drag.current;
    drag.current = null;
    setDragH(null);
    if (!d?.moved) return false;
    const h = Math.min(d.areaH, Math.max(SHEET_HANDLE_PX, d.startH - (y - d.startY)));
    const snaps = snapHeights(d.areaH);
    let next: Sheet;
    // A finger that rested before lifting is placing the sheet, not flicking it.
    const flickV = t - d.lastT > 80 ? 0 : d.v;
    if (Math.abs(flickV) > 0.5) {
      // A flick goes to the next position in its direction.
      const up = flickV < 0;
      const ordered = SHEET_ORDER.filter((k) => (up ? snaps[k] > h + 1 : snaps[k] < h - 1));
      next = ordered.length ? (up ? ordered[0] : ordered[ordered.length - 1]) : up ? "full" : "map";
    } else {
      next = SHEET_ORDER.reduce((a, b) => (Math.abs(snaps[b] - h) < Math.abs(snaps[a] - h) ? b : a));
    }
    setSheet(next);
    return true;
  };
  const dragCancel = () => {
    drag.current = null;
    setDragH(null);
  };
  const stepSheet = () => setSheet((s) => SHEET_ORDER[(SHEET_ORDER.indexOf(s) + 1) % SHEET_ORDER.length]);

  const onSheetPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    // Keep receiving the pointer after the finger leaves the handle.
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStart(e.clientY, e.timeStamp);
  };
  const onSheetPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => dragMove(e.clientY, e.timeStamp);
  const onSheetPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    // A tap steps through the positions: map, middle, full, then back to the map.
    if (drag.current && !dragEnd(e.clientY, e.timeStamp)) stepSheet();
  };

  // Dragging from the content, like a maps app: pulling down while it's scrolled to the top
  // lowers the sheet, and pushing up below "full" raises it. Anything else scrolls as usual.
  // Native listeners, because React's touch listeners are passive and can't stop the scroll.
  const sheetContentRef = useRef<HTMLDivElement>(null);
  const sheetNow = useRef<Sheet>(sheet);
  sheetNow.current = sheet;
  const hasProfile = !!profile?.permitId;
  useEffect(() => {
    const el = sheetContentRef.current;
    if (!el) return;
    let startY = 0;
    let mode: "undecided" | "drag" | "scroll" = "scroll";
    const onStart = (e: TouchEvent) => {
      // Wide screens show a side panel; nothing to drag there.
      if (e.touches.length !== 1 || window.matchMedia("(min-width: 768px)").matches) {
        mode = "scroll";
        return;
      }
      startY = e.touches[0].clientY;
      mode = "undecided";
    };
    const onMove = (e: TouchEvent) => {
      if (mode === "scroll") return;
      const y = e.touches[0].clientY;
      if (mode === "undecided") {
        const dy = y - startY;
        if (Math.abs(dy) < 6) return;
        const pullDown = dy > 0 && el.scrollTop <= 0;
        const pushUp = dy < 0 && sheetNow.current !== "full";
        if (!(pullDown || pushUp) || !dragStart(startY, e.timeStamp)) {
          mode = "scroll";
          return;
        }
        mode = "drag";
      }
      e.preventDefault();
      dragMove(y, e.timeStamp);
    };
    const onEnd = (e: TouchEvent) => {
      if (mode === "drag") dragEnd(e.changedTouches[0]?.clientY ?? startY, e.timeStamp);
      mode = "scroll";
    };
    const onCancel = () => {
      if (mode === "drag") dragCancel();
      mode = "scroll";
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onCancel);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onCancel);
    };
    // The helpers only touch refs and state setters, so the first ones stay valid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasProfile]);

  // The map screen is a full-screen app view: a downward swipe that misses the sheet
  // must not trigger the browser's pull-to-refresh.
  useEffect(() => {
    const root = document.documentElement;
    const prev = [root.style.overscrollBehaviorY, document.body.style.overscrollBehaviorY];
    root.style.overscrollBehaviorY = "none";
    document.body.style.overscrollBehaviorY = "none";
    return () => {
      root.style.overscrollBehaviorY = prev[0];
      document.body.style.overscrollBehaviorY = prev[1];
    };
  }, []);

  // ---- map interactions ----
  const selectLot = (lotId: string, fly = false) => {
    setSelection({ kind: "lot", lotId });
    raiseSheet();
    setView("lot");
    setSearchOpen(false);
    const lot = rows.find((r) => r.lot.id === lotId)?.lot;
    if (fly && lot) flyTo({ center: lot.center, zoom: 17 });
  };
  const selectBuilding = (buildingId: string, fly = false) => {
    setSelection({ kind: "building", buildingId });
    raiseSheet();
    setView("place");
    setSearchOpen(false);
    const b = buildings.find((x) => x.id === buildingId);
    if (fly && b) flyTo({ center: b.center, zoom: 18 });
  };
  const selectPoint = (point: LatLng) => {
    setSelection({ kind: "point", point });
    raiseSheet();
    setView("place");
    setSearchOpen(false);
  };
  const backToPlan = () => {
    setView("plan");
    setSelection(null);
  };

  const planTo = (req: Omit<TripRequest, "arriveBy">, arriveBy = placeTime) => {
    setView("plan");
    setSheet("mid");
    void load({ ...req, arriveBy });
  };

  if (!profile) return <p className="pt-10 text-muted">Loading your plan…</p>;
  const hasPermit = !!profile.permitId;

  const plan = rec?.plan;
  const best = plan?.recommended ?? null;
  const showing = chosen ?? best;
  const rowFor = (id: string) => rows.find((r) => r.lot.id === id);
  const estimateFor = (id: string) => rowFor(id)?.estimate;
  const optionFor = (id: string) => (plan ? [plan.recommended, ...plan.alternatives].find((o) => o?.lotId === id) ?? null : null);

  // Classes on the map: resolve each class to a building (older entries may only have a name).
  const myClasses = (profile.classes ?? []).map((c) => (c.buildingId || !buildings.length ? c : resolveClassBuilding(c, buildings)));
  const classMarks: ClassMark[] = (() => {
    if (!showClasses) return [];
    const byBuilding = new Map<string, ClassMark>();
    for (const c of myClasses) {
      const b = c.buildingId ? buildings.find((x) => x.id === c.buildingId) : undefined;
      if (!b) continue;
      const line = `${c.course || classRoom(c) || "Class"} · ${classWhen(c)}`;
      const mark = byBuilding.get(b.id);
      if (mark) mark.detail.push(line);
      else byBuilding.set(b.id, { buildingId: b.id, center: b.center, label: "", detail: [line] });
    }
    for (const m of byBuilding.values()) {
      const first = m.detail[0].split(" · ")[0];
      m.label = m.detail.length > 1 ? `${first} +${m.detail.length - 1}` : first;
    }
    return [...byBuilding.values()];
  })();
  const toggleClasses = () => {
    const next = !showClasses;
    setShowClasses(next);
    try {
      localStorage.setItem("rups.showClasses", next ? "1" : "0");
    } catch {
      /* ignore */
    }
    if (next) {
      const pts = myClasses.map((c) => buildings.find((b) => b.id === c.buildingId)?.center).filter(Boolean) as LatLng[];
      if (pts.length) flyTo(pts.length === 1 ? { center: pts[0], zoom: 17 } : { bounds: pts });
    }
  };
  const classesIn = (buildingId: string) => myClasses.filter((c) => c.buildingId === buildingId);

  const route: MapRoute | null = (() => {
    if (!plan || !showing || view !== "plan") return null;
    const lot = rowFor(showing.lotId)?.lot;
    if (!lot) return null;
    return {
      from: lot.center,
      to: plan.destinationCenter,
      bus: showing.bus ? { from: showing.bus.fromStopCenter, to: showing.bus.toStopCenter } : null,
    };
  })();
  const mapSelection: MapSelection | null = selection ?? (showing && view === "plan" ? { kind: "lot", lotId: showing.lotId } : null);

  const results =
    query.trim().length >= 2
      ? {
          buildings: rankBuildings(buildings, query, 6),
          lots: rankLots(
            rows.map((r) => r.lot),
            query,
            4,
          ),
        }
      : null;

  const selectedBuilding = selection?.kind === "building" ? buildings.find((b) => b.id === selection.buildingId) : null;
  const selectedLotRow = selection?.kind === "lot" ? rowFor(selection.lotId) : null;

  return (
    <div className="fixed inset-x-0 top-0 z-10 bottom-[var(--nav-h)] bg-concrete">
      {/* Map: full screen on phones, right of the panel on wide screens. */}
      <div className="absolute inset-0 md:left-[400px]">
        <MapView
          rows={rows}
          lotShapes={lotShapes}
          buildingShapes={buildingShapes}
          busStops={BUS_STOPS}
          selection={mapSelection}
          route={route}
          focus={focus}
          classMarks={classMarks}
          onSelectLot={(id) => selectLot(id)}
          onSelectBuilding={(id) => selectBuilding(id)}
          onSelectPoint={selectPoint}
        />
      </div>

      {/* Search and campus chips float over the map. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[1000] px-3 pt-[max(12px,env(safe-area-inset-top))] md:left-[400px]">
        <div className="pointer-events-auto relative max-w-md">
          <div className="flex items-center gap-2 rounded-[10px] border-[1.5px] border-line bg-slab pl-2 shadow-md focus-within:border-curb">
            <a href="/" aria-label="RU ParkSmart" className="grid h-8 w-8 flex-none place-items-center rounded-[7px] bg-scarlet p-[2px]">
              <span className="grid h-full w-full place-items-center rounded-[5px] border-[1.5px] border-white text-[15px] font-black text-white">P</span>
            </a>
            <input
              className="min-h-[46px] w-full bg-transparent pr-3 text-[16px] outline-none placeholder:text-muted"
              placeholder="Search buildings, codes or lots"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              aria-label="Search buildings, building codes or lots"
            />
            {query && (
              <button className="grid h-11 w-11 flex-none place-items-center text-muted" aria-label="Clear search" onClick={() => setQuery("")}>
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            )}
          </div>
          {searchOpen && results && (
            <div className="panel mt-1.5 max-h-[50dvh] overflow-y-auto shadow-lg">
              {results.buildings.length > 0 && (
                <section aria-label="Buildings">
                  <h2 className="plan-group-label px-4 pt-2.5 pb-1" aria-hidden>Buildings</h2>
                  <ul>
                    {results.buildings.map((b) => (
                      <li key={b.id}>
                        <button className="plan-row !min-h-[52px] !py-2" onClick={() => { selectBuilding(b.id, true); setQuery(b.name); }}>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-2">
                              <span className="font-semibold">{b.name}</span>
                              {b.code && <span className="src-chip !cursor-auto">{b.code}</span>}
                            </span>
                            <span className="block text-[13px] text-muted">{[CAMPUS_LABEL[b.campus], b.address].filter(Boolean).join(", ")}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {results.lots.length > 0 && (
                <section aria-label="Parking lots" className={results.buildings.length ? "border-t border-line" : ""}>
                  <h2 className="plan-group-label px-4 pt-2.5 pb-1" aria-hidden>Parking lots</h2>
                  <ul>
                    {results.lots.map((l) => (
                      <li key={l.id}>
                        <button className="plan-row !min-h-[52px] !py-2" onClick={() => { selectLot(l.id, true); setQuery(l.name); }}>
                          <LotStall name={l.name} />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold">{l.name}</span>
                            <span className="block text-[13px] text-muted">{CAMPUS_LABEL[l.campus]}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {!results.buildings.length && !results.lots.length && (
                <p className="px-4 py-3 text-[15px] text-muted">No matches. Try the code from your schedule, like TIL or ARC.</p>
              )}
            </div>
          )}
          {!(searchOpen && results) && (
            <div className="plan-chip-row mt-2 flex gap-1.5 overflow-x-auto pb-1">
              {myClasses.length > 0 && (
                <button className="plan-chip plan-chip-class" aria-pressed={showClasses} onClick={toggleClasses}>
                  {showClasses && (
                    <svg viewBox="0 0 16 16" className="-ml-1 h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="M3 8.5l3 3 7-7" />
                    </svg>
                  )}
                  My classes
                </button>
              )}
              {CAMPUS_ORDER.map((c) => (
                <button key={c} className="plan-chip" onClick={() => flyTo({ bounds: CAMPUS_BOUNDS[c] })}>
                  {CAMPUS_LABEL[c]}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom sheet on phones (drag the handle between map, middle and full), side panel on wide screens. */}
      <section
        ref={sheetRef}
        className={`absolute inset-x-0 bottom-0 z-[1001] flex flex-col overflow-hidden rounded-t-[16px] border-t border-line bg-concrete shadow-[0_-4px_16px_rgb(0_0_0/0.15)] md:inset-y-0 md:left-0 md:right-auto md:h-auto! md:w-[400px] md:rounded-none md:border-t-0 md:border-r md:shadow-none ${
          dragH === null ? "transition-[height] duration-200 motion-reduce:transition-none" : ""
        } ${sheet === "full" ? "h-full" : sheet === "mid" ? "h-[38%]" : "h-11"}`}
        style={dragH === null ? undefined : { height: dragH }}
        aria-label="Trip plan"
      >
        <button
          className="-mb-2 flex h-11 flex-none cursor-grab touch-none items-center md:hidden"
          onPointerDown={onSheetPointerDown}
          onPointerMove={onSheetPointerMove}
          onPointerUp={onSheetPointerUp}
          onPointerCancel={dragCancel}
          onClick={(e) => {
            // Keyboard activation only (detail 0); pointer taps are handled on pointerup.
            if (e.detail === 0) stepSheet();
          }}
          aria-label={sheet === "map" ? "Show trip plan" : sheet === "mid" ? "Expand trip plan" : "Hide trip plan, show the map"}
        >
          <span className="mx-auto block h-1.5 w-10 rounded-full bg-line" />
        </button>
        <div
          ref={sheetContentRef}
          className={`min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-y-contain px-4 pb-6 md:visible md:pt-[max(16px,env(safe-area-inset-top))] ${
            sheet === "map" && dragH === null ? "invisible" : ""
          }`}
        >
          {checkin && <CheckinCard trip={checkin} onDone={() => setCheckin(null)} />}
          {askOptIn && <CheckinOptIn onChoose={answerOptIn} />}
          {chosen && profile.decisions >= 3 && !profile.ratedSatisfaction && (
            <SatisfactionPrompt onDone={() => updateProfile({ ratedSatisfaction: true })} />
          )}
          {error && (
            <div className="panel panel-pad flex flex-wrap items-center justify-between gap-3 border-scarlet/40" role="alert">
              <p className="text-[15px]">
                <span className="font-bold">Your plan didn&apos;t load.</span> <span className="text-muted">{error}</span>
              </p>
              <button type="button" className="btn btn-quiet !min-h-11 !px-3 !py-2 text-[15px]" onClick={() => load()} disabled={loading}>
                {loading ? "Trying…" : "Try again"}
              </button>
            </div>
          )}

          {view === "lot" && selectedLotRow && (
            <LotDetail
              row={selectedLotRow}
              option={optionFor(selectedLotRow.lot.id)}
              onBack={backToPlan}
              onChoose={choose}
            />
          )}

          {view === "place" && (selectedBuilding || selection?.kind === "point") && (
            <PlaceDetail
              title={selectedBuilding?.name ?? "Dropped pin"}
              code={selectedBuilding?.code}
              subtitle={
                selectedBuilding
                  ? [CAMPUS_LABEL[selectedBuilding.campus], selectedBuilding.address].filter(Boolean).join(", ")
                  : "Plan a trip to this spot"
              }
              time={placeTime}
              onTime={setPlaceTime}
              classes={selectedBuilding ? classesIn(selectedBuilding.id) : []}
              onPlanClass={(c) => {
                if (!selectedBuilding) return;
                // Be at the building 2 minutes before class, like the next-class plan.
                const [h, m] = c.start.split(":").map(Number);
                const t = h * 60 + m - 2;
                const at = `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
                setPlaceTime(at);
                planTo({ destinationPoint: { ...selectedBuilding.center, label: selectedBuilding.name } }, at);
              }}
              loading={loading}
              onBack={backToPlan}
              onPlan={() =>
                selectedBuilding
                  ? planTo({ destinationPoint: { ...selectedBuilding.center, label: selectedBuilding.name } })
                  : selection?.kind === "point" && planTo({ destinationPoint: selection.point })
              }
            />
          )}

          {view === "plan" && (
            <>
              {!hasPermit && <PermitPrompt />}
              {hasPermit && !rec && !error && <SignSkeleton />}

              {rec && !plan && (
                <section className="sign">
                  <div className="sign-face space-y-2">
                    <h1 className="text-[24px] font-extrabold leading-tight">No more classes today</h1>
                    <p className="text-on-sign-muted">Heading to campus anyway? Search for a building, or tap it on the map.</p>
                  </div>
                </section>
              )}

              {plan && (
                <section className="sign" aria-live="polite">
                  <div className="sign-face">
                    <p className="text-[15px] font-semibold text-on-sign-muted">
                      {rec?.nextClass
                        ? `${rec.nextClass.course ? `${rec.nextClass.course} in ` : ""}${rec.nextClass.building}${classRoom(rec.nextClass) ? ` (${classRoom(rec.nextClass)})` : ""} at ${clock(rec.nextClass.startsAt)}`
                        : `${plan.destination} by ${clock(plan.arriveBy)}`}
                    </p>

                    {showing && (
                      <div className="mt-1.5">
                        <p className="text-[15px] font-semibold">{rec?.leaveBy && !chosen ? "Leave by" : "Park by"}</p>
                        <p className="text-[44px] font-black leading-[0.95] tracking-tight tabular-nums">
                          {clock(rec?.leaveBy && !chosen ? rec.leaveBy : showing.parkBy)}
                        </p>
                        {showing.drive && !chosen && (
                          <p className="mt-1.5 text-[15px] text-on-sign-muted">
                            {showing.drive.min} min drive {showing.drive.live ? "in current traffic" : "in the traffic expected then"}
                            {showing.drive.trafficMin > 0 ? `, ${showing.drive.trafficMin} min more than on clear roads` : ""}.{" "}
                            <span className="whitespace-nowrap">Traffic by TomTom.</span>
                          </p>
                        )}
                      </div>
                    )}

                    <div className="stall-line my-4" aria-hidden />

                    {plan.parkAndRide && plan.usual && !chosen && (
                      <p className="curb-note mb-3 text-[15px]">
                        {plan.usual.lotName} is {plan.usual.status === "red" ? "likely full" : "filling up"}. Parking here and taking the bus is faster today.
                      </p>
                    )}

                    {showing ? (
                      <>
                        <h1 className="text-[24px] font-extrabold leading-tight">{showing.lotName}</h1>
                        <p className="mt-1.5 flex items-center gap-2">
                          <StatusBadge status={showing.status} />
                          <span className="text-[15px] text-on-sign-muted">when you arrive</span>
                        </p>
                        <p className="mt-3 text-[16px] leading-snug">{routeSentence(showing)}</p>
                        {showing.mode === "bus" && (
                          <p className="mt-1 text-[13px] text-on-sign-muted">Bus time comes from the published schedule, not live tracking.</p>
                        )}
                        <div className="mt-3 space-y-1">
                          {estimateFor(showing.lotId) && <Evidence estimate={estimateFor(showing.lotId)!} onSign />}
                          {!showing.permitVerified && (
                            <p className="text-[13px] text-curb">Permit rules are a pilot draft. Confirm on rudots.rutgers.edu.</p>
                          )}
                        </div>

                        {chosen ? (
                          <div key={chosen.lotId} className="settle mt-4 space-y-3">
                            <p className="text-[17px] font-bold">You&apos;re parking at {chosen.lotName}.</p>
                            <a href={`/report?lot=${chosen.lotId}`} className="btn btn-on-sign w-full">
                              Report how full it is
                            </a>
                          </div>
                        ) : (
                          <button className="btn btn-on-sign mt-4 w-full" onClick={() => choose(showing)}>
                            I&apos;m parking at {showing.lotName}
                          </button>
                        )}
                      </>
                    ) : (
                      <p className="text-[17px]">None of the lots your permit allows gets you there on time.</p>
                    )}
                    {plan.notes.map((n) => (
                      <p key={n} className="mt-3 text-[13px] text-on-sign-muted">{n}</p>
                    ))}
                  </div>
                </section>
              )}

              {plan && plan.alternatives.length > 0 && !chosen && (
                <section className="space-y-2">
                  <div>
                    <h2 className="text-[17px] font-bold">Other lots your permit allows</h2>
                    <p className="text-[14px] text-muted">How full each lot is likely to be when you&apos;d arrive.</p>
                  </div>
                  {groupByCampus(
                    plan.alternatives.map((o) => ({ ...o, campus: rowFor(o.lotId)?.lot.campus ?? "college_ave" })),
                  ).map((g) => (
                    <div key={g.campus} className="space-y-1.5">
                      <h3 className="plan-group-label">{g.label}</h3>
                      <ul className="panel overflow-hidden">
                        {g.items.map((o) => (
                          <li key={o.lotId} className="border-t border-line first:border-t-0">
                            <button className="plan-row items-start pb-1.5" onClick={() => selectLot(o.lotId, true)}>
                              <LotStall name={o.lotName} />
                              <span className="min-w-0 flex-1 space-y-1">
                                <span className="block font-bold leading-snug">{o.lotName}</span>
                                <StatusBadge status={o.status} />
                                <span className="block text-[14px] leading-snug text-muted">
                                  {o.drive ? `${o.drive.min} min drive. ` : ""}
                                  {routeSentence(o)}
                                </span>
                              </span>
                              <ChevronRight className="plan-chevron mt-0.5" />
                            </button>
                            <div className="pb-3 pl-[4.6rem] pr-4">
                              <button className="btn btn-quiet !min-h-11 !px-3 !py-2 text-[15px]" onClick={() => choose(o)}>
                                Park here instead
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </section>
              )}

              <AllLots rows={rows} onSelect={(id) => selectLot(id, true)} loading={loading} onRefresh={() => load()} />
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function LotDetail({
  row,
  option,
  onBack,
  onChoose,
}: {
  row: MapLotRow;
  option: TripOption | null;
  onBack: () => void;
  onChoose: (o: TripOption) => void;
}) {
  const status = row.estimate?.status ?? "gray";
  return (
    <section className="space-y-3">
      <BackButton onClick={onBack} />
      <div className="flex items-center gap-3.5">
        <LotStall name={row.lot.name} lg off={row.allowed === false} />
        <div className="min-w-0">
          <h1 className="text-[24px] font-extrabold leading-tight">{row.lot.name}</h1>
          <p className="text-[14px] text-muted">Parking on {CAMPUS_LABEL[row.lot.campus]}</p>
        </div>
      </div>
      <div className="space-y-1">
        <StatusBadge status={status} size="lg" />
        {row.estimate && <Evidence estimate={row.estimate} />}
      </div>
      {row.allowed === true && <p className="text-[15px]">Your permit allows this lot right now.</p>}
      {row.allowed === false && (
        <p className="curb-note text-[15px]">Your permit doesn&apos;t allow this lot right now. Many student lots open to every permit after 5 PM on weekdays and all weekend.</p>
      )}
      {option ? (
        <div className="panel panel-pad space-y-3">
          <p className="text-[15px]">{routeSentence(option)}</p>
          <button className="btn btn-primary w-full" onClick={() => onChoose(option)}>
            I&apos;m parking here
          </button>
        </div>
      ) : (
        row.allowed !== false && <p className="text-[14px] text-muted">Not part of your current trip plan. Tap a building to plan a trip.</p>
      )}
      <a href={`/report?lot=${row.lot.id}`} className="btn btn-quiet w-full">
        Report how full it is
      </a>
    </section>
  );
}

function PlaceDetail({
  title,
  code,
  subtitle,
  time,
  onTime,
  loading,
  onBack,
  onPlan,
  classes,
  onPlanClass,
}: {
  title: string;
  code?: string | null;
  subtitle: string;
  time: string;
  onTime: (t: string) => void;
  loading: boolean;
  onBack: () => void;
  onPlan: () => void;
  classes: ClassEntry[];
  onPlanClass: (c: ClassEntry) => void;
}) {
  return (
    <section className="space-y-4">
      <BackButton onClick={onBack} />
      <div>
        <h1 className="text-[24px] font-extrabold leading-tight">
          {title}
          {code && <span className="src-chip ml-2 !cursor-auto align-[0.3em]">{code}</span>}
        </h1>
        <p className="text-[14px] text-muted">{subtitle}</p>
      </div>
      {classes.length > 0 && (
        <section className="space-y-1.5" aria-labelledby="classes-here">
          <h2 id="classes-here" className="text-[17px] font-bold">
            {classes.length === 1 ? "Your class here" : "Your classes here"}
          </h2>
          <ul className="panel overflow-hidden">
            {classes.map((c, i) => (
              <li key={i} className="plan-class flex items-center justify-between gap-3 border-t border-line py-2.5 pr-3 first:border-t-0">
                <span className="min-w-0">
                  <span className="block font-bold">{c.course || "Class"}</span>
                  <span className="block text-[14px] text-muted">{classWhen(c)}</span>
                  {classRoom(c) && <span className="block text-[14px] text-muted">Room {classRoom(c)}</span>}
                </span>
                <button
                  type="button"
                  className="btn btn-quiet !min-h-11 flex-none !px-3 !py-2 text-[15px]"
                  disabled={loading}
                  onClick={() => onPlanClass(c)}
                  aria-label={`Plan a trip to ${c.course || "this class"}`}
                >
                  Plan
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (time) onPlan();
        }}
      >
        <label htmlFor="place-time" className="block text-[15px] font-bold">
          Be there by
        </label>
        <div className="composer items-center">
          <input
            id="place-time"
            type="time"
            className="composer-input min-h-11 min-w-0 text-[17px] font-semibold tabular-nums"
            required
            value={time}
            onChange={(e) => onTime(e.target.value)}
          />
          <button className="btn btn-primary !min-h-11 flex-none !px-4 !py-2 text-[16px]" disabled={loading}>
            {loading ? "Planning…" : "Plan trip"}
          </button>
        </div>
        <p className="pt-1 text-[13px] text-muted">We check every lot your permit allows, how full each is likely to be, the walk, and the campus buses.</p>
      </form>
    </section>
  );
}

/** Every lot, grouped by campus; tapping one shows it on the map. */
function AllLots({ rows, onSelect, loading, onRefresh }: { rows: MapLotRow[]; onSelect: (id: string) => void; loading: boolean; onRefresh: () => void }) {
  const groups = groupByCampus(
    rows.map((r) => ({ ...r, campus: r.lot.campus, name: r.lot.name })),
    byLotName,
  );
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-bold">Lots by campus</h2>
        <button type="button" className="btn btn-quiet !min-h-11 !px-3 !py-2 text-[15px]" onClick={onRefresh} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {!rows.length && <p className="text-[15px] text-muted">Loading lots…</p>}
      {groups.map((g) => {
        const allowed = g.items.filter((r) => r.allowed);
        return (
          <details key={g.campus} className="panel plan-details overflow-hidden" open={allowed.length > 0 && allowed.length <= 6}>
            <summary className="flex min-h-[52px] cursor-pointer items-center gap-2 px-4 py-2 font-bold">
              <ChevronRight className="plan-chevron plan-disclose -ml-1" />
              <span className="flex-1">{g.label}</span>
              <span className="text-[14px] font-semibold text-muted">
                {allowed.length ? `${allowed.length} allowed now` : `${g.items.length} lots`}
              </span>
            </summary>
            <ul>
              {g.items.map((r) => (
                <li key={r.lot.id} className="border-t border-line">
                  <button className="plan-row !min-h-[52px] !py-2" onClick={() => onSelect(r.lot.id)}>
                    <LotStall name={r.lot.name} off={r.allowed === false} />
                    <span className="min-w-0 flex-1">
                      <span className={`block leading-snug ${r.allowed === false ? "text-muted" : "font-semibold"}`}>{r.lot.name}</span>
                      {r.allowed === false && <span className="block text-[13px] text-muted">Not allowed with your permit now</span>}
                    </span>
                    <StatusBadge status={r.estimate?.status ?? "gray"} />
                  </button>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </section>
  );
}

/** No permit yet: everything on the map works, and this explains how to get a plan. */
function PermitPrompt() {
  return (
    <section className="sign">
      <div className="sign-face space-y-3">
        <h1 className="text-[24px] font-extrabold leading-tight">Get a parking plan</h1>
        <p className="text-on-sign-muted">
          Add your permit and classes, and ParkSmart picks the lot for your next class. No sign-in needed: without one,
          they&apos;re kept until you close ParkSmart.
        </p>
        <a href="/onboarding" className="btn btn-on-sign w-full">
          Add my permit and classes
        </a>
        <p className="text-[13px] text-on-sign-muted">Meanwhile, the map shows how full every lot is likely to be.</p>
      </div>
    </section>
  );
}

function SignSkeleton() {
  return (
    <section className="sign" aria-busy="true">
      <div className="sign-face space-y-4" role="status">
        <p className="text-[24px] font-extrabold leading-tight">Planning your trip</p>
        <div className="stall-line-marching" aria-hidden />
        <p className="text-[15px] text-on-sign-muted">Checking your permit, how full each lot is likely to be and the campus buses.</p>
      </div>
    </section>
  );
}

/** A lot's number painted in a stall, e.g. "915" or "98A". Decorative: the name is always written next to it. */
function LotStall({ name, lg = false, off = false }: { name: string; lg?: boolean; off?: boolean }) {
  const { number } = lotParts(name);
  const size = lg ? "plan-stall-lg" : number.length > 4 ? "plan-stall-wide" : "";
  return (
    <span className={`plan-stall ${size} ${off ? "plan-stall-off" : ""}`} aria-hidden>
      {number}
    </span>
  );
}

function ChevronRight({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7.5 4.5L13 10l-5.5 5.5" />
    </svg>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="plan-back" onClick={onClick}>
      <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12.5 4.5L7 10l5.5 5.5" />
      </svg>
      Your plan
    </button>
  );
}
