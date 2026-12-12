/**
 * The ground of the real NIBIRU site, in metres east / north of NIBIRU_CENTER.
 * Generated from docs/nibiru/ground.json (contains OpenStreetMap data,
 * © OpenStreetMap contributors, ODbL); widths of paths are assumed.
 */
export type GroundKind = 'plaza' | 'lawn' | 'arena' | 'field' | 'parking' | 'path' | 'street' | 'railway' | 'service' | 'pier';

export interface GroundShape {
  id: string;
  kind: GroundKind;
  /** Lines have a width, areas do not. */
  width?: number;
  points: [number, number][];
}

// prettier-ignore
export const GROUND: readonly GroundShape[] = [
  { id: 'plaza-centrala', kind: 'plaza', points: [[-29, 40], [40, 61], [88, 52], [124, 16], [130, -38], [118, -80], [76, -110], [22, -98], [13, -68], [10, -20], [-38, 16]] },
  { id: 'plaza-poarta-1', kind: 'plaza', points: [[-215, 235], [-176, 223], [-134, 190], [-131, 148], [-230, 205]] },
  { id: 'plaza-poarta-2', kind: 'plaza', points: [[121, -101], [95, -234], [86, -261], [49, -257], [58, -236], [52, -228], [92, -137], [100, -118]] },
  { id: 'plaza-central-stage', kind: 'plaza', points: [[112, 62], [214, 50], [195, 9], [180, -12], [126, -70], [130, -38], [124, 16], [88, 52]] },
  { id: 'gazon-vest', kind: 'lawn', points: [[-233, 202], [-236, 136], [-182, 94], [-206, 13], [-206, -14], [-176, -71], [-125, -104], [-161, -98], [-174, -139], [-350, -73]] },
  { id: 'gazon-planete-nord', kind: 'lawn', points: [[-179, 87], [-80, 46], [-86, 25], [-173, 1], [-191, 16]] },
  { id: 'gazon-planete-sud', kind: 'lawn', points: [[-182, -11], [-80, 10], [-116, -83], [-125, -83], [-164, -50]] },
  { id: 'gazon-central-nord', kind: 'lawn', points: [[-35, 10], [-8, -8], [-8, -17], [-29, -35], [-56, -32]] },
  { id: 'gazon-central-sud', kind: 'lawn', points: [[-62, -62], [-38, -50], [-5, -29], [13, -95]] },
  { id: 'gazon-central-est', kind: 'lawn', points: [[4, -14], [34, -17], [19, -38], [19, -56], [4, -41]] },
  { id: 'gazon-hype-play', kind: 'lawn', points: [[12, -103], [37, -112], [8, -178], [0, -206], [-26, -196]] },
  { id: 'gazon-est', kind: 'lawn', points: [[172, -46], [145, -95], [95, -215], [90, -205], [118, -130], [155, -52]] },
  { id: 'gazon-nord-est', kind: 'lawn', points: [[190, 117], [240, 98], [228, 65], [173, 72]] },
  { id: 'arena', kind: 'arena', points: [[-103, -62], [-122, -112], [-160, -98], [-174, -138], [-28, -195], [10, -102]] },
  { id: 'arena-cerc-vest', kind: 'lawn', points: [[-71, -113], [-73, -105], [-77, -98], [-84, -94], [-92, -92], [-100, -94], [-107, -98], [-111, -105], [-113, -113], [-111, -121], [-107, -128], [-100, -132], [-92, -134], [-84, -132], [-77, -128], [-73, -121]] },
  { id: 'arena-cerc-est', kind: 'lawn', points: [[-9, -137], [-11, -129], [-15, -122], [-22, -118], [-30, -116], [-38, -118], [-45, -122], [-49, -129], [-51, -137], [-49, -145], [-45, -152], [-38, -156], [-30, -158], [-22, -156], [-15, -152], [-11, -145]] },
  { id: 'camping', kind: 'field', points: [[-130, 459], [-152, 400], [357, 223], [379, 279]] },
  { id: 'parcare-1', kind: 'parking', points: [[-336, 486], [-511, 554], [-417, 807], [-328, 790], [-362, 682], [-217, 642], [-235, 599], [-295, 602]] },
  { id: 'parcare-2', kind: 'parking', points: [[-517, 547], [-586, 364], [-801, 441], [-713, 621]] },
  { id: 'statie-autobuz', kind: 'parking', points: [[-360, 491], [-265, 265], [-195, 422]] },
  { id: 'alee-principala', kind: 'path', width: 12, points: [[78, -205], [97, -150], [116, -110], [132, -85], [145, -19], [139, 5], [112, 42], [87, 57], [44, 62], [12, 58], [-14, 49], [-32, 37], [-70, -66], [11, -95], [40, -104], [105, -127]] },
  { id: 'promenada-nord', kind: 'path', width: 10, points: [[118, 52], [39, 90], [-133, 141], [-144, 156], [-151, 181], [-183, 213], [-215, 235], [-230, 257]] },
  { id: 'alee-vest', kind: 'path', width: 8, points: [[-142, 133], [-177, 94], [-195, 36], [-195, -1], [-182, -32], [-155, -68], [-127, -86]] },
  { id: 'alee-est', kind: 'path', width: 8, points: [[123, -105], [150, -66], [172, -38], [165, 0], [150, 30], [118, 52]] },
  { id: 'alee-arena-vest', kind: 'path', width: 10, points: [[-127, -100], [-106, -58]] },
  { id: 'alee-planete', kind: 'path', width: 6, points: [[-60, 28], [-76, 19], [-100, 11], [-136, 0], [-168, -3], [-195, -1]] },
  { id: 'alee-nord-vest', kind: 'path', width: 8, points: [[-54, 33], [-91, 77], [-135, 120], [-142, 133], [-136, 144]] },
  { id: 'alee-parteneri', kind: 'path', width: 5, points: [[-70, 54], [-95, 63], [-120, 72], [-160, 86], [-177, 94]] },
  { id: 'drum-serviciu-nord', kind: 'service', width: 6, points: [[-233, 251], [-72, 194], [-83, 164], [189, 68]] },
  { id: 'strada-henri-coanda', kind: 'street', width: 7, points: [[107, -403], [-430, -209]] },
  { id: 'strada-emil-costinescu', kind: 'street', width: 7, points: [[107, -403], [383, 271], [537, 684]] },
  { id: 'strada-portului', kind: 'street', width: 7, points: [[903, 917], [928, 823], [924, 798], [699, 197], [689, 193], [631, 214], [618, 211], [495, 97], [431, -55], [365, -135], [291, -269], [227, -363], [162, -421], [107, -403]] },
  { id: 'strada-mihail-kogalniceanu', kind: 'street', width: 6, points: [[486, 85], [334, 148]] },
  { id: 'dc4', kind: 'street', width: 7, points: [[-546, -284], [-544, -258], [-484, -123], [-475, -113], [-434, -106], [-424, -97], [-148, 506], [-26, 922], [-7, 1010]] },
  { id: 'faleza', kind: 'path', width: 6, points: [[213, -411], [296, -343], [409, -145], [531, -32], [592, 67], [737, 165], [836, 260], [856, 382], [857, 454], [950, 698], [968, 768], [969, 823], [910, 1043], [900, 1206], [912, 1266]] },
  { id: 'cale-ferata', kind: 'railway', width: 5, points: [[-686, -750], [-349, 37], [-144, 493], [-24, 900]] },
  { id: 'digul-de-la-epava', kind: 'pier', width: 6, points: [[285, -350], [461, -681]] },
];

/** Approximate line of the festival fence. */
export const FENCE: readonly [number, number][] = [[-215, 245], [-72, 194], [-83, 163], [190, 68], [226, 60], [240, -15], [222, -62], [178, -42], [128, -160], [96, -222], [47, -224], [-4, -206], [-350, -73], [-229, 203]];

/** The spheres of the Planets Museum: [east, north, diameter]. */
export const PLANET_SPOTS: readonly [number, number, number][] = [[-168, 17, 3], [-137, -12, 2.5], [-159, -26, 3.5], [-220, -2, 3], [-203, -21, 4], [-230, -45, 2.5], [-219, 24, 7], [-249, -7, 6.5], [-219, -27, 7], [-147, -8, 5], [-131, 13, 5], [-127, -4, 3], [-177, 6, 3], [-115, 17, 4], [-103, 2, 6], [-168, -11, 4], [-155, 7, 4], [-99, 23, 5], [-147, 14, 2], [-116, -2, 2], [-176, -9, 2]];

export const DOMES: readonly [number, number, number][] = [[-32, -14, 6], [7, -28, 6]];
