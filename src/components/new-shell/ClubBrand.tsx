import { ThemeAppIcon } from "@/components/ThemeAppIcon";

export function ClubBrand({ portal }: { portal: string }) {
  return (
    <div className="flex min-h-18 items-center gap-3 border-b border-white/10 px-5">
      <ThemeAppIcon size={36} className="size-9 overflow-hidden rounded-lg" />
      <div>
        <p className="text-base font-black italic tracking-tighter text-white uppercase">
          Penthouse <span className="text-amber-400">Drift</span>
        </p>
        <p className="text-[10px] font-semibold uppercase tracking-[.17em] text-zinc-400">{portal}</p>
      </div>
    </div>
  );
}
