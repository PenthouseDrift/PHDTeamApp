"use client";
import { manufacturer } from "../manufacturer";
import { carAbility } from "../car-abilities";
import { isCarBroken } from "@/lib/mechanical-faults";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CardCollection } from "@/components/member-cards/CardCollection";
import type { MemberCard } from "@/lib/card-roll";
import type { CarProfile } from "@/types";
import type { GarageView } from "./GarageTab";
import type { GarageTarget } from "./GarageSummary";
import type { TandemClashChallenge } from "@/tcg/challenges-types";
import type { ComingSoonCard } from "@/lib/coming-soon";
import type { ShowcaseRareCard } from "@/tcg/storage";
import { P_CREDIT_BUNDLES } from "@/tcg/config";
import { DAILY_CLASH_WIN_REWARD_PCREDITS, getCollectorProgress } from "@/tcg/progression";
import { getGameXpProgress } from "@/tcg/game-xp";
import type {
  ClashOpponent,
  ClashPlayerStats,
  DriftClashLeaderboardEntry,
  PCreditBundle,
  TcgCustomPackWithCards,
  TcgMarketListing,
  TcgTab,
} from "@/tcg/types";
import { getDriftClashLeaderboard, loadClashOpponentAction } from "@/tcg/clash";
import { expandDataImages } from "@/lib/card-images";
import { DriftClashArena } from "./DriftClashArena";
import { GameBottomNav, type GameNavItem } from "./GameBottomNav";
import { PlayHub, type PlayMode } from "./PlayHub";
import { TcgHome } from "./TcgHome";
import { AlbumLinkCard } from "./AlbumLinkCard";
import { AceCardsShowcase } from "./AceCardsShowcase";
import { ShopHub } from "./ShopHub";
import { DriftClashLeaderboard } from "./DriftClashLeaderboard";
import { TcgMarketplace } from "./TcgMarketplace";
import { TcgPackStore } from "./TcgPackStore";
import { TcgPCreditsShop } from "./TcgPCreditsShop";
import { buzz } from "@/tcg/ui/feedback";
import { withLiveXp, type BattlePassView } from "@/tcg/battle-pass/config";
import { BattlePassStrip } from "@/tcg/battle-pass/components/BattlePassStrip";
import { XpGiftCard } from "@/tcg/components/XpGiftCard";
import type { XpGiftView } from "@/tcg/xp-gifts";
import { acknowledgeReceivedCards } from "@/tcg/trade-actions";
import type { ReceivedCard } from "@/tcg/trade-types";
import { ReceivedCardsReveal } from "./ReceivedCardsReveal";
import { useStickyTopOffset } from "@/tcg/ui/useBottomChrome";
import { TabSkeleton } from "@/tcg/ui/Shimmer";
import { ToastProvider } from "@/tcg/ui/Toast";

// The Battle Pass is loaded only when its tab is opened, so the rest of the game does not get heavier.
const BattlePassTab = dynamic(() => import("@/tcg/battle-pass/components/BattlePassTab").then((m) => m.BattlePassTab), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading the Battle Pass" />,
});

// The Album (sticker book) is loaded the same way.
const AlbumTab = dynamic(() => import("@/tcg/components/AlbumTab").then((m) => m.AlbumTab), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading your collection" />,
});

// The garage (the member's own RC cars and the AI tuning tools) is loaded the same way.
const GarageTab = dynamic(() => import("./GarageTab").then((m) => m.GarageTab), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading your garage" />,
});

// Drift Campaign is loaded the same way.
const CampaignTab = dynamic(() => import("@/tcg/campaign/components/CampaignTab").then((m) => m.CampaignTab), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading Drift Tournaments" />,
});

// The quick games are loaded the same way, only when opened.
const TandemGame = dynamic(() => import("../tandem/Game"), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading Tandem Clash" />,
});
const StatDuelGame = dynamic(() => import("./StatDuelGame").then((m) => m.StatDuelGame), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading Stat Duel" />,
});
// Drift Run brings three.js with it, so it is only downloaded when the game is opened.
const DriftPro = dynamic(() => import("../drift-pro/Game"), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading Drift Run Pro" />,
});
const DriftRun = dynamic(() => import("./DriftRun").then((m) => m.DriftRun), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading Drift Run" />,
});
const PitLaneRush = dynamic(() => import("./PitLaneRush").then((m) => m.PitLaneRush), {
  ssr: false,
  loading: () => <TabSkeleton label="Loading Pit Lane Rush" />,
});

/** The sections opened from the Home page's Play banner. The Play entry in the navigation stays selected while one of these is open. */
const PLAY_SECTIONS: TcgTab[] = ["play", "clash", "tandem", "campaign", "duel", "rush", "drift", "drift-pro"];

const TABS: Array<{
  id: TcgTab;
  label: string;
  shortLabel: string;
  icon: string;
  badge?: (ctx: {
    cards: number;
    listings: number;
    packs: number;
    dailyWinAvailable: boolean;
    hasEarlyAccess: boolean;
    battlePassReady: number;
  }) => string | null;
}> = [
  {
    id: "home",
    label: "Home",
    shortLabel: "Home",
    icon: "🏁",
    badge: ({ dailyWinAvailable }) => (dailyWinAvailable ? `+${DAILY_CLASH_WIN_REWARD_PCREDITS}P` : null),
  },
  {
    id: "collection",
    label: "My cards",
    shortLabel: "Cards",
    icon: "🃏",
    badge: ({ cards }) => String(cards),
  },
  { id: "play", label: "Play", shortLabel: "Play", icon: "▶" },
  // Only shown in the game-only app (see visibleTabs). In the main app the garage is in the app's own navigation.
  {
    id: "garage",
    label: "Garage",
    shortLabel: "Garage",
    icon: "🏎️",
  },
  // Links to the Pack Store and the P-Credits shop.
  {
    id: "shop",
    label: "Store",
    shortLabel: "Store",
    icon: "🛍️",
  },
  {
    id: "marketplace",
    label: "Trade",
    shortLabel: "Trade",
    icon: "🏷️",
    badge: ({ listings }) => (listings > 0 ? String(listings) : null),
  },
  {
    id: "leaderboard",
    label: "Hall of Fame",
    shortLabel: "Ranks",
    icon: "🏆",
  },
];

export function TcgApp({
  userId,
  allowRush,
  isOwner = false,
  knockoutSlot,
  isAdmin = false,
  initialTab = "home",
  initialCards: initialCardsSlim,
  initialCardImages,
  initialDailyGiftTaken = false,
  initialRushTop = null,
  initialPackCredits,
  initialPCredits,
  initialStandardPackPrice,
  initialStandardPackSalePrice = null,
  initialStandardAllowsCardCredits = true,
  initialStandardPackEnabled = true,
  initialPCreditBundles = P_CREDIT_BUNDLES,
  initialCustomPacks,
  initialListings,
  initialClashStats,
  hasEarlyAccess = false,
  checkoutConfirmed = false,
  initialChallenges = [],
  initialCompletedChallengeIds = [],
  initialRareCards = [],
  initialComingSoon = [],
  gameOnly = false,
  initialReceived = [],
  battlePassOpen = false,
  initialBattlePass = null,
  initialXpGift = null,
  initialAceCardIds = [],
  initialGarageCars = [],
}: {
  userId: string;
  allowRush?: boolean;
  /** The site owner: only they see the DriftClash admin links and can delete member cards. */
  isOwner?: boolean;
  knockoutSlot?: ReactNode;
  isAdmin?: boolean;
  initialTab?: TcgTab;
  /** The member's cards as the page sent them: repeated pictures are replaced by tokens (see `initialCardImages`). */
  initialCards: MemberCard[];
  /** The pictures those tokens stand for. */
  initialCardImages?: Record<string, string>;
  /** Whether the member has already opened today's gift. */
  initialDailyGiftTaken?: boolean;
  /** The best Pit Lane Rush run so far today, by anyone. */
  initialRushTop?: { name: string; gates: number } | null;
  initialPackCredits: number;
  initialPCredits: number;
  initialStandardPackPrice: number;
  initialStandardPackSalePrice?: number | null;
  /** False when pack credit opening is switched off for the Standard Pack (it is paid for in P-Credits when opened). */
  initialStandardAllowsCardCredits?: boolean;
  /** False when an admin has removed the Standard Pack from the shop. */
  initialStandardPackEnabled?: boolean;
  initialPCreditBundles?: PCreditBundle[];
  initialCustomPacks: TcgCustomPackWithCards[];
  initialListings: { count: number; rows: TcgMarketListing[] | null };
  initialClashStats: ClashPlayerStats;
  hasEarlyAccess?: boolean;
  checkoutConfirmed?: boolean;
  initialChallenges?: TandemClashChallenge[];
  initialCompletedChallengeIds?: string[];
  initialRareCards?: ShowcaseRareCard[];
  initialComingSoon?: ComingSoonCard[];
  /** True on the game-only Drift Clash app (no Penthouse Drift app around the game). */
  gameOnly?: boolean;
  /** Cards the member was given (gifts, trades) and has not been shown the reveal for yet. */
  initialReceived?: ReceivedCard[];
  /** Show the Battle Pass tab: it is switched on (or the member is an admin looking at it). */
  battlePassOpen?: boolean;
  /** This month's Battle Pass as the page loaded it: the tab shows it straight away, and the badge counts its waiting gifts. */
  initialBattlePass?: BattlePassView | null;
  /** The free XP gift settings and where this driver's gifts are paid up to. Null while the gifts are off. */
  initialXpGift?: XpGiftView | null;
  /** Up to 3 car card IDs showcased on Home and on the Hall of Fame leaderboard. */
  initialAceCardIds?: string[];
  /** The member's own RC cars (their garage), newest first. */
  initialGarageCars?: CarProfile[];
}) {
  const [tab, setTab] = useState<TcgTab>(initialTab);
  const initialCards = useMemo(() => expandDataImages(initialCardsSlim, initialCardImages), [initialCardsSlim, initialCardImages]);
  const [cards, setCards] = useState<MemberCard[]>(initialCards);
  // Cards just received: the reveal plays for these, then they are marked as seen so it never plays for them again.
  const [reveal, setReveal] = useState<ReceivedCard[]>(initialReceived);
  const [packCredits, setPackCredits] = useState<number>(initialPackCredits);
  const [pCredits, setPCredits] = useState<number>(initialPCredits);
  const [listings, setListings] = useState(initialListings.rows);
  const listingCount = useMemo(() => {
    if (listings) return listings.length;
    if (cards === initialCards) return initialListings.count;
    const listed = (deck: MemberCard[]) => deck.reduce((n, c) => n + Number(Boolean(c.listingId)), 0);
    return Math.max(0, Math.min(200, initialListings.count + listed(cards) - listed(initialCards)));
  }, [cards, initialCards, initialListings, listings]);
  const [clashStats, setClashStats] = useState<ClashPlayerStats>(initialClashStats);
  // This month's Battle Pass as last loaded, with the Drift XP total at that moment. XP earned in games since then is added on
  // top (see `battlePass` below), so the bar on the HUD moves as you play. The Battle Pass tab refreshes the loaded copy.
  const [bp, setBp] = useState<{ view: BattlePassView | null; base: number }>({ view: initialBattlePass, base: initialClashStats.gameXp });
  const [xpGift, setXpGift] = useState<XpGiftView | null>(initialXpGift);
  const [aceCardIds, setAceCardIds] = useState<string[]>(initialAceCardIds);
  const router = useRouter();
  const [garageCars, setGarageCars] = useState<CarProfile[]>(initialGarageCars);
  // What the garage opens on, set when a car or "add a car" is tapped on Home. Null means the garage's own list.
  const [garageStart, setGarageStart] = useState<GarageView | null>(null);
  const gameXpRef = useRef(initialClashStats.gameXp);
  useEffect(() => {
    gameXpRef.current = clashStats.gameXp;
  }, [clashStats.gameXp]);
  // Which view the play section on Home is showing: the two play buttons, or the full challenges list.
  const [exhibition, setExhibition] = useState<"practice" | "weekly" | null>(null);
  const [week, setWeek] = useState(0);
  useEffect(() => {
    function updateWeek() { setWeek(Math.floor((Date.now() + 3 * 86400000) / 604800000)); }
    updateWeek();
    window.addEventListener("focus", updateWeek);
    return () => window.removeEventListener("focus", updateWeek);
  }, []);
  const weeklyMake = ["Nissan", "Toyota", "BMW", "Mazda", "Ford", "Honda"][week % 6];
  const eventCards = useMemo(() => exhibition === "weekly"
    ? cards.filter(c => !carAbility(c) || (manufacturer(c) === weeklyMake && !isCarBroken(c) && !c.archived))
    : cards, [cards, exhibition, weeklyMake]);
  const [lobbyTab, setLobbyTab] = useState<"quick" | "challenges">("quick");
  // Goes up each time Tandem Clash is opened from the Play page, so the arena starts a game instead of showing its lobby.
  const [autoStart, setAutoStart] = useState(() => {
    try { return initialTab === "clash" && localStorage.getItem("tcg:tryCar") ? 1 : 0; }
    catch { return 0; }
  });
  // The rival for Tandem Clash, picked when that screen opens (see the effect below).
  const [clashOpponent, setClashOpponent] = useState<ClashOpponent | null>(null);
  const [opponentFailed, setOpponentFailed] = useState(false);
  // The Hall of Fame is only read when its tab is opened. (It used to be loaded, and sent, with every visit to the page.)
  const [leaderboard, setLeaderboard] = useState<DriftClashLeaderboardEntry[] | null>(null);
  useEffect(() => {
    if (tab !== "leaderboard") return;
    let cancelled = false;
    // Read each time the tab is opened, so it shows the games played since (the server keeps it for a minute, so this is cheap).
    getDriftClashLeaderboard(25, userId)
      .then((entries) => {
        if (!cancelled) setLeaderboard(entries);
      })
      .catch(() => {
        if (!cancelled) setLeaderboard((prev) => prev ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, userId]);
  // On a phone the player's stats (cards by rarity, power, wins) fold away under the level bar; tap the bar to open them.
  const [hudOpen, setHudOpen] = useState(false);
  // The pack the store opens on, set when a pack is tapped on Home. Null means the store's own first pack.
  const [storePackId, setStorePackId] = useState<string | null>(null);
  // The pack page the album opens on, set when a pack is tapped in the collections summary on Home. Null means its first page.
  const [albumPackId, setAlbumPackId] = useState<string | null>(null);
  // Sticky filter and wallet bars stick just under whatever covers the top of the page; this measures how far that reaches.
  const rootRef = useRef<HTMLDivElement>(null);
  useStickyTopOffset(rootRef);

  // When the page's data is refreshed (pull to refresh, or a server action that revalidates), the server's copy replaces
  // what this screen is holding, so the wallet, deck, listings and stats are never stale. This is state set while
  // rendering, which React allows for exactly this "props changed" case.
  const [synced, setSynced] = useState({ initialTab, initialCards, initialPackCredits, initialPCredits, initialListings, initialClashStats, initialBattlePass, initialXpGift, initialGarageCars });
  if (
    synced.initialTab !== initialTab ||
    synced.initialCards !== initialCards ||
    synced.initialPackCredits !== initialPackCredits ||
    synced.initialPCredits !== initialPCredits ||
    synced.initialListings !== initialListings ||
    synced.initialClashStats !== initialClashStats ||
    synced.initialBattlePass !== initialBattlePass ||
    synced.initialXpGift !== initialXpGift ||
    synced.initialGarageCars !== initialGarageCars
  ) {
    if (synced.initialTab !== initialTab) setTab(initialTab);
    if (synced.initialCards !== initialCards) setCards(initialCards);
    if (synced.initialPackCredits !== initialPackCredits) setPackCredits(initialPackCredits);
    if (synced.initialPCredits !== initialPCredits) setPCredits(initialPCredits);
    if (synced.initialListings !== initialListings) setListings(initialListings.rows);
    if (synced.initialClashStats !== initialClashStats) setClashStats(initialClashStats);
    if (synced.initialBattlePass !== initialBattlePass) setBp({ view: initialBattlePass, base: initialClashStats.gameXp });
    if (synced.initialXpGift !== initialXpGift) setXpGift(initialXpGift);
    if (synced.initialGarageCars !== initialGarageCars) setGarageCars(initialGarageCars);
    setSynced({ initialTab, initialCards, initialPackCredits, initialPCredits, initialListings, initialClashStats, initialBattlePass, initialXpGift, initialGarageCars });
  }

  const drift = useMemo(() => getGameXpProgress(clashStats.gameXp), [clashStats.gameXp]);
  const progress = useMemo(
    () => getCollectorProgress(cards, clashStats.wins, cards.length),
    [cards, clashStats.wins]
  );

  // The pass with the XP earned since it was loaded, so the HUD bar and the next reward stay current while playing.
  const battlePass = useMemo(
    () => (bp.view ? withLiveXp(bp.view, bp.view.xp + Math.max(0, clashStats.gameXp - bp.base)) : null),
    [bp, clashStats.gameXp]
  );
  const battlePassReady = battlePass?.enabled ? battlePass.readyCount : 0;
  // The Battle Pass strip on the top bar, which also holds the free XP gift as a dial.
  const battlePassStripShown = Boolean(battlePassOpen && battlePass && battlePass.tiers.length > 0);
  const claimXpGift = useCallback((next: XpGiftView, balance: number) => {
    setXpGift(next);
    setPCredits(balance);
  }, []);
  const handleBattlePassView = useCallback((view: BattlePassView) => setBp({ view, base: gameXpRef.current }), []);

  /** Go to a section: a light tap buzz, and the page starts at the top of the new section instead of mid-scroll. */
  const selectTab = useCallback((next: TcgTab) => {
    setTab(next);
    // Reaching the store any other way than by tapping a pack starts it on its first pack.
    if (next === "store") setStorePackId(null);
    if (next === "album") setAlbumPackId(null);
    if (next === "garage") setGarageStart(null);
    if (next !== "clash") { setClashOpponent(null); setExhibition(null); }
    buzz(8);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(".pwa-protected-content")?.scrollTo?.({ top: 0 });
      window.scrollTo?.({ top: 0 });
    });
  }, []);

  // The same sections and badges as the header panel, for the bar fixed to the bottom of a phone screen.
  // The Battle Pass is opened from its strip on the top bar, so it has no entry here.
  // The Garage tab is only in the game-only app. In the main app the garage is in the app's own navigation, and the Home page's
  // garage section links to it.
  const visibleTabs = TABS.filter((t) => t.id !== "garage" || gameOnly);
  const view: TcgTab = tab === "battle-pass" && !battlePassOpen ? "home" : tab;
  // Sections opened from another page keep that page selected: Play modes from Play, My Collection from My Deck, and Pack Store / P-Credits from Store.
  const navActive: TcgTab = PLAY_SECTIONS.includes(view)
    ? "play"
    : view === "album"
      ? "collection"
      : view === "store" || view === "p-credits"
        ? "shop"
        : view;

  // The rival for Tandem Clash is picked when that screen opens, not on every page load: picking one reads and scores a lot of
  // cards. It is dropped on leaving, so each visit gets a fresh rival.
  const needOpponent = view === "clash" && !clashOpponent;
  useEffect(() => {
    if (!needOpponent || opponentFailed) return;
    let cancelled = false;
    loadClashOpponentAction(exhibition === "weekly")
      .then((res) => {
        if (cancelled) return;
        if (res.success) setClashOpponent(res.data);
        else setOpponentFailed(true);
      })
      .catch(() => {
        if (!cancelled) setOpponentFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [needOpponent, opponentFailed, exhibition]);

  /** Open the garage from Home: the game's own Garage tab in the game-only app, the main app's garage everywhere else. */
  const openGarage = useCallback(
    (target?: GarageTarget) => {
      if (gameOnly) {
        selectTab("garage");
        // After selectTab, which clears it, so the tapped car or "add a car" wins.
        setGarageStart(target?.view === "add" ? { kind: "add" } : target?.carId ? { kind: "edit", carId: target.carId } : null);
      } else {
        router.push(target?.view === "add" ? "/cars/new" : target?.carId ? `/cars/${target.carId}` : "/cars");
      }
    },
    [gameOnly, router, selectTab]
  );

  /** Open one of the game modes listed on the Play page. */
  const openPlayMode = useCallback(
    (mode: PlayMode) => {
      if (mode === "practice" || mode === "weekly") {
        selectTab("clash");
        setClashOpponent(null);
        setExhibition(mode);
      } else if (mode === "quick" || mode === "challenges") {
        setExhibition(null);
        setLobbyTab(mode);
        if (mode === "quick") setAutoStart((n) => n + 1);
        selectTab("clash");
      } else {
        selectTab(mode);
      }
    },
    [selectTab]
  );
  const navItems: GameNavItem[] = visibleTabs.map((t) => ({
    id: t.id,
    label: t.label,
    shortLabel: t.shortLabel,
    icon: t.icon,
    badge:
      t.badge?.({
        cards: cards.length,
        listings: listingCount,
        packs: initialCustomPacks.length + 1,
        dailyWinAvailable: !clashStats.dailyWinClaimed,
        hasEarlyAccess,
        battlePassReady,
      }) ?? null,
    urgent: t.id === "home" && !clashStats.dailyWinClaimed,
  }));

  return (
    <ToastProvider>
    <div ref={rootRef} className="game-hub space-y-3 pb-4 sm:space-y-5 sm:pb-8">
      {/* The HUD: one row on a phone (level, rank and XP on the left, wallet on the right); your stats open when you tap the level bar. */}
      <header className="relative overflow-hidden rounded-2xl border border-zinc-200/90 bg-gradient-to-br from-zinc-900 via-zinc-950 to-black p-2.5 text-white shadow-lg dark:border-zinc-800 sm:rounded-3xl sm:p-5 lg:flex lg:flex-wrap lg:items-center lg:gap-x-6 lg:gap-y-3 lg:p-6">
        <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-amber-500/15 blur-2xl" />

        <div className="relative flex items-center gap-2 lg:contents">
          <button
            type="button"
            onClick={() => setHudOpen((open) => !open)}
            aria-expanded={hudOpen}
            aria-controls="gx-hud-details"
            aria-label={`Drift level ${drift.level}, ${progress.rankTitle}. ${hudOpen ? "Hide" : "Show"} your stats`}
            className="gx-tap flex min-h-12 min-w-0 flex-1 items-center gap-2.5 rounded-xl text-left sm:pointer-events-none lg:order-1 lg:w-[22rem] lg:flex-none"
          >
            <span className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-gradient-to-br from-emerald-300 via-emerald-400 to-cyan-500 text-black shadow-md shadow-emerald-500/20">
              <span className="text-[9px] font-black uppercase leading-none opacity-80">Drift</span>
              <span className="text-base font-black leading-tight">{drift.level}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-black uppercase tracking-wide text-amber-400">
                {progress.rankIcon} {progress.rankTitle}
              </span>
              {/* Drift XP comes first: earned from playing games (margin of wins, clean sweeps, challenges, campaign rounds) */}
              <span className="mt-1 flex items-center gap-2" role="img" aria-label={`Drift level ${drift.level}, ${drift.intoLevel} of ${drift.forLevel} XP`}>
                <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <span
                    className="gx-grow block h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400 transition-[width] duration-700"
                    style={{ width: `${drift.progressPct}%` }}
                  />
                </span>
                <span className="shrink-0 text-[11px] font-bold tabular-nums text-emerald-300">
                  {drift.intoLevel.toLocaleString()}/{drift.forLevel.toLocaleString()} XP
                </span>
              </span>
            </span>
            <span aria-hidden className={`shrink-0 text-lg text-zinc-500 transition-transform sm:hidden ${hudOpen ? "rotate-180" : ""}`}>
              ⌄
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-1.5 lg:order-3">
            <button
              type="button"
              onClick={() => selectTab("p-credits")}
              aria-label={`${pCredits.toLocaleString()} P-Credits. Open the P-Credits shop`}
              className="gx-tap inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-2.5 text-left transition-colors hover:bg-amber-500/25"
            >
              <span aria-hidden className="text-sm">🪙</span>
              <span className="text-sm font-black tabular-nums text-white">{pCredits.toLocaleString()}</span>
              <span aria-hidden className="rounded bg-amber-500 px-1.5 text-xs font-black text-black">+</span>
            </button>
            <button
              type="button"
              onClick={() => selectTab("store")}
              aria-label={`${packCredits} pack credits. Open the Pack Store`}
              className="gx-tap inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800/90 px-2.5 text-left transition-colors hover:border-amber-500/50 hover:bg-zinc-800"
            >
              <span aria-hidden className="text-sm">🎟️</span>
              <span className="text-sm font-black tabular-nums text-white">{packCredits}</span>
              <span className="hidden rounded bg-amber-500 px-1.5 py-0.5 text-[11px] font-black uppercase text-black sm:inline">Packs</span>
            </button>
          </div>
        </div>

        {/* This month's Battle Pass: progress and the next reward. Tapping it opens the Battle Pass tab. */}
        {battlePassStripShown && battlePass && (
          <div className="lg:order-4 lg:basis-full">
            <BattlePassStrip
              view={battlePass.enabled ? battlePass : { ...battlePass, readyCount: 0 }}
              onOpen={() => selectTab("battle-pass")}
              gift={{ view: xpGift, xp: clashStats.gameXp, onClaimed: claimXpGift }}
            />
          </div>
        )}

        {/* Your stats: cards by rarity, power, wins. Folded away on a phone until the level bar is tapped. */}
        <div
          id="gx-hud-details"
          className={`relative ${hudOpen ? "mt-2.5 flex" : "hidden sm:mt-3 sm:flex"} gx-fade-up items-center justify-between gap-2 overflow-x-auto border-t border-zinc-800/90 pt-2.5 text-[11px] no-scrollbar lg:order-2 lg:mt-0 lg:min-w-0 lg:flex-1 lg:justify-center lg:gap-4 lg:border-t-0 lg:pt-0 lg:text-xs`}
        >
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="rounded-md bg-zinc-800 px-2 py-1 font-extrabold text-zinc-200">⚡ {progress.totalPower.toLocaleString()}</span>
            <span className="rounded-md bg-fuchsia-500/20 px-2 py-1 font-extrabold text-fuchsia-300">💎 {progress.tierCounts.mythic}</span>
            <span className="rounded-md bg-amber-500/20 px-2 py-1 font-extrabold text-amber-300">👑 {progress.tierCounts.legend}</span>
            <span className="rounded-md bg-yellow-500/20 px-2 py-1 font-extrabold text-yellow-300">🥇 {progress.tierCounts.gold}</span>
            <span className="rounded-md bg-zinc-800 px-2 py-1 font-bold text-zinc-300">🥈 {progress.tierCounts.silver}</span>
            <span className="rounded-md bg-orange-950/80 px-2 py-1 font-bold text-orange-300">🥉 {progress.tierCounts.bronze}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 rounded-md bg-zinc-900 px-2 py-1 font-bold text-zinc-300">
            <span>
              ⚔️ <strong className="text-emerald-400">{clashStats.wins}W</strong>/{clashStats.losses}L
            </span>
            {clashStats.streak > 0 && <span className="text-amber-400">🔥{clashStats.streak}</span>}
          </div>
        </div>

        {/* Game navigation for tablets and desktop. On phones the same sections are the bar fixed above the main tabs. */}
        <nav
          aria-label="DriftClash game navigation"
          style={{ gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))` }}
          className="mt-3 hidden gap-1.5 rounded-2xl bg-zinc-900/90 p-1.5 md:grid lg:order-5 lg:mt-0 lg:basis-full"
        >
          {visibleTabs.map((t) => {
            const active = navActive === t.id;
            const badgeText = t.badge?.({
              cards: cards.length,
              listings: listingCount,
              packs: initialCustomPacks.length + 1,
              dailyWinAvailable: !clashStats.dailyWinClaimed,
              hasEarlyAccess,
              battlePassReady,
            });
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => selectTab(t.id)}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1.5 text-[11px] font-black transition-all md:min-h-14 lg:min-h-11 lg:flex-row lg:gap-1.5 lg:px-2 lg:text-xs ${
                  active
                    ? "bg-amber-500 text-black shadow-sm"
                    : "text-zinc-300 hover:bg-zinc-800 hover:text-white"
                }`}
              >
                <span aria-hidden>{t.icon}</span>
                <span className="flex items-center gap-1">
                <span className="whitespace-nowrap">{t.label}</span>
                {badgeText && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ${
                      active
                        ? "bg-black/20 text-black"
                        : t.id === "home" && !clashStats.dailyWinClaimed
                          ? "bg-emerald-500 text-black"
                          : "bg-zinc-800 text-zinc-300"
                    }`}
                  >
                    {badgeText}
                  </span>
                )}
                </span>
              </button>
            );
          })}
        </nav>

      </header>

      <GameBottomNav items={navItems} active={navActive} onSelect={(id) => selectTab(id as TcgTab)} />

      {checkoutConfirmed && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 sm:text-sm"
        >
          Your P-Credits purchase was confirmed and added to your shared balance! A confirmation email has been sent to you.
        </div>
      )}

      {/* Active Tab Content: a short fade-up when the section changes */}
      <div key={view} className="gx-tab-enter space-y-3 sm:space-y-5">
      {/* Campaign draws its own back button, so Withdraw can sit on the same row. */}
      {view === "clash" && (
        <button
          type="button"
          onClick={() => selectTab("play")}
          className="gx-tap inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3 text-xs font-black uppercase tracking-wider text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <span aria-hidden>←</span> Play
        </button>
      )}

      {view === "play" && allowRush && (
        <a href="/cards?tab=drift-rush" className="mb-3 flex items-center justify-between rounded-2xl border border-orange-400 bg-zinc-950 p-4 text-white">
          <span><strong className="block text-xl font-black italic text-orange-400">DRIFT RUSH</strong>Three corners · Bank or link</span>
          <span className="text-xs font-bold uppercase">Private test →</span>
        </a>
      )}
      {view === "play" && allowRush && (
        <a href="/cards?tab=smoke-show" className="mb-3 flex items-center justify-between rounded-2xl border border-red-400 bg-zinc-950 p-4 text-white">
          <span><strong className="block text-xl font-black italic text-red-400">SMOKE SHOW</strong>Push your luck · Bank before you spin</span>
          <span className="text-xs font-bold uppercase">Private test →</span>
        </a>
      )}
      {/* The Play page: every game mode in one place. */}
      {view === "play" && (
        <PlayHub
          showKnockout={Boolean(knockoutSlot)}
          season={hasEarlyAccess ? clashStats.season : undefined}
          weeklyMake={hasEarlyAccess ? weeklyMake : undefined}
          onSelect={openPlayMode}
          wins={clashStats.wins}
          losses={clashStats.losses}
          streak={clashStats.streak}
          dailyWinAvailable={!clashStats.dailyWinClaimed}
          liveChallenges={initialChallenges.filter((c) => !initialCompletedChallengeIds.includes(c.id)).length}
        />
      )}

      {/* The game's landing page: a Play button to the Play page, then live challenges, packs and rare cards.
          Tandem Clash itself ("clash") shows the arena on its own, with a way back to Play. */}
      {(view === "home" || view === "clash") && (
        <TcgHome
          showShowcase={view === "home"}
          challenges={initialChallenges}
          completedIds={initialCompletedChallengeIds}
          packs={initialCustomPacks}
          standardPackPrice={initialStandardPackPrice}
          standardPackSalePrice={initialStandardPackSalePrice}
          standardPackEnabled={initialStandardPackEnabled}
          rareCards={initialRareCards}
          comingSoon={initialComingSoon}
          packCredits={packCredits}
          cards={cards}
          garageCars={garageCars}
          onOpenGarage={openGarage}
          onOpenChallenges={() => openPlayMode("challenges")}
          onOpenRush={() => openPlayMode("rush")}
          dailyGiftTaken={initialDailyGiftTaken}
          rushTop={initialRushTop}
          onGiftCards={(gifted) => setCards((prev) => [...gifted, ...prev.filter((c) => !gifted.some((g) => g.id === c.id))])}
          onGiftPCredits={setPCredits}
          onOpenStore={(packId) => {
            selectTab("store");
            // After selectTab, which clears it, so the tapped pack wins.
            setStorePackId(packId ?? null);
          }}
          onOpenAlbum={(packId) => {
            selectTab("album");
            // After selectTab, which clears it, so the tapped pack wins.
            setAlbumPackId(packId ?? null);
          }}
        >
          {view === "home" ? (
            /* The free gift lives in the Battle Pass strip as a dial. It only shows here when that strip isn't on screen. */
            !battlePassStripShown ? <XpGiftCard view={xpGift} xp={clashStats.gameXp} onClaimed={claimXpGift} /> : null
          ) : !clashOpponent ? (
            opponentFailed ? (
              <div role="alert" className="space-y-3 rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-center">
                <p className="text-sm font-bold text-rose-700 dark:text-rose-300">Could not find a rival. Try again.</p>
                <button
                  type="button"
                  onClick={() => setOpponentFailed(false)}
                  className="gx-tap inline-flex min-h-11 items-center justify-center rounded-xl bg-amber-500 px-5 text-sm font-black text-black hover:bg-amber-400"
                >
                  Try again
                </button>
              </div>
            ) : (
              <TabSkeleton label="Finding a rival" />
            )
          ) : (
            exhibition === "weekly" && eventCards.filter(c => carAbility(c)).length < 3 ? (
              <div className="rounded-xl border border-amber-400/30 p-4 text-sm">
                <strong>{weeklyMake} Week</strong>
                <p>You have {eventCards.filter(c => carAbility(c)).length} of 3 healthy cars for this event.</p>
                <button type="button" className="min-h-11 font-bold text-amber-500" onClick={() => openPlayMode("practice")}>Practice with any cars →</button>
              </div>
            ) : <DriftClashArena
              key={exhibition ?? "standard"}
              campaign={exhibition && hasEarlyAccess ? {
                heading: exhibition === "weekly" ? weeklyMake + " Week" : "Test Session",
                roundLabel: "Exhibition",
                opponent: exhibition === "practice" ? {...clashOpponent, aiSkill: 0.18} : clashOpponent,
                onResult: () => {}, continueDisabled: false, continueLabel: "Back to Play",
                onExit: () => selectTab("play"), onContinue: () => selectTab("play"),
              } : undefined}
              cards={eventCards}
              initialOpponent={clashOpponent}
              initialStats={clashStats}
              hasEarlyAccess={hasEarlyAccess}
              isAdmin={isAdmin}
              userId={userId}
              pCredits={pCredits}
              onPCreditsChange={setPCredits}
              onStatsChange={setClashStats}
              onCardsChange={setCards}
              onOpenStoreTab={() => selectTab("store")}
              lobbyTab={lobbyTab}
              onLobbyTabChange={setLobbyTab}
              autoStart={autoStart}
              onLeave={() => selectTab("play")}
            />
          )}
        </TcgHome>
      )}


      {view === "campaign" && <CampaignTab
          isAdmin={isAdmin}
          onBack={() => selectTab("play")}
          onGameXp={(total) => setClashStats((prev) => ({ ...prev, gameXp: total }))}
          cards={cards}
          pCredits={pCredits}
          onPCreditsChange={setPCredits}
          onKitUsed={(kitId) => setCards((prev) => prev.filter((c) => c.id !== kitId))}
          onOpenPCreditsTab={() => selectTab("p-credits")}
          onCardsWorn={(worn) => {
            const byId = new Map(worn.map((c) => [c.id, c]));
            setCards((prev) => prev.map((c) => byId.get(c.id) ?? c));
          }}
        />}

      {view === "tandem" && <TandemGame key={userId} knockoutSlot={knockoutSlot} cards={cards} userId={userId} onBack={() => selectTab("play")} />}

      {view === "duel" && (
        <StatDuelGame
          onBack={() => selectTab("play")}
          onGameXp={(total) => setClashStats((prev) => ({ ...prev, gameXp: total }))}
        />
      )}

      {view === "rush" && (
        <PitLaneRush
          userId={userId}
          cards={cards}
          pCredits={pCredits}
          onPCreditsChange={setPCredits}
          onBack={() => selectTab("play")}
          onGameXp={(total) => setClashStats((prev) => ({ ...prev, gameXp: total }))}
          onCardsUpdated={(updated, removedIds = []) => {
            const byId = new Map(updated.map((c) => [c.id, c]));
            const gone = new Set(removedIds);
            setCards((prev) => prev.filter((c) => !gone.has(c.id)).map((c) => byId.get(c.id) ?? c));
          }}
        />
      )}

      {view === "drift-pro" && <DriftPro key={userId} userId={userId} onBack={() => selectTab("play")} />}

      {view === "drift" && (
        <DriftRun
          userId={userId}
          cards={cards}
          pCredits={pCredits}
          onPCreditsChange={setPCredits}
          onBack={() => selectTab("play")}
          onGameXp={(total) => setClashStats((prev) => ({ ...prev, gameXp: total }))}
          onCardsUpdated={(updated, removedIds = []) => {
            const byId = new Map(updated.map((c) => [c.id, c]));
            const gone = new Set(removedIds);
            setCards((prev) => prev.filter((c) => !gone.has(c.id)).map((c) => byId.get(c.id) ?? c));
          }}
        />
      )}

      {tab === "collection" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:gap-4 lg:grid-cols-2 lg:items-stretch">
            <AlbumLinkCard cards={cards} onOpenAlbum={() => selectTab("album")} />
            <AceCardsShowcase
              cards={cards}
              aceCardIds={aceCardIds}
              onChange={setAceCardIds}
              suppressPrompt={reveal.length > 0}
            />
          </div>
          <CardCollection
            initialCards={cards}
            credits={packCredits}
            pCredits={pCredits}
            canDelete={isOwner}
            standardPackEnabled={initialStandardPackEnabled}
            onCardsChange={setCards}
            onPCreditsChange={setPCredits}
            onListingCreated={(newListing) => {
              setListings((prev) => prev && [
                newListing,
                ...prev.filter(
                  (l) => l.id !== newListing.id && l.cardId !== newListing.cardId
                ),
              ]);
            }}
            onListingRemoved={(cardId) => {
              setListings((prev) => prev && prev.filter((l) => l.cardId !== cardId));
            }}
          />
        </div>
      )}

      {tab === "shop" && (
        <ShopHub
          pCredits={pCredits}
          packCredits={packCredits}
          packsOnSale={initialCustomPacks.length + (initialStandardPackEnabled ? 1 : 0)}
          onOpenPacks={() => selectTab("store")}
          onOpenPCredits={() => selectTab("p-credits")}
        />
      )}

      {tab === "store" && (
        <TcgPackStore
          userId={userId}
          collection={cards}
          onTryCar={() => openPlayMode("quick")}
          pCredits={pCredits}
          packCredits={packCredits}
          standardPackPrice={initialStandardPackPrice}
          standardPackSalePrice={initialStandardPackSalePrice}
          standardAllowsCardCredits={initialStandardAllowsCardCredits}
          standardPackEnabled={initialStandardPackEnabled}
          customPacks={initialCustomPacks}
          initialPackId={storePackId}
          isAdmin={isOwner}
          showWalletBar={!gameOnly}
          onBalancesChange={({ pCredits: nextP, packCredits: nextPack }) => {
            setPCredits(nextP);
            setPackCredits(nextPack);
          }}
          onCustomCardsPulled={(pulledCards, nextPCredits) => {
            setPCredits(nextPCredits);
            setCards((prev) => [...pulledCards, ...prev]);
          }}
          onOpenPCreditsTab={() => selectTab("p-credits")}
          onOpenCollectionTab={() => selectTab("collection")}
          onCardsSold={(soldIds, nextPCredits) => {
            setPCredits(nextPCredits);
            setCards((prev) => prev.filter((c) => !soldIds.includes(c.id)));
            // A sold card can't stay listed.
            setListings((prev) => prev && prev.filter((l) => !soldIds.includes(l.cardId)));
          }}
        />
      )}

      {tab === "marketplace" && (
        <TcgMarketplace
          userId={userId}
          pCredits={pCredits}
          listings={listings}
          onListingsChange={setListings}
          onCardPurchased={(boughtCard, nextPCredits) => {
            setPCredits(nextPCredits);
            setCards((prev) => [
              boughtCard,
              ...prev.filter((c) => c.id !== boughtCard.id),
            ]);
          }}
          onCardUnlisted={(cardId, updatedCard) => {
            setCards((prev) =>
              prev.map((c) =>
                c.id === cardId
                  ? updatedCard ?? {
                      ...c,
                      listingId: undefined,
                      listedPrice: undefined,
                    }
                  : c
              )
            );
          }}
          onOpenPCreditsTab={() => selectTab("p-credits")}
          myCards={cards}
          onTradeCompleted={({ gaveCardId, receivedCards, pCredits: nextPCredits, fromName }) => {
            setPCredits(nextPCredits);
            setReveal(receivedCards.map((card) => ({ card, fromName, kind: "trade" as const, at: Date.now() })));
            setCards((prev) => {
              const receivedIds = new Set(receivedCards.map((c) => c.id));
              return [...receivedCards, ...prev.filter((c) => c.id !== gaveCardId && !receivedIds.has(c.id))];
            });
          }}
        />
      )}

      {tab === "p-credits" && (
        <TcgPCreditsShop
          pCredits={pCredits}
          bundles={initialPCreditBundles}
          isAdmin={isOwner}
          onPCreditsChange={setPCredits}
          onOpenStoreTab={() => selectTab("store")}
          onOpenMarketplaceTab={() => selectTab("marketplace")}
          onOpenCollectionTab={() => selectTab("collection")}
        />
      )}

      {tab === "album" && <AlbumTab initialPackId={albumPackId} cards={cards} />}

      {tab === "garage" && gameOnly && (
        <GarageTab userId={userId} cars={garageCars} onCarsChange={setGarageCars} initialView={garageStart ?? undefined} />
      )}

      {tab === "battle-pass" && battlePassOpen && (
        <BattlePassTab
          isAdmin={isAdmin}
          initialView={battlePass}
          onBalances={({ pCredits: nextP, packCredits: nextPack }) => {
            setPCredits(nextP);
            setPackCredits(nextPack);
          }}
          onViewChange={handleBattlePassView}
        />
      )}

      {tab === "leaderboard" && (
        leaderboard === null ? (
          <TabSkeleton label="Loading the Hall of Fame" />
        ) : (
          <DriftClashLeaderboard entries={leaderboard} currentUserId={userId} />
        )
      )}
      </div>
    </div>

    {reveal.length > 0 && (
      <ReceivedCardsReveal
        items={reveal}
        onDone={() => {
          const ids = reveal.map((r) => r.card.id);
          setReveal([]);
          // Remembered on the server, so this reveal doesn't play for these cards again (on any device).
          void acknowledgeReceivedCards(ids).catch(() => {});
        }}
      />
    )}
    </ToastProvider>
  );
}
