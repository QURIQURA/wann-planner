import type { useChildcareSync } from "@/lib/use-childcare-sync";
import { carerName } from "@/lib/carer-names";
import { shiftsOnDate, type CareCarer } from "@/lib/hyatt-shifts";
import { careOnDate, shortHourRange } from "@/lib/month-schedule";

/** Same colours as the Daily timeline. */
const CARE_COLORS: Record<Exclude<CareCarer, "Unassigned">, string> = {
  Youn: "#E9B46A",
  Lach: "#79ACD0",
  Childcare: "#A6B99A",
  Shared: "#C9B4D9",
};
const HYATT_COLOR = "#3070C7";

/**
 * Childcare blocks and Hyatt shifts of one day, for the Month grid and the
 * Dashboard Weekly View. The parent calls useChildcareSync() once and passes it in.
 */
export function CareShiftChips({
  date,
  care,
}: {
  date: string;
  care: ReturnType<typeof useChildcareSync>;
}) {
  if (!care.ready) return null;
  const shifts = shiftsOnDate(date, care.workWeeklyOn(date), care.workOverrides);
  const chips = [
    ...careOnDate(date, care.weeklyOn(date), care.overrides, shifts).map((c) => ({
      key: `care-${c.start}`,
      label: `${carerName(c.carer, care.carerNames)} ${shortHourRange(c.start, c.end)}`,
      background: CARE_COLORS[c.carer as Exclude<CareCarer, "Unassigned">],
      className: "text-slate-800",
    })),
    ...shifts.map((s) => ({
      key: `hyatt-${s.start}`,
      label: `Hyatt ${shortHourRange(s.start, s.end)}`,
      background: HYATT_COLOR,
      className: "text-white",
    })),
  ];
  return (
    <>
      {chips.map((it) => (
        <span
          key={it.key}
          title={it.label}
          className={`text-[9px] px-0.5 sm:px-1 leading-tight break-words sm:truncate ${it.className}`}
          style={{ background: it.background }}
        >
          {it.label}
        </span>
      ))}
    </>
  );
}
