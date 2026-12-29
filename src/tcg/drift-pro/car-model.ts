import type { Group, BufferGeometry, Material, Texture } from "three";
import type { CarBuild } from "./cosmetics";
export interface CarLook {
  worn?: boolean;
  /** Tier colours: paint, the livery stripe/glow, a light accent and a dark accent. */
  body: string;
  glow: string;
  light?: string;
  dark?: string;
  imageUrl?: string | null;
  driver?: string;
  team?: string;
  name?: string;
  /** Anything stable (the card id) to pick a race number from. */
  seed?: string;
  /** The car's cosmetics. Stock when left out. */
  build?: CarBuild;
}

export interface CarModel {
  root: Group;
  /** Leans and dives; the wheels are outside it so they stay on the ground. */
  body: Group;
  /** Front wheel pivots (turned for steering) and all four wheels (spun). */
  steerPivots: Group[];
  wheels: Group[];
  /** Lights up the brake lights and glows. */
  setBrake(on: boolean): void;
  /** A flame from the exhausts, for a moment (lifting off at high revs). */
  backfire(): void;
  /** Call every frame for the short-lived effects. */
  tick(dt: number): void;
}

export interface Tracker {
  geo: <T extends BufferGeometry>(g: T) => T;
  mat: <T extends Material>(m: T) => T;
  tex: <T extends Texture>(t: T) => T;
}
