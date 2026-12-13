export function track(value: number, min: number, max: number) {
  const at = (n: number) => (100 * (n - min)) / (max - min || 1);
  const zero = Math.max(min, Math.min(max, 0));
  return {
    backgroundImage: `linear-gradient(to right,#e7e7e8 ${at(Math.min(zero, value))}%,#323232 0,#323232 ${at(Math.max(zero, value))}%,#e7e7e8 0)`,
  };
}
export function Dial({
  label,
  value,
  change,
  min = -100,
  max = 100,
  step = 1,
  display,
  reset,
}: {
  label: string;
  value: number;
  change: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  display?: string;
  reset?: number;
}) {
  const zero = Math.max(min, Math.min(max, 0));
  return (
    <label className={display ? "adjust measured" : "adjust"}>
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        disabled={min === max}
        value={value}
        aria-label={label}
        aria-valuetext={display}
        style={track(value, min, max)}
        onDoubleClick={() => change(reset ?? zero)}
        onChange={(e) => change(+e.target.value)}
      />
      <output>{display ?? (value > 0 && min < 0 ? "+" : "") + value}</output>
    </label>
  );
}
