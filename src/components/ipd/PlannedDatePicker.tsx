import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { istDateStr } from "@/lib/datetime";

/** Parse a `yyyy-MM-dd` business date into a local Date (no timezone drift). */
export const parseDateStr = (s?: string): Date | undefined => {
  if (!s) return undefined;
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const dt = new Date(y, m - 1, d);
  return isNaN(dt.getTime()) ? undefined : dt;
};

const toDateStr = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `27 Aug 2026` — the display format used across the surgical module. */
export const formatPlannedDate = (s?: string): string => {
  const d = parseDateStr(s);
  return d ? `${String(d.getDate()).padStart(2, "0")} ${MONTHS[d.getMonth()]} ${d.getFullYear()}` : "Select date";
};

interface Props {
  value: string; // yyyy-MM-dd
  onChange: (v: string) => void;
  className?: string;
  /** Allow past dates (e.g. editing a historical case). Defaults to false. */
  allowPast?: boolean;
}

export function PlannedDatePicker({ value, onChange, className, allowPast }: Props) {
  const [open, setOpen] = useState(false);
  const today = useMemo(() => parseDateStr(istDateStr())!, []);
  const tomorrow = useMemo(() => new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1), [today]);
  const selected = parseDateStr(value);

  const pick = (d: Date) => {
    onChange(toDateStr(d));
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn("w-full justify-start text-left font-normal", !selected && "text-muted-foreground", className)}
        >
          <CalendarIcon className="h-4 w-4 mr-2 opacity-70" />
          {formatPlannedDate(value)}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <div className="flex items-center gap-2 p-2 border-b border-border">
          <Button type="button" size="sm" variant="secondary" className="h-7 text-xs" onClick={() => pick(today)}>
            Today
          </Button>
          <Button type="button" size="sm" variant="secondary" className="h-7 text-xs" onClick={() => pick(tomorrow)}>
            Tomorrow
          </Button>
        </div>
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected || today}
          onSelect={(d) => d && pick(d)}
          disabled={allowPast ? undefined : { before: today }}
          captionLayout="dropdown-buttons"
          fromYear={today.getFullYear() - (allowPast ? 5 : 0)}
          toYear={today.getFullYear() + 3}
          initialFocus
          className={cn("p-3 pointer-events-auto")}
        />
      </PopoverContent>
    </Popover>
  );
}
