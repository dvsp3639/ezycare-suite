export interface ConfiguredRange {
  sex?: string;
  minAge?: number | null;
  maxAge?: number | string | null;
  min_age?: number | null;
  max_age?: number | string | null;
  normalRange?: string;
  normal_range?: string;
}

/** Never interpret free-text legacy age bounds or choose the first matching range. */
export function resolveReferenceRange(ranges: ConfiguredRange[], age: number | null | undefined, sex: string | null | undefined): string {
  const gender = sex?.trim().toLowerCase();
  const matches = ranges.filter((r) => {
    const configuredSex = r.sex?.trim().toLowerCase() || "any";
    if (configuredSex !== "any" && configuredSex !== gender) return false;
    const min = r.minAge ?? r.min_age;
    const maxRaw = r.maxAge ?? r.max_age;
    const max = maxRaw == null || maxRaw === "" ? null : Number(maxRaw);
    if (maxRaw != null && maxRaw !== "" && (!/^\d+(?:\.\d+)?$/.test(String(maxRaw)) || !Number.isFinite(max))) {
      throw new Error("Reference range age limit requires laboratory review");
    }
    if (min != null && (!Number.isFinite(min) || min < 0)) throw new Error("Invalid reference range age limit");
    if (min != null && max != null && min > max) throw new Error("Invalid reference range age limits");
    if ((min != null || max != null) && (age == null || !Number.isFinite(age))) return false;
    if (age != null && ((min != null && age < min) || (max != null && age > max))) return false;
    return true;
  });
  if (matches.length > 1) throw new Error("Multiple reference ranges apply; laboratory review is required");
  const selected = matches[0];
  return selected?.normalRange || selected?.normal_range || "";
}