import { useMemo, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Plus, Trash2, AlertTriangle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { daycareService } from "@/modules/daycare/services";
import { istDisplayDate } from "@/lib/datetime";

export type StockItemType = "Medicine" | "Consumable";

export interface StockItemOption {
  id: string;
  name: string;
  type: StockItemType;
  price: number;
  stock: number;
  expiryDate: string | null;
}

interface Props {
  sessionId: string;
  items: StockItemOption[];
  /** Item ids already issued in this case (medicine + consumable) */
  addedItemIds: Set<string>;
  onDone: () => void | Promise<void>;
  onClose: () => void;
}

type CartLine = StockItemOption & { qty: number };

const MIN_CHARS = 2;
const QUICK_QTYS = [5, 10, 15, 20];

const isExpired = (d: string | null) => !!d && new Date(d) < new Date(new Date().toDateString());

export function DayCareItemPicker({ sessionId, items, addedItemIds, onDone, onClose }: Props) {
  const { toast } = useToast();
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [busy, setBusy] = useState(false);

  const cartIds = useMemo(() => new Set(cart.map((c) => c.id)), [cart]);
  const selectable = (i: StockItemOption) => i.stock > 0 && !isExpired(i.expiryDate) && !addedItemIds.has(i.id);

  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (q.length < MIN_CHARS) return [];
    return items
      .filter((i) => i.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, 40);
  }, [search, items]);

  const addToCart = (i: StockItemOption) => {
    if (isExpired(i.expiryDate)) {
      toast({ title: "Expired item", description: `${i.name} expired on ${istDisplayDate(i.expiryDate)}.`, variant: "destructive" });
      return;
    }
    if (i.stock <= 0) return;
    if (addedItemIds.has(i.id)) {
      toast({ title: "Already added", description: `${i.name} is already in this case.`, variant: "destructive" });
      return;
    }
    // Prevent duplicate lines — bump quantity instead. Search stays open so
    // several items can be picked in one go before confirming.
    if (cartIds.has(i.id)) {
      setCart((c) => c.map((l) => (l.id === i.id ? { ...l, qty: Math.min(l.stock, l.qty + 1) } : l)));
    } else {
      setCart((c) => [...c, { ...i, qty: 1 }]);
    }
    // Keep the cart intact, but reset the query so the next medicine or
    // consumable can be searched immediately without manually clearing it.
    setSearch("");
    requestAnimationFrame(() => searchRef.current?.focus());
  };


  const setQty = (id: string, qty: number) =>
    setCart((c) => c.map((l) => (l.id === id ? { ...l, qty: Math.min(l.stock, Math.max(1, qty || 1)) } : l)));
  const patchPrice = (id: string, price: number) =>
    setCart((c) => c.map((l) => (l.id === id ? { ...l, price } : l)));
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
    const meds = cart.filter((l) => l.type === "Medicine");
    const consumables = cart.filter((l) => l.type !== "Medicine");

    // Medicines are NOT billed in the Day Care case — they go to Pharmacy as a
    // linked order where the counter bills, collects payment and dispenses.
    if (meds.length) {
      try {
        await daycareService.sendMedicinesToPharmacy(
          sessionId,
          meds.map((l) => ({ medicineId: l.id, medicineName: l.name, quantity: l.qty })),
        );
      } catch (e: any) {
        meds.forEach((l) => failed.push(`${l.name} (${e.message})`));
      }
    }

    for (const l of consumables) {
      try {
        await daycareService.issueConsumable({ sessionId, inventoryItemId: l.id, qty: l.qty, unitPrice: l.price, name: l.name });
      } catch (e: any) {
        failed.push(`${l.name} (${e.message})`);
      }
    }
    await onDone();
    setBusy(false);
    if (failed.length) {
      toast({ title: "Some items failed", description: failed.join(", "), variant: "destructive" });
      setCart((c) => c.filter((l) => failed.some((f) => f.startsWith(l.name))));
    } else {
      toast({
        title: "Items added",
        description: [
          meds.length ? `${meds.length} medicine(s) sent to Pharmacy for billing` : "",
          consumables.length ? `${consumables.length} consumable(s) deducted from inventory` : "",
        ].filter(Boolean).join(" · "),
      });
      setCart([]);
      onClose();
    }
  };

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm">Add Item — medicines &amp; consumables</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-2">
          <Input
            ref={searchRef}
            autoFocus
            placeholder={cart.length ? "Search another medicine or consumable…" : "Search medicine or consumable…"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <Button variant="outline" size="sm" onClick={() => setSearch("")}>Clear</Button>
          )}
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            Select an item, then search again. All selected items are submitted together on Confirm.
          </p>
          {cart.length > 0 && <Badge variant="secondary">{cart.length} selected</Badge>}
        </div>

        {search.trim().length > 0 && search.trim().length < MIN_CHARS && (
          <p className="text-xs text-muted-foreground">Type {MIN_CHARS - search.trim().length} more character(s) to search.</p>
        )}


        {search.trim().length >= MIN_CHARS && (
          <div className="max-h-64 overflow-y-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item name</TableHead>
                  <TableHead className="w-28">Type</TableHead>
                  <TableHead className="w-24 text-center">Stock</TableHead>
                  <TableHead className="w-32">Expiry</TableHead>
                  <TableHead className="w-24 text-right">Price</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {results.map((i) => {
                  const expired = isExpired(i.expiryDate);
                  const disabled = !selectable(i);
                  return (
                    <TableRow
                      key={i.id}
                      onClick={() => !disabled && addToCart(i)}
                      className={disabled ? "opacity-50" : `cursor-pointer hover:bg-muted ${cartIds.has(i.id) ? "bg-muted/60" : ""}`}
                    >
                      <TableCell className="text-sm font-medium">
                        {i.name}
                        {cartIds.has(i.id) && (
                          <Badge variant="secondary" className="ml-2 text-[10px]">
                            selected × {cart.find((l) => l.id === i.id)?.qty}
                          </Badge>
                        )}
                        {addedItemIds.has(i.id) && <span className="ml-2 text-[11px] text-muted-foreground">already in case</span>}
                        {i.stock <= 0 && <span className="ml-2 text-[11px] text-muted-foreground">out of stock</span>}
                      </TableCell>

                      <TableCell>
                        <Badge variant="outline" className="text-[10px]">{i.type}</Badge>
                      </TableCell>
                      <TableCell className="text-center text-sm">{i.stock}</TableCell>
                      <TableCell className={`text-xs ${expired ? "text-destructive" : "text-muted-foreground"}`}>
                        {i.expiryDate ? istDisplayDate(i.expiryDate) : "—"}
                        {expired && <span className="ml-1 inline-flex items-center"><AlertTriangle className="h-3 w-3" /></span>}
                      </TableCell>
                      <TableCell className="text-right text-sm">₹{i.price.toLocaleString()}</TableCell>
                    </TableRow>
                  );
                })}
                {results.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-xs text-muted-foreground py-3">
                      No inventory item matches “{search.trim()}”.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}

        {cart.length > 0 && (
          <div className="overflow-x-auto rounded-md border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="w-72">Quantity</TableHead>
                  <TableHead className="w-32">Unit price</TableHead>
                  <TableHead className="w-28 text-right">Total</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {cart.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-sm">
                      <div className="flex items-center gap-2">
                        {l.name}
                        <Badge variant="outline" className="text-[10px]">{l.type}</Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Stock {l.stock} · Exp {l.expiryDate ? istDisplayDate(l.expiryDate) : "—"}
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Input
                          type="number" min={1} max={l.stock} value={l.qty} className="w-20"
                          onChange={(e) => setQty(l.id, +e.target.value)}
                        />
                        {QUICK_QTYS.map((q) => (
                          <Button
                            key={q} size="sm" variant={l.qty === q ? "default" : "outline"}
                            className="h-8 px-2 text-xs"
                            disabled={q > l.stock}
                            onClick={() => setQty(l.id, q)}
                          >
                            {q}
                          </Button>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Input type="number" min={0} value={l.price} onChange={(e) => patchPrice(l.id, +e.target.value || 0)} />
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

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs text-muted-foreground">
            Consumables are deducted from inventory when added. Medicines are sent to Pharmacy — the counter bills and
            collects payment there, and stock is deducted only on dispensing.
          </p>
          <div className="flex items-center gap-3">
            {cart.length > 0 && <span className="text-sm font-semibold">₹{total.toLocaleString()}</span>}
            <Button variant="outline" size="sm" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button size="sm" onClick={confirm} disabled={busy || cart.length === 0}>
              <Plus className="h-4 w-4 mr-1" />Confirm {cart.length ? `(${cart.length})` : ""}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default DayCareItemPicker;