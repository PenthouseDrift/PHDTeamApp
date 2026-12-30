import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { LiveryStudio } from "@/components/liveries/LiveryStudio";

export const dynamic = "force-dynamic";

export default async function LiveriesPage() {
  const session = await auth();
  if (session?.user?.role !== "admin" || !session.user.id) notFound();
  return <LiveryStudio />;
}
