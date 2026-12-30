import Link from "next/link";
import { AlignmentGuide } from "@/components/cars/AlignmentGuide";
import { auth } from "@/lib/auth";
import { getMemberCars } from "@/actions/cars";

export default async function AlignmentPage() {
  const session = await auth();
  if (!session?.user?.id) return null;
  const result = await getMemberCars(session.user.id);
  const cars = result.success
    ? result.data.map(({ carId, name }) => ({ carId, name }))
    : [];
  return (
    <div className="min-h-full bg-[#090d14] px-2 pb-12 pt-3 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link
          data-page-back
          href="/cars"
          className="inline-block px-2 py-3 text-sm font-semibold text-slate-300"
        >
          ← Garage
        </Link>
        <AlignmentGuide cars={cars} />
      </div>
    </div>
  );
}
