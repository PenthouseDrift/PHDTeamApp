"use server";
import { auth } from "@/lib/auth";
import { redis } from "@/lib/redis";
import { getCarCalibrations } from "@/actions/calibration";

export async function alignmentPresets(carId: string) {
  const user = (await auth())?.user?.id;
  if (
    !user ||
    typeof carId !== "string" ||
    !carId ||
    !(await redis.sismember(`member:${user}:cars`, carId))
  )
    throw Error("Choose one of your cars.");
  return (await getCarCalibrations(carId))
    .filter((row) => row.userId === user && row.carId === carId)
    .map(
      ({
        calibrationId,
        frontTrackWidth,
        rearTrackWidth,
        wheelbase,
        name,
        frontToe,
        rearToe,
        frontCamber,
        rearCamber,
        frontCaster,
        steeringAngle,
        ackermann,
      }) => ({
        id: calibrationId,
        size: { frontTrackWidth, rearTrackWidth, wheelbase },
        name,
        values: {
          frontToe,
          rearToe,
          frontCamber,
          rearCamber,
          frontCaster,
          steeringAngle,
          ackermann,
        },
      }),
    );
}
