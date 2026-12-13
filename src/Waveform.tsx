// A quiet thumbnail of the recording. Very short sounds may have fewer
// samples than columns, so carry a sample across an otherwise empty bin.
export function Waveform({
  samples,
  music = false,
  bars = 40,
}: {
  samples: number[];
  music?: boolean;
  bars?: number;
}) {
  const path = Array.from({ length: bars }, (_, i) => {
    const start = Math.floor((i * samples.length) / bars);
    const to = Math.max(
      start + 1,
      Math.floor(((i + 1) * samples.length) / bars),
    );
    const height = Math.max(
      1,
      Math.max(...samples.slice(start, to)) / (music ? 5 : 1),
    );
    return `M${i * 3 + 1.5} ${12 - height / 2}v${height}`;
  }).join("");
  return (
    <svg
      className="library-wave"
      aria-hidden="true"
      viewBox={`0 0 ${bars * 3} 24`}
      preserveAspectRatio="none"
    >
      <path d={path} stroke="currentColor" strokeLinecap="round" />
    </svg>
  );
}
