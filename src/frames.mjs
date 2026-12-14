/** @type {import("./model").Format[]} */
export const formats = ["9:16", "1:1", "4:5", "16:9"];
export const formatSizes = {
  "9:16": { width: 216, height: 384 },
  "1:1": { width: 310, height: 310 },
  "4:5": { width: 272, height: 340 },
  "16:9": { width: 416, height: 234 },
};
export const centre = { x: 50, y: 50, zoom: 100 };

export function formatName(title = "Untitled composition", format) {
  const suffix = formats.find((ratio) => title.endsWith(" · " + ratio));
  const base = suffix ? title.slice(0, -(suffix.length + 3)) : title;
  if (base.match(/\b\d+:\d+\b/g)?.includes(format)) return base;
  return base + " · " + format;
}
const inRange = (n, min = 0, max = 100) =>
  Number.isFinite(n) && n >= min && n <= max;
export function validFrame(frame) {
  const mapValid = (map, pattern, fields, test) =>
    map &&
    typeof map === "object" &&
    !Array.isArray(map) &&
    Object.keys(map).length <= 128 &&
    Object.entries(map).every(
      ([key, item]) =>
        key.length <= 180 &&
        pattern.test(key) &&
        item &&
        typeof item === "object" &&
        !Array.isArray(item) &&
        Object.keys(item).every((k) => fields.includes(k)) &&
        test(item),
    );
  return (
    frame &&
    formats.includes(frame.format) &&
    mapValid(
      frame.crops,
      /^(asset[1-9]\d*\.)*(shot[1-9]\d*|cut[1-9]\d*\.[ab])$/,
      ["x", "y", "zoom"],
      (p) => inRange(p.x) && inRange(p.y) && inRange(p.zoom, 100, 250),
    ) &&
    mapValid(
      frame.placements,
      /^(asset[1-9]\d*\.)*graphic[1-9]\d*$/,
      ["x", "y", "size"],
      (p) =>
        (p.x === undefined || inRange(p.x)) &&
        (p.y === undefined || inRange(p.y)) &&
        (p.size === undefined || inRange(p.size, 40, 200)),
    )
  );
}

// Image position and the zoom origin share a percentage. Even at a corner
// this never exposes empty pixels beyond the source frame.
export function cropStyle(crop = centre) {
  const position = crop.x + "% " + crop.y + "%";
  return {
    objectPosition: position,
    transformOrigin: position,
    transform: "scale(" + crop.zoom / 100 + ")",
  };
}

export function moveCrop(start, delta, box, ratio) {
  const w = Math.max(box.width, box.height * ratio),
    h = w / ratio;
  const move = (value, d, travel) =>
    travel < 1
      ? value
      : Math.max(0, Math.min(100, Math.round(value - (100 * d) / travel)));
  return {
    x: move(start.x, delta.x, (w * start.zoom) / 100 - box.width),
    y: move(start.y, delta.y, (h * start.zoom) / 100 - box.height),
    zoom: start.zoom,
  };
}
