import { poster } from "./photos";
import type { Look } from "./model";

export function lookStyle(look?: Look) {
  return {
    filter: look
      ? `brightness(${100 + look.brightness}%) contrast(${100 + look.contrast}%) saturate(${100 + look.saturation}%)`
      : undefined,
  };
}
export function Photo({ image, look }: { image: number; look?: Look }) {
  const amount = look?.warmth ?? 0;
  const url = poster(image);
  const tint = `rgb(${amount > 0 ? "255 154 51" : "64 141 255"} / ${Math.abs(amount)}%)`;
  return (
    <span
      className="photo"
      data-image={image}
      data-source={image >= 4 ? "single" : undefined}
      style={{
        backgroundPosition:
          image >= 4
            ? "center"
            : (image % 2 ? "100%" : "0") + " " + (image > 1 ? "100%" : "0"),
        ...lookStyle(look),
        backgroundImage:
          image >= 4
            ? url
              ? (amount ? `linear-gradient(${tint},${tint}), ` : "") +
                `url("${url}")`
              : "none"
            : amount
              ? `linear-gradient(${tint},${tint}), url(/sola.png)`
              : undefined,
        backgroundBlendMode: amount ? "soft-light" : undefined,
      }}
    />
  );
}

export function Motion({ image, look }: { image: number; look?: Look }) {
  const amount = look?.warmth ?? 0;
  return (
    <span className="shot-video" style={lookStyle(look)}>
      <video
        src={"/clip-" + image + ".webm#t=1.5"}
        autoPlay
        playsInline
        muted
      />
      {amount !== 0 && (
        <span
          style={{
            background: `rgb(${amount > 0 ? "255 154 51" : "64 141 255"} / ${Math.abs(amount)}%)`,
          }}
        />
      )}
    </span>
  );
}
