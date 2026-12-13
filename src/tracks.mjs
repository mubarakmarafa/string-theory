// The index is stored on music cards and selects the matching audio file.
const tracks = [
  { name: "Orange blossom", seconds: 30 },
  { name: "Evening light", seconds: 30 },
  { name: "A Little to the Left", seconds: 30 },
  { name: "Two Flights Up", seconds: 28 },
  { name: "Chair on oak", seconds: 1.36, effect: true, archived: true },
  { name: "Felt tick", seconds: 0.33, effect: true },
  { name: "Plates after dark", seconds: 4.8, effect: true },
  { name: "Daisy Bell", seconds: 30 },
  { name: "Jo’s laugh", seconds: 3.495, effect: true },
  { name: "The replay", seconds: 3.68, effect: true },
  { name: "Daisy Bell · 15s", seconds: 15 },
];

export const trackNames = tracks.map((t) => t.name);
export const archivedTrack = (index) => !!tracks[index]?.archived;
export const trackLength = (index) => tracks[index]?.seconds ?? 0;
export const isEffect = (index) => !!tracks[index]?.effect;

export const maxCueStart = 600;
export const cueStart = (at = 0) =>
  Number.isFinite(at) ? Math.min(maxCueStart, Math.max(0, at)) : 0;
