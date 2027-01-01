import { TrackLines } from "@/components/new-shell/TrackLines";
import Link from "next/link";
import Image from "next/image";
import type { TrackEvent, EventRSVPData } from "@/actions/events";
import { getEventTiming, SELF_CHECKIN_LEAD_MINUTES } from "@/lib/event-utils";
import { QuickRSVPButton } from "@/components/QuickRSVPButton";

function eventDateParts(date: string) {
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return { day: "", month: "", weekday: "" };
  const fmt = (opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...opts, timeZone: "UTC" });
  return {
    day: fmt({ day: "numeric" }),
    month: fmt({ month: "short" }),
    weekday: fmt({ weekday: "short" }),
  };
}

function eventTimeLabel(event: TrackEvent): string {
  return event.openTime && event.closeTime ? `${event.openTime} - ${event.closeTime}` : event.time;
}

/** The first event that is still relevant (live, today or in the future). */
export function pickNextEvent(events: TrackEvent[]): TrackEvent | null {
  return (
    events.find((e) => {
      const state = getEventTiming(e).state;
      return state === "happening_now" || state === "today" || state === "upcoming";
    }) ?? null
  );
}

function TimingBadge({ event }: { event: TrackEvent }) {
  const timing = getEventTiming(event);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${timing.badgeBg} ${timing.badgeText}`}
    >
      {timing.dotColor && (
        <span className={`h-1.5 w-1.5 rounded-full ${timing.dotColor} ${timing.animateDot ? "animate-pulse" : ""}`} />
      )}
      {timing.label}
    </span>
  );
}

export function EventCard({ event, rsvp }: { event: TrackEvent; rsvp?: EventRSVPData }) {
  const timing = getEventTiming(event);
  const { weekday, day, month } = eventDateParts(event.date);
  const canRsvp = timing.state !== "finished" && timing.state !== "cancelled";
  const timeLabel = eventTimeLabel(event);

  const frame =
    timing.state === "happening_now"
      ? "border-emerald-400 ring-1 ring-emerald-400/40 dark:border-emerald-500"
      : timing.state === "today"
        ? "border-amber-400 dark:border-amber-500"
        : "border-zinc-200 dark:border-zinc-800";

  return (
    <article
      className={`flex flex-col overflow-hidden rounded-2xl border bg-white shadow-sm dark:bg-zinc-900 ${frame} ${
        timing.state === "finished" || timing.state === "cancelled" ? "opacity-75" : ""
      }`}
    >
      {event.imageUrl && (
        <div className="relative h-36 w-full bg-zinc-100 dark:bg-zinc-800">
          <Image
            src={event.imageUrl}
            alt={event.title}
            fill
            sizes="(max-width: 640px) 100vw, 400px"
            className="object-cover"
          />
        </div>
      )}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <TimingBadge event={event} />
          <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
            {weekday} {day} {month}
          </span>
        </div>
        <h3 className="text-base font-black leading-tight text-zinc-900 dark:text-zinc-100">{event.title}</h3>
        {timeLabel && <p className="text-xs font-semibold text-amber-600 dark:text-amber-400">{timeLabel}</p>}
        {event.description && (
          <p className="line-clamp-2 text-xs leading-snug text-zinc-600 dark:text-zinc-400">{event.description}</p>
        )}
        {canRsvp && (
          <div className="pt-1">
            <QuickRSVPButton eventId={event.eventId} initialRsvpData={rsvp} />
          </div>
        )}
      </div>
    </article>
  );
}

export function SessionBanner({
  event,
  rsvp,
  checkInOpen,
}: {
  event: TrackEvent | null;
  rsvp?: EventRSVPData;
  checkInOpen: boolean;
}) {
  const live = event && getEventTiming(event).state === "happening_now";
  const date = event && eventDateParts(event.date);
  return (
    <section
      aria-label="Track session"
      className="relative isolate overflow-hidden rounded-2xl bg-zinc-950 text-white shadow-sm"
    >
      {event?.imageUrl && (
        <Image
          src={event.imageUrl}
          alt=""
          fill
          sizes="(max-width: 768px) 100vw, 736px"
          className="-z-20 object-cover"
        />
      )}
      {event?.imageUrl ? (
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black via-black/80 to-black/40" />
      ) : <TrackLines />}
      <div className="flex min-h-48 flex-col xl:min-h-54 justify-between gap-5 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-400">
            <span aria-hidden className="h-4 w-1.5 -skew-x-[24deg] bg-amber-400" />
            {live ? "On track now" : "Next session"}
          </span>
          <Link
            href="/dashboard2/events"
            className="rounded-full border border-white/20 bg-black/65 px-3 py-2 text-xs font-bold hover:underline"
          >
            All events →
          </Link>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="break-words text-2xl font-black tracking-tight sm:text-3xl">
              {event?.title || "No upcoming sessions"}
            </h2>
            {date && event && (
              <p className="mt-1 text-sm font-semibold">
                {date.weekday} {date.day} {date.month}
                {eventTimeLabel(event) && ` · ${eventTimeLabel(event)}`}
              </p>
            )}
          </div>
          {event && <QuickRSVPButton eventId={event.eventId} initialRsvpData={rsvp} className="min-h-11 px-4" />}
        </div>
      </div>
      {!checkInOpen && (
        <p className="border-t border-white/10 bg-zinc-900 px-5 py-3 text-xs font-medium text-zinc-200 sm:px-6">
          {event && !live
            ? `Self check-in opens here ${SELF_CHECKIN_LEAD_MINUTES} minutes before the session.`
            : "Self check-in is closed."}
        </p>
      )}
    </section>
  );
}
