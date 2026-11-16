import { escapeHtml as e } from '@/lib/escapeHtml';
import { istDisplayDateTime } from '@/lib/datetime';
import type { PharmacyOrder } from './types';

export function savedReceiptBody(sale: PharmacyOrder): string {
  const money = (n: unknown) => Number(n ?? 0).toFixed(2);
  return `<h2>Invoice ${e(sale.invoiceNo)}</h2><p>${e(sale.customerName || sale.patientName)} · ${e(sale.registrationNumber || 'Direct Sale')}<br>${e(istDisplayDateTime(sale.completedAt || sale.createdAt))} IST</p>
    <table><thead><tr><th>Medicine</th><th>Batch</th><th>Qty</th><th>Rate ₹</th><th>Tax ₹</th><th>Total ₹</th></tr></thead><tbody>${(sale.items || []).map(i => `<tr><td>${e(i.medicineName)}</td><td>${e(i.batchNo)}</td><td>${i.quantity}</td><td>${money(i.unitPrice ?? i.mrp)}</td><td>${money(i.taxAmount)}</td><td>${money(i.netAmount ?? i.amount)}</td></tr>`).join('')}</tbody></table>
    <p>Subtotal ₹${money(sale.totalAmount)} · Discount ₹${money(sale.discount)} · Tax ₹${money(sale.gstAmount)}<br>Billed ₹${money(sale.netAmount)} · Collected ₹${money(sale.amountPaid)} · Outstanding ₹${money(Math.max(0,sale.netAmount-(sale.amountPaid ?? 0)))}<br>Refund recorded ₹${money(sale.amountRefunded)}</p>
    <p>${e(sale.paymentStatus || '')}</p>${(sale.payments || []).map(p => `<p>${e(p.mode)} ₹${money(p.amount)}</p>`).join('')}${sale.originalSaleId ? `<p>Original sale: ${e(sale.originalSaleId)}</p>` : ''}`;
}