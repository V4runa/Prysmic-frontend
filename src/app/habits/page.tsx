"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import GlassPanel from "../components/GlassPanel";
import PageTransition from "../components/PageTransition";
import { apiFetch } from "../hooks/useApi";
import { habitIconMap, IconKey } from "../components/habitIcons";
import { getHabitColor } from "../lib/habitColors";
import { logicalToday } from "../lib/date";
import { useLogicalToday } from "../hooks/usePreferences";
import { calendarQueryKey } from "../hooks/useCalendar";
import { failedHabitCheck, habitCheckPath, habitIdForCheck } from "../lib/habitCheck";
import { tactile, tactileSubtle } from "../lib/motion";
import Sparkles from "../components/Sparkles";
import { motion, AnimatePresence } from "framer-motion";
import { CheckCircle2, Flame } from "lucide-react";

const iconMap = habitIconMap;

interface Habit {
  id: number;
  name: string;
  description?: string;
  color?: string;
  icon?: IconKey;
  checks?: { date: string }[];
  checkedToday: boolean;
  currentStreak: number;
  longestStreak: number;
  createdAt: string;
}

const habitsQueryKey = ["habits"] as const;

export default function HabitsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const today = useLogicalToday();
  const seenDay = useRef<string | null>(null);
  const {
    data: habits = [],
    isError,
    isLoading,
  } = useQuery({
    queryKey: habitsQueryKey,
    queryFn: () => apiFetch<Habit[]>(`/habits?today=${today}`),
  });
  const [error, setError] = useState("");
  const [animatingId, setAnimatingId] = useState<number | null>(null);
  const [checkingId, setCheckingId] = useState<number | null>(null);
  const [failedId, setFailedId] = useState<number | null>(null);
  const failRef = useRef<HTMLParagraphElement | null>(null);
  const lastCheckDate = useRef<string>(today);

  useEffect(() => {
    if (failedId == null) return;
    failRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [failedId, error]);

  useEffect(() => {
    setError(isError ? "Failed to load habits" : "");
  }, [isError]);

  useEffect(() => {
    if (seenDay.current === null) {
      seenDay.current = today;
      return;
    }
    if (seenDay.current === today) return;
    seenDay.current = today;
    lastCheckDate.current = today;
    queryClient.invalidateQueries({ queryKey: habitsQueryKey });
  }, [today, queryClient]);

  // Auto-refresh when the logical day rolls over.
  useEffect(() => {
    const interval = setInterval(() => {
      const today = logicalToday();
      if (lastCheckDate.current !== today) {
        lastCheckDate.current = today;
        queryClient.invalidateQueries({ queryKey: habitsQueryKey });
      }
    }, 60000);

    return () => clearInterval(interval);
  }, [queryClient]);

  // From the grid, completing a habit is intentionally one-way: tapping an
  // already-completed habit never un-checks it (that would silently break a
  // streak). Undo lives in the habit detail view behind a confirmation.
  const handleComplete = async (habitId: number) => {
    const id = habitIdForCheck(habitId);
    const path = habitCheckPath(id);
    if (id == null || !path || checkingId != null) return;
    const previous = queryClient.getQueryData<Habit[]>(habitsQueryKey);
    const previousState = previous?.find((h) => h.id === id);
    if (!previousState || previousState.checkedToday) return;

    // Optimistically reflect completion. We only flip `checkedToday` (and don't
    // guess the new streak count) so the displayed number is never wrong — the
    // accurate streak comes back from the server response below.
    queryClient.setQueryData<Habit[]>(habitsQueryKey, (prev) =>
      (prev ?? []).map((h) =>
        h.id === id ? { ...h, checkedToday: true } : h
      )
    );
    setAnimatingId(id);
    setCheckingId(id);
    setError("");
    setFailedId(null);
    setTimeout(() => setAnimatingId(null), 1400);

    try {
      // The check endpoint returns the fully updated habit (with accurate
      // streaks), so no follow-up GET is needed.
      const updatedHabit = await apiFetch<Habit>(path, {
        method: "POST",
        body: JSON.stringify({ date: logicalToday() }),
      });
      queryClient.setQueryData<Habit[]>(habitsQueryKey, (prev) =>
        (prev ?? []).map((h) => (h.id === id ? updatedHabit : h))
      );
      // Keep the calendar in sync: it reads a separate cached feed, so without
      // this the completion wouldn't appear on the grid until the cache expired.
      queryClient.invalidateQueries({ queryKey: calendarQueryKey });
    } catch {
      const failed = failedHabitCheck(previousState);
      queryClient.setQueryData<Habit[]>(habitsQueryKey, (prev) =>
        (prev ?? []).map((h) => (h.id === id ? failed.state : h))
      );
      setError(failed.message);
      setFailedId(id);
      setAnimatingId(null);
    } finally {
      setCheckingId(null);
    }
  };

  const cardVariants = {
    hidden: { opacity: 0 },
    visible: (i: number) => ({
      opacity: 1,
      transition: { delay: i * 0.04, duration: 0.2 },
    }),
  };

  return (
    <PageTransition>
      <div data-app-route="/habits" className="w-full app-page-h flex flex-col items-center px-3 sm:px-6 md:px-10 xl:px-12 2xl:px-20 pt-3 sm:pt-4 pb-3 sm:pb-4 gap-4 sm:gap-6">
      <GlassPanel className="app-workspace flex h-full min-h-0 flex-col gap-4 sm:gap-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <h2 className="text-slate-100 text-2xl sm:text-3xl font-bold tracking-wide">Your Habits</h2>
            <p className="text-slate-400 text-sm sm:text-base">Personal commitments you can check in on.</p>
          </div>
          <motion.button
            {...tactile}
            data-tour="contracts-create"
            onClick={() => router.push("/habits/new")}
            className="shrink-0 self-start sm:self-center px-3 sm:px-4 py-2 text-cyan-300 border border-cyan-400/30 hover:bg-cyan-400/10 hover:shadow-[0_0_18px_rgba(103,232,249,0.25)] rounded-md text-sm sm:text-base transition-shadow"
          >
            + New Habit
          </motion.button>
        </div>

        {error && failedId == null && <p className="text-red-400 text-sm">{error}</p>}

        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto app-scroll p-1">
            {isLoading && habits.length === 0 ? (
              <div className="wide-grid-contracts grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-32 rounded-2xl bg-white/5 border border-white/10 animate-pulse"
                  />
                ))}
              </div>
            ) : (
            <AnimatePresence mode="wait">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                data-tour={habits.length > 0 ? "contracts-list" : undefined}
                className="wide-grid-contracts grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3"
              >
                {habits.length === 0 ? (
                  <p data-tour-keep="" data-tour-quiet="" className="col-span-full px-2 py-8 text-center text-slate-400">
                    No habits yet. A small promise is enough to begin.
                  </p>
                ) : null}
                {habits.map((habit, i) => {
                const iconKey: IconKey = habit.icon && iconMap[habit.icon] ? habit.icon : "star";
                const IconComponent = iconMap[iconKey];
                const isTodayChecked = habit.checkedToday;
                const c = getHabitColor(habit.color);
                const animating = animatingId === habit.id;

                return (
                  <motion.div
                    key={habit.id}
                    custom={i}
                    variants={cardVariants}
                    initial="hidden"
                    animate="visible"
                    className={`glass-sheen group relative overflow-hidden rounded-2xl border backdrop-blur-md ${
                      isTodayChecked ? c.cardChecked : c.cardIdle
                    }`}
                  >
                    <Link
                      href={`/habits/${habit.id}`}
                      className="relative z-10 flex flex-col gap-3 p-4 sm:p-5"
                    >
                    {/* 🎆 Completion Burst */}
                    {animating && (
                      <>
                        <Sparkles color={c.spark} />
                        <motion.div
                          className={`absolute inset-0 ${c.burstGlow} blur-2xl rounded-2xl z-0`}
                          initial={{ opacity: 0.6, scale: 0.9 }}
                          animate={{ opacity: 0, scale: 1.7 }}
                          transition={{ duration: 1, ease: "easeOut" }}
                        />
                        <motion.div
                          className={`absolute inset-0 border-2 ${c.burstRing} rounded-2xl z-0`}
                          initial={{ opacity: 0.5, scale: 0.8 }}
                          animate={{ opacity: 0, scale: 1.3 }}
                          transition={{ duration: 1.1, ease: "easeOut" }}
                        />
                      </>
                    )}

                    {/* Main Card Content */}
                    <div className="relative z-10 flex items-center gap-3 pr-12">
                      {IconComponent && (
                        <motion.span
                          animate={animating ? { scale: [1, 1.35, 1], rotate: [0, -8, 8, 0] } : {}}
                          transition={{ duration: 0.7 }}
                        >
                          <IconComponent
                            className={`h-4 w-4 sm:h-5 sm:w-5 ${
                              isTodayChecked ? c.iconMuted : c.icon
                            }`}
                          />
                        </motion.span>
                      )}
                      <h3
                        className={`text-base sm:text-lg font-semibold ${
                          isTodayChecked ? "text-slate-400/70 line-through" : "text-slate-100"
                        } truncate`}
                      >
                        {habit.name}
                      </h3>
                    </div>

                    {habit.description && (
                      <p
                        className={`text-xs sm:text-sm line-clamp-3 z-10 ${
                          isTodayChecked ? "text-slate-400/40" : "text-slate-400"
                        }`}
                      >
                        {habit.description}
                      </p>
                    )}

                    {/* Streak Badge */}
                    {habit.currentStreak > 0 && (
                      <div className="flex items-center gap-1 z-10 relative mt-auto">
                        <motion.span
                          animate={animating ? { scale: [1, 1.4, 1] } : {}}
                          transition={{ duration: 0.6 }}
                        >
                          <Flame className={`h-3 w-3 sm:h-4 sm:w-4 ${c.flame}`} />
                        </motion.span>
                        <span className={`text-xs sm:text-sm font-medium ${c.streakText}`}>
                          {habit.currentStreak} day{habit.currentStreak !== 1 ? "s" : ""}
                        </span>
                      </div>
                    )}
                    </Link>

                    {/* Check control sits outside the link so one press does not also open the habit. */}
                    {isTodayChecked ? (
                      // Completed: a non-destructive badge. Tapping it falls
                      // through to the card click, which opens the detail view
                      // where the day can be undone (behind a confirm).
                      <div
                        className="absolute top-2 right-2 z-20 pointer-events-none"
                        title="Completed today — open to undo"
                      >
                        <motion.span
                          initial={{ scale: 0.6, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                          transition={{ type: "spring", stiffness: 500, damping: 14 }}
                          className="inline-flex"
                        >
                          <CheckCircle2 className={`h-5 w-5 sm:h-6 sm:w-6 ${c.icon}`} />
                        </motion.span>
                      </div>
                    ) : (
                      <div className="absolute top-1.5 right-1.5 z-20">
                        <motion.button
                          type="button"
                          {...tactileSubtle}
                          title="Mark as complete"
                          aria-label="Mark as complete"
                          disabled={checkingId != null || habitIdForCheck(habit.id) == null}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleComplete(habit.id);
                          }}
                          className="flex h-11 w-11 items-center justify-center rounded-full disabled:opacity-50"
                        >
                          <span
                            className={`flex h-7 w-7 items-center justify-center rounded-full border ${c.checkBorder} bg-white/10 ${c.checkHover}`}
                          >
                            <CheckCircle2 className={`h-4 w-4 ${c.icon}`} />
                          </span>
                        </motion.button>
                      </div>
                    )}
                    {failedId === habit.id && error && (
                      <p ref={failRef} className="relative z-10 px-4 pb-3 text-sm text-red-400" role="status">
                        {error}
                      </p>
                    )}
                  </motion.div>
                );
              })}
              </motion.div>
            </AnimatePresence>
            )}
          </div>
        </div>

      </GlassPanel>
      </div>
    </PageTransition>
  );
}
