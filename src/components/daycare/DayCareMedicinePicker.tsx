import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, Clock, Star } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { daycareService } from "@/modules/daycare/services";
import type { MedicineOption } from "@/components/daycare/MedicineReturnDialog";

interface Props {
  sessionId: string;
  medicines: MedicineOption[];
  /** Medicine ids already issued in this case */
  addedMedicineIds: Set<string>;
  onDone: () => void | Promise<void>;
  onClose: () => void;
}

type CartLine = { id: string; name: string; qty: number; price: number; stock: number };

const MIN_CHARS = 3;

export function DayCareMedicinePicker({ sessionId, medicines, addedMedicineIds, onDone, onClose }: Props) {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [busy, setBusy] = useState(false);

  const { data: usage } = useQuery({
    queryKey: ["daycare", "medicine-usage"],
    queryFn: () => daycareService.getMedicineUsageStats(),
    staleTime: 60_000,
  });

  const byId = useMemo(() => new Map(medicines.map((m) => [m.id, m])), [medicines]);
  const cartIds = useMemo(() => new Set(cart.map((c) => c.id)), [cart]);

  const available = (m: MedicineOption) => m.stock > 0 && !addedMedicineIds.has(m.id) && !cartIds.has(m.id);

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < MIN_CHARS) return [];
    return medicines.filter((m) => available(m) && m.name.toLowerCase().includes(q)).slice(0, 30);
  }, [search, medicines, addedMedicineIds, cartIds]);

  const suggest = (list: { id: string; name: string }[] = []) =>
    list.map((r) => byId.get(r.id)).filter((m): m is MedicineOption => !!m && available(m)).slice(0, 6);

  const recent = suggest(usage?.recent);
  const frequent = suggest(usage?.frequent);

  const addToCart = (m: MedicineOption) => {
    if (!available(m)) return;
    setCart((c) => [...c, { id: m.id, name: m.name, qty: 1, price: m.price, stock: m.stock }]);
    setSearch("");
  };

  const patch = (id: string, u: Partial<CartLine>) => setCart((c) => c.map((l) => (l.id === id ? { ...l, ...u } : l)));
  const removeLine = (id: string) => setCart((c) => c.filter((l) => l.id !== id));

  const total = cart.reduce((s, l) => s + l.qty * l.price, 0);

  const confirm = async () => {
    if (!cart.length) return;
    const bad = cart.find((l) => l.qty < 1 || l.qty > l.stock);
    if (bad) {
      toast({ title: "Quantity exceeds stock", description: `${bad.name}: only ${bad.stock} available.`, variant: "destructive" });
      return;
    }
    setBusy(true);
    const failed: string[] = [];
    for (const l of cart) {
      try {
        await daycareService.issueMedicine({ sessionId, medicineId: l.id, qty: l.qty, unitPrice: l.price });
      } catch (e: any) {
        failed.push(`${l.name} (${e.message})`);
      }
    }
    await onDone();
    setBusy(false);
    if (failed.length) {
      toast({ title: "Some medicines failed", description: failed.join(", "), variant: "destructive" });
      setCart((c) => c.filter((l) => failed.some((f) => f.startsWith(l.name))));
    } else {
      toast({ title: "Medicines administered", description: `${cart.length} item(s) deducted from stock` });
      setCart([]);
      onClose();
    }
  };

  const Chip = ({ m }: { m: MedicineOption }) => (
    <button
      onClick={() => addToCart(m)}
      className="flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs hover:bg-muted"
    >
      {m.name}
      <span className="text-muted-foreground">stock {m.stock}</span>
    </button>
  );

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Add Medicine</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Input
          autoFocus
          placeholder="Type at least 3 letters to search medicines…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {search.trim().length === 0 && (
          <div className="space-y-2">
            {recent.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground flex items-center gap-1 mb-1"><Clock className="h-3 w-3" />Recently used</p>
                <div className="flex flex-wrap gap-2">{recent.map((m) => <Chip key={m.id} m={m} />)}</div>
              </div>
            )}
            {frequent.length > 0 && (
              <div>
                <p className="text-xs text-muted-foreground flex items-center gap-1 mb-1"><Star className="h-3 w-3" />Frequently used</p>
                <div className="flex flex-wrap gap-2">{frequent.map((m) => <Chip key={m.id} m={m} />)}</div>
              </div>
            )}
            {recent.length === 0 && frequent.length === 0 && (
              <p className="text-xs text-muted-foreground">No usage history yet — search to add medicines.</p>
            )}
          </div>
        )}

        {search.trim().length > 0 && search.trim().length < MIN_CHARS && (
          <p className="text-xs text-muted-foreground">Type {MIN_CHARS - search.trim().length} more character(s) to search.</p>
        )}

        {search.trim().length >= MIN_CHARS && (
          <div className="max-h-56 overflow-y-auto rounded-md border border-border divide-y divide-border">
            {results.map((m) => (
              <button
                key={m.id}
                onClick={() => addToCart(m)}
                className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-muted text-left"
              >
                <span>{m.name}</span>
                <span className="text-muted-foreground flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">Stock {m.stock}</Badge>
                  ₹{m.price.toLocaleString()}
                </span>
              </button>
            ))}
            {results.length === 0 && (
              <p className="px-3 py-3 text-xs text-muted-foreground">
                No available medicine matches “{search.trim()}”. Only in-stock inventory medicines can be added.
              </p>
            )}
          </div>
        )}

        {cart.length > 0 && (
          <div className="rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Medicine</TableHead>
                  <TableHead className="w-28">Qty</TableHead>
                  <TableHead className="w-32">Unit price</TableHead>
                  <TableHead className="w-28 text-right">Total</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {cart.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-sm">
                      {l.name}
                      <span className="text-xs text-muted-foreground ml-2">avail. {l.stock}</span>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number" min={1} max={l.stock} value={l.qty}
                        onChange={(e) => patch(l.id, { qty: Math.min(l.stock, Math.max(1, +e.target.value || 1)) })}
                      />
                    </TableCell>
                    <TableCell>
                      <Input type="number" min={0} value={l.price} onChange={(e) => patch(l.id, { price: +e.target.value || 0 })} />
                    </TableCell>
                    <TableCell className="text-right text-sm font-medium">₹{(l.qty * l.price).toLocaleString()}</TableCell>
                    <TableCell>
                      <Button size="icon" variant="ghost" onClick={() => removeLine(l.id)}><Trash2 className="h-4 w-4" /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <div className="flex items-center justify-between">
          <p className="text-xs text-muted-foreground">
            Stock is deducted only when you confirm as used/administered. Returns, exchanges and wastage stay available afterwards.
          </p>
          <div className="flex items-center gap-3">
            {cart.length > 0 && <span className="text-sm font-semibold">₹{total.toLocaleString()}</span>}
            <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button size="sm" onClick={confirm} disabled={busy || cart.length === 0}>
              <Plus className="h-4 w-4 mr-1" />Mark used &amp; add {cart.length ? `(${cart.length})` : ""}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
