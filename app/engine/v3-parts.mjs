// Where each finished v3 part (parts/v3, in print position, centered) sits in the design frame of the Assembled view.
// Worked out from the connectors: the same tongue and socket are at a known place on every part. Row-major 4 x 4.
// fitSlide is the other way round: where a slide (slide-v3.mjs) sits in the fit test block.
export const V3_POSES = {
  module: [1, 0, 0, 214.415, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  sfpLong: [1, 0, 0, 214.415, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  sfpLcLong: [1, 0, 0, 214.415, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  loopF: [1, 0, 0, 285.7879, 0, 1, 0, -3, 0, 0, 1, -14, 0, 0, 0, 1],
  loopM: [1, 0, 0, 143.0924, 0, 1, 0, -3, 0, 0, 1, -14, 0, 0, 0, 1],
  endCapF: [1, 0, 0, 272.288, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  endCapM: [1, 0, 0, 156.592, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  longCapF: [1, 0, 0, 281.4178, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  longCapM: [1, 0, 0, 147.4622, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  sfpShortF: [1, 0, 0, 281.4178, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  sfpShortM: [1, 0, 0, 147.4622, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  hangerF: [1, 0, 0, 281.4178, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  hangerM: [1, 0, 0, 147.4622, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  adapterF: [1, 0, 0, 275.338, 0, 1, 0, -3, 0, 0, 1, -14, 0, 0, 0, 1],
  adapterM: [1, 0, 0, 153.592, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  extension: [1, 0, 0, 275.288, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  lc: [1, 0, 0, 312.588, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  sfpFour: [1, 0, 0, 293.788, 0, -1, 0, -3, 0, 0, -1, 3, 0, 0, 0, 1],
  fitSlide: [-1, 0, 0, 0, 0, 0, 1, -3.7, 0, 1, 0, 0, 0, 0, 0, 1],
};
// The next module beyond a part that goes between two modules.
export const V3_LINKS = {
  adapterF: [-1, 0, 0, 550.676, 0, -1, 0, -6, 0, 0, 1, 0, 0, 0, 0, 1],
  adapterM: [-1, 0, 0, 307.184, 0, -1, 0, -6, 0, 0, 1, 0, 0, 0, 0, 1],
  extension: [1, 0, 0, 121.746, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  lc: [1, 0, 0, 196.346, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  sfpFour: [1, 0, 0, 158.746, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
};
