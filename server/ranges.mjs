export const limits = {
  image: {
    brightness: [-100, 100],
    warmth: [-100, 100],
    saturation: [-100, 100],
    contrast: [-100, 100],
  },
  sound: { rate: [0.65, 1.5], volume: [0, 1], start: [0, 2] },
  cut: { offset: [-1.5, 1.5], fade: [0, 1], volume: [0, 1] },
};

export const controlRange = { ...limits.image, ...limits.sound, ...limits.cut };
