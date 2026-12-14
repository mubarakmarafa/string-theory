const short = (s, limit) =>
  typeof s === "string" && !!s.trim() && s.length <= limit;
const validStep = (step) =>
  short(step?.label, 64) && short(step.instruction, 640);

export function validOutline(args) {
  const steps = args?.steps;
  return (
    short(args?.interpretation, 96) &&
    Array.isArray(steps) &&
    steps.length >= 2 &&
    steps.length <= 6 &&
    steps.every((s) => validStep(s) && Object.keys(s).length === 2) &&
    new Set(steps.map((s) => s.instruction.trim())).size === steps.length
  );
}

export function validCheckpoint(step) {
  return (
    validStep(step) &&
    Object.keys(step).length === 3 &&
    Array.isArray(step.finished) &&
    step.finished.length < 6 &&
    step.finished.every(
      (s) =>
        short(s?.summary, 240) &&
        Array.isArray(s.targets) &&
        s.targets.length <= 40 &&
        s.targets.every((id) => short(id, 48)) &&
        Object.keys(s).length === 2,
    )
  );
}
