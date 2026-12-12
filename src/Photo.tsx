import type { Look } from "./model";

export function Photo({ image, look }: { image: number; look?: Look }) {
  const amount = look?.warmth ?? 0;
  const tint = `rgb(${amount > 0 ? "255 154 51" : "64 141 255"} / ${Math.abs(amount)}%)`;
  return (
    <span
      className="photo"
      style={{
        backgroundPosition:
          (image % 2 ? "100%" : "0") + " " + (image > 1 ? "100%" : "0"),
        filter: look
          ? `brightness(${100 + look.brightness}%) contrast(${100 + look.contrast}%) saturate(${100 + look.saturation}%)`
          : undefined,
        backgroundImage: amount
          ? `linear-gradient(${tint},${tint}), url(/sola.png)`
          : undefined,
        backgroundBlendMode: amount ? "soft-light" : undefined,
      }}
    />
  );
}
