export interface GearValidationResult {
  valid: boolean;
  errors: string[];
}

export function computeGearRatio(spur: number, pinion: number): number {
  return Math.round((spur / pinion) * 100) / 100;
}

export function validateGearInput(spur: number, pinion: number): GearValidationResult {
  const errors: string[] = [];

  if (!Number.isInteger(spur) || spur < 30 || spur > 130) {
    errors.push("Spur gear must be an integer between 30 and 130");
  }

  if (!Number.isInteger(pinion) || pinion < 10 || pinion > 60) {
    errors.push("Pinion gear must be an integer between 10 and 60");
  }

  return { valid: errors.length === 0, errors };
}

export type GearSetup = { spur: number; pinion: number; internal: number; chassis: string };

export function validSetup(value: unknown): value is GearSetup {
  if (!value || typeof value !== "object") return false;
  const setup = value as GearSetup;
  return validateGearInput(setup.spur, setup.pinion).valid &&
    Number.isFinite(setup.internal) && setup.internal > 0 && setup.internal <= 100 &&
    typeof setup.chassis === "string" && setup.chassis.length <= 120;
}

/** Keep the full precision of the first stage until the final display or save. */
export function finalDrive(spur: number, pinion: number, internal: number) {
  return spur / pinion * internal;
}

export function centreDistance(spur: number, pinion: number) {
  return (spur + pinion) * 25.4 / (2 * 48);
}
