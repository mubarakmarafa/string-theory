// A source number stays with its picture when the order changes. The first
// four slots and the first two voices also belong to older saved boards.
export const pictures = [
  {
    name: "The grove",
    seconds: 8,
    content: "Sunlit oranges on a tree in a grove",
  },
  { name: "First look", seconds: 7, content: "An orange Sola can in close-up" },
  {
    name: "Citrus burst",
    seconds: 7,
    content: "A slice of orange in fizzy bubbles",
  },
  {
    name: "The coast",
    seconds: 8,
    content: "A Sola can on the coast by the sea",
  },
  {
    name: "At the door",
    seconds: 4,
    content: "Jo returns an empty cobalt bowl in the doorway",
  },
  { name: "The hug", seconds: 4, content: "Jo in denim hugs Mina and smiles" },
  {
    name: "Press and hold",
    seconds: 4,
    content:
      "Mina presses her thumb against the silver ring on her index finger",
  },
  {
    name: "One more chair",
    archived: true,
    seconds: 4,
    content:
      "Mina draws a bentwood chair out for her guest, silver ring visible",
  },
  {
    name: "The long table",
    seconds: 6,
    content: "Jo and Mina break into laughter with friends at dinner",
  },
  {
    name: "Pass the tomatoes",
    seconds: 4,
    content: "Hands pass a plate of tomatoes in warm light",
  },
  {
    name: "On the way out",
    seconds: 4,
    content: "Mina hands back the same blue bowl, now full of pasta",
  },
  {
    name: "After dark",
    seconds: 4,
    content: "A lit window on a blue street, friends still at dinner",
  },
  {
    name: "Last light",
    seconds: 4,
    content: "Two glasses cast moving shadows on linen",
  },
  {
    name: "Silver on linen",
    seconds: 4,
    content:
      "A small silver ring on a striped tea towel beside a teaspoon and cup",
  },
  {
    name: "Alder Ring",
    seconds: 4,
    still: true,
    content:
      "Product still of the silver ring beside a teaspoon and cup on striped linen",
  },
  {
    name: "Mina listens",
    seconds: 4,
    content:
      "Mina in her indigo apron smiles at her sister Jo across the dinner table and looks down",
  },
  {
    name: "Jo laughs",
    seconds: 4,
    content:
      "Jo in denim breaks into a laugh, bows her head and looks up at her sister Mina",
  },
  {
    name: "Play it back",
    seconds: 4,
    content:
      "Later in the blue kitchen, Mina touches the silver ring again beside a striped tea towel",
  },
  {
    name: "Kitchen light",
    seconds: 6,
    content:
      "Alone beside the sink at night, Mina looks up from washing the dishes, listens and smiles",
  },
];

export const localImage = (id) =>
  Number.isSafeInteger(id) && id >= 1_000_000 && id <= 0xffffffff;
export const isStill = (id) => localImage(id) || !!pictures[id]?.still;
// The early four clips were authored with adjustable eight-second slots.
// Later rushes have only their photographed length. Still frames can hold.
export const pictureLimit = (image) =>
  image >= 4 && !isStill(image) ? (pictures[image]?.seconds ?? 8) : 8;
export const validPicture = (id) =>
  localImage(id) || (Number.isInteger(id) && id >= 0 && id < pictures.length);
export const describePicture = (id) =>
  localImage(id)
    ? "Imported image. Only the name is available."
    : pictures[id]?.content;

export const cast = ["Mara", "Leo", "Nell"];
export const delivery = ["Warm", "Deep", "Dry"];
export const summer = [
  "It starts with a little sunshine, tucked away in a grove by the sea.",
  "Crack open a can of Sola and let the afternoon slow down.",
  "Real blood orange. A rush of bubbles. Just the right amount of bite.",
  "Wherever you are, take a sip of summer. Sola sparkling orange.",
];
export const dinner = [
  "I was only bringing your bowl back.",
  "I know. You said you couldn’t stay.",
  "I saved that little scrape your chair makes. I hear it and I’m right back there.",
  "Well, you weren’t going to eat standing up.",
];

export const sisters = [
  "Right. Ten more minutes, then I’m going.",
  "Jo, you said that three hours ago.",
  "Sunday. Last dinner before Jo moves to Lisbon.",
  "I know we’ll talk every day.",
  "I’m going to miss this bit.",
];

const words = (text) => text.replaceAll("’", "'").trim().replace(/\s+/g, " ");
const recorded = [...summer, ...dinner, ...sisters].map(words);
export function recordedTake(text, voice) {
  const i = recorded.indexOf(words(text));
  if (i >= 0 && (voice === 0 || voice === (i < summer.length ? 1 : 2)))
    return voice + "-" + i;
}
export function takeFile(text, voice) {
  const key = recordedTake(text, voice);
  return key && "/take-" + key + ".mp3";
}

// Keep a performance on the card through a temporary change of script or
// speaker. Switching back to the same words and voice can recall it.
/** @param {Pick<import("./model").Board["lines"][number], "text" | "voice" | "performance">} line */
export function activePerformance(line) {
  const take = line.performance;
  if (take && !take.off && take.text === line.text && take.voice === line.voice)
    return take;
}
