export * from "../drift/track";
import type { Track as Circuit } from "../drift/track";
export type Track = Circuit & {
  freeRoam?: boolean;
  tokyo?: boolean;
  mountain?: boolean;
};

import { buildTrack, ARENA_TRACK, type TrackSegment } from "../drift/track";
export const destinations = ["Pulse City", "Tokyo Nights", "Cedar Pass"];
export function freeTrack(place: number): Track {
  if (place !== 2)
    return { ...buildTrack(ARENA_TRACK), freeRoam: true, tokyo: place === 1 };
  const straight = (length: number): TrackSegment => ({
    kind: "straight",
    length,
  });
  const bend = (
    radius: number,
    turn: 1 | -1 = 1,
    angle = 180,
  ): TrackSegment => ({ kind: "arc", radius, turn, angle });
  const loop = buildTrack({
    ...ARENA_TRACK,
    id: "cedar",
    name: "Cedar Pass",
    width: 15,
    checkpoints: [],
    segments: [
      straight(215),
      bend(27),
      straight(145),
      bend(20, -1),
      straight(180),
      bend(34),
      straight(125),
      bend(23, -1),
      straight(105),
      bend(39),
      straight(260),
      bend(32, 1, 90),
      straight(200),
      bend(32, 1, 90),
    ],
    closeWith: [10, 12],
  });
  return { ...loop, freeRoam: true, mountain: true, zones: [], clips: [] };
}
