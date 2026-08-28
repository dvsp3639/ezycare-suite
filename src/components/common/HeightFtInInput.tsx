/**
 * India-friendly height input: feet + inches on screen, centimeters stored
 * internally (the `value`/`onChange` contract stays in cm so BMI, reports and
 * clinical calculations are unchanged).
 */
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { ftInToCm, cmToFtIn } from "@/lib/utils";

const clamp = (raw: string, max: number): string => {
  const digits = raw.replace(/[^0-9]/g, "").slice(0, 2);
  if (digits === "") return "";
  const n = Number(digits);
  return n > max ? String(max) : digits;
};

export function HeightFtInInput({
  value,
  onChange,
  disabled,
}: {
  /** Height in cm (string, may be ""). */
  value: string;
  onChange: (cm: string) => void;
  disabled?: boolean;
}) {
  const [ft, setFt] = useState("");
  const [inches, setInches] = useState("");

  // Sync from the external cm value (e.g. when loading existing vitals).
  useEffect(() => {
    const [f, i] = cmToFtIn(value);
    // Only overwrite when the external value disagrees with the local typing.
    if (value === "" && ft === "" && inches === "") return;
    if (ftInToCm(f, i) !== (value || "")) {
      setFt(f);
      setInches(i);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const update = (nextFt: string, nextIn: string) => {
    setFt(nextFt);
    setInches(nextIn);
    onChange(ftInToCm(nextFt, nextIn));
  };

  return (
    <div className="flex items-center gap-1.5">
      <Input
        value={ft}
        onChange={(e) => update(clamp(e.target.value, 8), inches)}
        placeholder="5"
        inputMode="numeric"
        pattern="[0-9]*"
        disabled={disabled}
        aria-label="Height feet"
      />
      <span className="text-xs text-muted-foreground shrink-0">ft</span>
      <Input
        value={inches}
        onChange={(e) => update(ft, clamp(e.target.value, 11))}
        placeholder="8"
        inputMode="numeric"
        pattern="[0-9]*"
        disabled={disabled}
        aria-label="Height inches"
      />
      <span className="text-xs text-muted-foreground shrink-0">in</span>
    </div>
  );
}
