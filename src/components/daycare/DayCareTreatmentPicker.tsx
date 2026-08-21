import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, History, Star } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { treatmentIcon } from "@/modules/daycare/treatmentIcons";

export interface TreatmentOption {
  id?: string;
  name: string;
  price: number;
  icon?: string | null;
  gstPercent?: number;
  consumables?: any[];
}

export interface TreatmentLine extends TreatmentOption {
  qty: number;
}

interface Props {
  treatments: TreatmentOption[];
  /** Lower-cased names already present in the case — blocks duplicates */
  addedNames: Set<string>;
  busy?: boolean;
  onAdd: (lines: TreatmentLine[]) => void | Promise<void>;
  onClose: () => void;
}

const MIN_CHARS = 2;
const QUICK_QTYS = [1, 2, 3, 5];
const USAGE_KEY = "daycare.treatment.usage";

type Usage = Record<string, { count: number; last: number }>;

const readUsage = (): Usage => {
  try {
    return JSON.parse(localStorage.getItem(USAGE_KEY) || "{}") as Usage;
  } catch {
    return {};
  }
};

export const recordTreatmentUsage = (keys: string[]) => {
  const u = readUsage();
  const now = Date.now();
  keys.forEach((k) => {
    u[k] = { count: (u[k]?.count || 0) + 1, last: now };
  });
  try {
    localStorage.setItem(USAGE_KEY, JSON.stringify(u));
  } catch {
    /* storage unavailable — suggestions simply stay empty */
  }
};

export function DayCareTreatmentPicker({ treatments, addedNames, busy, onAdd, onClose }: Props) {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<TreatmentLine[]>([]);
  const [usage, setUsage] = useState<Usage>({});

  useEffect(() => setUsage(readUsage()), []);

  const keyOf = (t: TreatmentOption) => t.id || t.name.toLowerCase();
  const cartKeys = useMemo(() => new Set(cart.map(keyOf)), [cart]);
  const isDuplicate = (t: TreatmentOption) => addedNames.has(t.name.trim().toLowerCase());

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < MIN_CHARS) return [];
    return treatments
      .filter((t) => t.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 30);
  }, [search, treatments]);

  const recent = useMemo(() => {
    const scored = treatments
      .map((t) => ({ t, u: usage[keyOf(t)] }))
      .filter((x) => !!x.u)
      .sort((a, b) => (b.u!.last || 0) - (a.u!.last || 0))
      .slice(0, 6);
    return scored.map((x) => x.t);
  }, [treatments, usage]);

  const frequent = useMemo(() => {
    const scored = treatments
      .map((t) => ({ t, u: usage[keyOf(t)] }))
      .filter((x) => (x.u?.count || 0) > 1)
      .sort((a, b) => (b.u!.count || 0) - (a.u!.count || 0))
      .slice(0, 6);
    const list = scored.map((x) => x.t);
    // Fall back to the master list order so the picker is never empty on day one.
    return list.length ? list : treatments.slice(0, 8);
  }, [treatments, usage]);

  const addToCart = (t: TreatmentOption) => {
    if (isDuplicate(t)) {
      toast({ title: "Already in case", description: `${t.name} is already added.`, variant: "destructive" });
      return;
    }
    const k = keyOf(t);
    if (cartKeys.has(k)) {
      setCart((c) => c.map((l) => (keyOf(l) === k ? { ...l, qty: l.qty + 1 } : l)));
    } else {
      setCart((c) => [...c, { ...t, qty: 1 }]);
    }
    setSearch("");
  };

  const setQty = (k: string, qty: number) =>
    setCart((c) => c.map((l) => (keyOf(l) === k ? { ...l, qty: Math.max(1, qty || 1) } : l)));
  const patchPrice = (k: string, price: number) =>
    setCart((c) => c.map((l) => (keyOf(l) === k ? { ...l, price } : l)));
  const removeLine = (k: string) => setCart((c) => c.filter((l) => keyOf(l) !== k));

  const lineTotal = (l: TreatmentLine) => l.qty * l.price * (1 + (Number(l.gstPercent) || 0) / 100);
  const total = cart.reduce((s, l) => s + lineTotal(l), 0);

  const confirm = async () => {
    if (!cart.length) return;
    await onAdd(cart);
    recordTreatmentUsage(cart.map(keyOf));
    setUsage(readUsage());
    setCart([]);
  };

  const Chip = ({ t }: { t: TreatmentOption }) => {
    const Icon = treatmentIcon(t.icon, t.name);
    const dup = isDuplicate(t);
    return (
      <button
        disabled={dup}
        onClick={() => addToCart(t)}
        className={`flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs ${dup ? "opacity-50" : "hover:bg-muted"}`}
      >
        <Icon className="h-3.5 w-3.5 text-primary" />
        {t.name}
        <span className="text-muted-foreground">₹{Number(t.price || 0).toLocaleString()}</span>
      </button>
    );
  };

  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-sm">Add Treatments</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <Input
          autoFocus
          placeholder="Search treatments (type 2+ letters)…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {search.trim().length >= MIN_CHARS && (
          <div className="max-h-56 overflow-y-auto rounded-md border border-border divide-y divide-border">
            {results.map((t) => {
              const Icon = treatmentIcon(t.icon, t.name);
              const dup = isDuplicate(t);
              return (
                <button
                  key={keyOf(t)}
                  disabled={dup}
                  onClick={() => addToCart(t)}
                  className={`w-full flex items-center justify-between px-3 py-2 text-sm text-left ${dup ? "opacity-50" : "hover:bg-muted"}`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-primary" />
                    {t.name}
                    {dup && <span className="text-[11px] text-muted-foreground">already in case</span>}
                    {!!t.consumables?.length && (
                      <Badge variant="outline" className="text-[10px]">+{t.consumables.length} consumable</Badge>
                    )}
                  </span>
                  <span className="text-muted-foreground">₹{Number(t.price || 0).toLocaleString()}</span>
                </button>
              );
            })}
            {results.length === 0 && (
              <button
                onClick={() => addToCart({ name: search.trim(), price: 0 })}
                className="w-full px-3 py-2 text-sm text-left hover:bg-muted"
              >
                Use “{search.trim()}” as custom treatment
              </button>
            )}
          </div>
        )}

        {search.trim().length < MIN_CHARS && (
          <div className="space-y-2">
            {recent.length > 0 && (
              <div>
                <p className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <History className="h-3 w-3" /> Recently used
                </p>
                <div className="flex flex-wrap gap-2">{recent.map((t) => <Chip key={`r-${keyOf(t)}`} t={t} />)}</div>
              </div>
            )}
            {frequent.length > 0 && (
              <div>
                <p className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
                  <Star className="h-3 w-3" /> Frequently used
                </p>
                <div className="flex flex-wrap gap-2">{frequent.map((t) => <Chip key={`f-${keyOf(t)}`} t={t} />)}</div>
              </div>
            )}
          </div>
        )}

        {cart.length > 0 && (
          <div className="rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Treatment</TableHead>
                  <TableHead className="w-64">Quantity</TableHead>
                  <TableHead className="w-32">Unit price</TableHead>
                  <TableHead className="w-28 text-right">Total</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {cart.map((l) => {
                  const Icon = treatmentIcon(l.icon, l.name);
                  const k = keyOf(l);
                  return (
                    <TableRow key={k}>
                      <TableCell className="text-sm">
                        <div className="flex items-center gap-2">
                          <Icon className="h-4 w-4 text-primary" />
                          {l.name}
                        </div>
                        {(l.gstPercent || 0) > 0 && (
                          <p className="text-[11px] text-muted-foreground">GST {l.gstPercent}%</p>
                        )}
                        {!!l.consumables?.length && (
                          <p className="text-[11px] text-muted-foreground">
                            Auto-adds: {l.consumables.map((c: any) => `${c.itemName} ×${c.qty}`).join(", ")}
                          </p>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <Input type="number" min={1} value={l.qty} className="w-20"
                            onChange={(e) => setQty(k, +e.target.value)} />
                          {QUICK_QTYS.map((q) => (
                            <Button key={q} size="sm" variant={l.qty === q ? "default" : "outline"}
                              className="h-8 px-2 text-xs" onClick={() => setQty(k, q)}>
                              {q}
                            </Button>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Input type="number" min={0} value={l.price} onChange={(e) => patchPrice(k, +e.target.value || 0)} />
                      </TableCell>
                      <TableCell className="text-right text-sm font-medium">₹{lineTotal(l).toLocaleString()}</TableCell>
                      <TableCell>
                        <Button size="icon" variant="ghost" onClick={() => removeLine(k)}><Trash2 className="h-4 w-4" /></Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          {cart.length > 0 && <span className="text-sm font-semibold">₹{total.toLocaleString()}</span>}
          <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button size="sm" onClick={confirm} disabled={busy || cart.length === 0}>
            <Plus className="h-4 w-4 mr-1" />Add {cart.length ? `(${cart.length})` : ""}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default DayCareTreatmentPicker;
