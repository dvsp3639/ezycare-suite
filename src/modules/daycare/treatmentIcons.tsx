import {
  Syringe, Droplets, Droplet, Wind, Bandage, Scissors, Pipette, Activity,
  FlaskConical, Stethoscope, HeartPulse, Bone, Dumbbell, Eye, Thermometer,
  Scan, Slice, Sparkles,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const TREATMENT_ICONS: Record<string, LucideIcon> = {
  syringe: Syringe,
  droplets: Droplets,
  droplet: Droplet,
  wind: Wind,
  bandage: Bandage,
  scissors: Scissors,
  pipette: Pipette,
  activity: Activity,
  "flask-conical": FlaskConical,
  stethoscope: Stethoscope,
  "heart-pulse": HeartPulse,
  bone: Bone,
  dumbbell: Dumbbell,
  eye: Eye,
  thermometer: Thermometer,
  scan: Scan,
  scalpel: Slice,
  sparkles: Sparkles,
};

export const ICON_OPTIONS = Object.keys(TREATMENT_ICONS);

/** Resolve an icon by stored key, falling back to a keyword guess from the name. */
export function treatmentIcon(iconKey?: string | null, name = ""): LucideIcon {
  if (iconKey && TREATMENT_ICONS[iconKey]) return TREATMENT_ICONS[iconKey];
  const n = name.toLowerCase();
  if (n.includes("inject")) return Syringe;
  if (n.includes("infusion") || n.includes("iv ") || n.includes("drip")) return Droplets;
  if (n.includes("nebul") || n.includes("oxygen")) return Wind;
  if (n.includes("dress") || n.includes("wound")) return Bandage;
  if (n.includes("sutur") || n.includes("stitch")) return Scissors;
  if (n.includes("cathe") || n.includes("tube")) return Pipette;
  if (n.includes("dialys")) return Activity;
  if (n.includes("chemo")) return FlaskConical;
  if (n.includes("transfus") || n.includes("blood")) return Droplet;
  if (n.includes("ecg") || n.includes("cardi")) return HeartPulse;
  if (n.includes("plaster") || n.includes("cast") || n.includes("ortho")) return Bone;
  if (n.includes("physio")) return Dumbbell;
  if (n.includes("observ")) return Eye;
  if (n.includes("incision") || n.includes("drain") || n.includes("debride")) return Slice;
  return Stethoscope;
}