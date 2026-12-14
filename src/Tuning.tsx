import { DialRoot, DialStore, useDialKit, type DialConfig } from "dialkit";
import { useEffect, type CSSProperties } from "react";
import controls from "dialkit/styles.css?raw";
import { followDefaults } from "./looseStrand";
import { defaultOrbitRadius } from "./thread";
import "./tuning.css";

// Reuse the board's local type. The upstream stylesheet imports a web font.
const panelCSS = controls.replace(/^@import url\(.*?\);/m, "");
const panelId = "string-theory";
const settings = {
  stringDemo: false,
  orb: {
    _collapsed: true,
    shape: {
      type: "select",
      options: [
        { value: "mic", label: "Microphone" },
        { value: "coil", label: "Coil" },
        { value: "loop", label: "Loop" },
        { value: "orbit", label: "Orbit" },
      ],
      default: "mic",
    },
    diameter: [45, 40, 64, 1],
    speed: [1, 0, 3, 0.05],
  },
  string: {
    _collapsed: true,
    ink: {
      type: "select",
      options: [
        { value: "difference", label: "Difference" },
        { value: "value", label: "Black & white" },
      ],
      default: "difference",
    },
    stroke: [1.25, 0.5, 3, 0.05],
    sampleSize: [18, 0, 40, 1],
    threshold: [46, 20, 80, 1],
    softness: [7, 0, 40, 1],
    pace: [1, 0.2, 2.5, 0.05],
    gap: [5, 0, 32, 0.5],
    rounding: [19, 1, 80, 1],
    tautness: [0.92, 0, 1, 0.01],
    opening: [36, 0, 120, 1],
    wave: [1, 0, 2, 0.05],
    light: [1, 0, 2, 0.05],
  },
  follow: {
    _collapsed: true,
    "distance (px)": [followDefaults.distance, 0, 84, 1],
    "lag (ms)": [followDefaults.lag, 24, 180, 2],
    damping: [followDefaults.damping, 0.45, 1.5, 0.01],
    "length (px)": [followDefaults.length, 26, 160, 1],
    "stretch (px)": [followDefaults.stretch, 0, 120, 1],
    "thinning (%)": [followDefaults.thinning, 0, 75, 1],
    "fullSpeed (px/s)": [followDefaults.fullSpeed, 200, 3200, 50],
    "orbitDelay (ms)": [followDefaults.orbitDelay, 40, 1500, 10],
    "orbitRadius (px)": [defaultOrbitRadius, 12, 36, 0.5],
    orbitSpeed: [followDefaults.orbitSpeed, 0, 3, 0.05],
    "swirlSize (px)": [followDefaults.swirlSize, 8, 32, 1],
    swirlSpeed: [followDefaults.swirlSpeed, 0, 3, 0.05],
    reset: { type: "action", label: "Reset Follow" },
  },
  magnet: {
    _collapsed: true,
    strength: [1, 0, 3, 0.05],
    radius: [320, 20, 1000, 5],
    displacement: [6, 0, 30, 0.5],
    elasticity: [190, 30, 600, 5],
    damping: [23, 3, 60, 1],
    stretch: [54, 0, 160, 1],
    thinning: [0.56, 0, 0.8, 0.01],
  },
  wrapping: {
    _collapsed: true,
    draw: [185, 50, 600, 5],
    retract: [100, 30, 400, 5],
    ease: [2.2, 1, 5, 0.1],
  },
  hover: {
    _collapsed: true,
    delay: [100, 0, 500, 10],
    coverage: [0.64, 0.2, 0.9, 0.01],
    release: [70, 0, 300, 10],
  },
  surface: {
    _collapsed: true,
    timeline: false,
    levelOfDetail: true,
    "fadeBelow (%)": [50, 35, 100, 1],
    "fadeRange (%)": [12, 2, 20, 1],
    systemCursor: false,
    radius: [15, 0, 36, 1],
    paper: "#fbfbfb",
    dots: [0.6, 0, 1, 0.05],
    dotLinks: false,
    links: [1, 0, 1.6, 0.05],
  },
  workspace: {
    _collapsed: true,
    blank: { type: "action", label: "Reset to blank" },
    example: { type: "action", label: "Restore Alder" },
    resume: { type: "action", label: "Resume last edit" },
    citrus: { type: "action", label: "Open Sola" },
  },
  reset: { type: "action", label: "Reset tuning" },
} satisfies DialConfig;

// Keep a tuned strand and any saved variations when moving these sliders
// out of String. The old Tail was the upper limit on a moving strand.
function migrateFollow() {
  try {
    const key = "dialkit:" + panelId;
    const state = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      state?.version !== 1 ||
      state.values?.["string.followLag"] === undefined
    )
      return;
    for (const saved of [
      state.values,
      state.defaults,
      state.baseValues,
      ...(state.presets?.map((p: { values: unknown }) => p.values) ?? []),
    ]) {
      if (!saved) continue;
      for (const [old, field] of Object.entries({
        followLag: "lag (ms)",
        followDamping: "damping",
        orbitRadius: "orbitRadius (px)",
        tail: "length (px)",
      })) {
        const value = saved["string." + old];
        if (Number.isFinite(value))
          saved["follow." + field] ??=
            old === "tail"
              ? Math.round((value * followDefaults.length) / 92)
              : value;
        delete saved["string." + old];
      }
    }
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Private windows can disable storage. Live controls still work.
  }
}
migrateFollow();

export type WorkspaceAction = "blank" | "example" | "resume" | "citrus";

export function endStringDemo() {
  if (DialStore.getValue(panelId, "stringDemo"))
    DialStore.updateValue(panelId, "stringDemo", false);
}

export function useTuning(switchWorkspace: (action: WorkspaceAction) => void) {
  const { stringDemo, orb, string, follow, magnet, wrapping, hover, surface } =
    useDialKit("Tune", settings, {
      id: panelId,
      persist: true,
      defaultCollapsed: true,
      onAction: (name) => {
        if (name === "reset") DialStore.resetValues(panelId);
        else if (name === "follow.reset") {
          DialStore.updateValues(
            panelId,
            Object.fromEntries(
              Object.entries(settings.follow).flatMap(([key, value]) =>
                Array.isArray(value) ? [["follow." + key, value[0]]] : [],
              ),
            ),
          );
        } else if (name.startsWith("workspace.")) {
          DialStore.setPanelOpen(panelId, false);
          switchWorkspace(name.slice("workspace.".length) as WorkspaceAction);
        }
      },
    });
  // Keep the dial values between visits, but always open the board at rest.
  useEffect(endStringDemo, []);
  return {
    stringDemo,
    orb: { ...orb, shape: orb.shape as "mic" | "coil" | "loop" | "orbit" },
    string: {
      ...string,
      orbitRadius: follow["orbitRadius (px)"],
      tail: Math.round((follow["length (px)"] * 92) / followDefaults.length),
      follow: {
        distance: follow["distance (px)"],
        lag: follow["lag (ms)"],
        damping: follow.damping,
        length: follow["length (px)"],
        stretch: follow["stretch (px)"],
        thinning: follow["thinning (%)"],
        fullSpeed: follow["fullSpeed (px/s)"],
        orbitDelay: follow["orbitDelay (ms)"],
        orbitSpeed: follow.orbitSpeed,
        swirlSize: follow["swirlSize (px)"],
        swirlSpeed: follow.swirlSpeed,
      },
    },
    magnet,
    wrapping,
    hover,
    surface,
    // One value for the entire board. Keep the fade in zoom space so the
    // same pinch in either direction always passes through the same details.
    compositionDetail(zoom: number) {
      if (!surface.levelOfDetail) return 1;
      const below = surface["fadeBelow (%)"] - zoom * 100;
      return Math.max(0, Math.min(1, 1 - below / surface["fadeRange (%)"]));
    },
  };
}
export type Tuning = ReturnType<typeof useTuning>;

export function tuningStyle({ orb, string, surface }: Tuning) {
  // The field composites dots and links together. Keep that single opacity
  // pass at the defaults and attenuate a layer only when it needs to differ.
  const links = surface.dotLinks ? 0.6 * surface.links : 0;
  const alpha = Math.max(surface.dots, links, 0.001);
  // For background brightness b, burn gives (b - low) / (1 - low).
  // Dodge stretches that into a 0–1 ramp centred on the threshold.
  const range = Math.max(0.008, string.softness / 100);
  const burn = 1 - string.threshold / 100 + range / 2;
  return {
    "--ink-burn": burn,
    "--ink-dodge": 1 - range / burn,
    "--orb-diameter": orb.diameter + "px",
    "--card-radius": surface.radius + "px",
    "--paper": surface.paper,
    "--field-opacity": alpha,
    "--dot-filter":
      surface.dots < alpha ? "opacity(" + surface.dots / alpha + ")" : "none",
    "--link-opacity": links / alpha,
    "--light-opacity": Math.min(1, string.light),
    "--light-filter":
      string.light > 1
        ? "drop-shadow(0 0 2px rgb(255 255 255 / " + (string.light - 1) + "))"
        : "none",
  } as CSSProperties;
}

export function TuningRoot() {
  // React propagates events through the portal. Keep Enter and Space in
  // the editor while someone adjusts a control with the keyboard.
  return (
    <div
      onKeyDown={(event) => {
        const { key, target } = event;
        const editing = (target as Element).closest(
          "input, textarea, [contenteditable]",
        );
        if (key === "Escape" && !editing && !event.defaultPrevented)
          endStringDemo();
        if (editing || ["Enter", " ", "Escape"].includes(key))
          event.stopPropagation();
      }}
    >
      <style>{panelCSS}</style>
      <DialRoot
        position="bottom-right"
        theme="light"
        defaultOpen={false}
        onOpenChange={(open) => {
          const el = document.activeElement;
          if (!open && el instanceof HTMLElement && el.closest(".dialkit-root"))
            el.blur();
        }}
        productionEnabled
      />
    </div>
  );
}
