// The ad owns the slots. A picture swap keeps the slot, and a new cut
// borrows from two slots without changing either of them.
export const timings = [0, 8, 15, 22, 30];

export function shotDuration(board, id) {
  const index = board.shots.findIndex((shot) => shot.id === id);
  return timings[index + 1] - timings[index];
}

// All visible times, including a paused frame, start at zero on the card.
// Only the source decoder needs to know how much of the first shot to skip.
export function cutTiming(board, cut) {
  const firstDuration = shotDuration(board, cut.first);
  const secondDuration = shotDuration(board, cut.second);
  const split = cut.before ?? firstDuration;
  const end = split + (cut.after ?? secondDuration);
  return {
    firstDuration,
    secondDuration,
    start: firstDuration - split,
    split,
    end,
  };
}
