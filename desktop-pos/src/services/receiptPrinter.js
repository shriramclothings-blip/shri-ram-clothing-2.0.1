import { resolveImageUrl } from './api';

export function buildThermalReceiptHtml({ sale, order, items, settings, cashierName, deviceInfo }) {
  const company = settings?.company || {};
  const activeDev = deviceInfo || settings?.current_device || {};
  const brandName = company.brand_name || company.company_name || 'SHRI RAM CLOTHINGS';
  const storeName =
    order?.store_name ||
    sale?.store_name ||
    settings?.active_store_name ||
    activeDev?.store_name ||
    '';
  const counterName =
    order?.counter_name ||
    sale?.counter_name ||
    settings?.active_counter_name ||
    (activeDev?.counter_name ? (activeDev.counter_code ? `${activeDev.counter_code} — ${activeDev.counter_name}` : activeDev.counter_name) : '') ||
    'Main Billing Counter';
  const partner = company.legal_partner || 'Managed by Dinesh Global Enterprise Private Limited';
  const fallbackCoAddr = [company.address_line1 || company.address, company.address_line2, company.city, company.state, company.pincode]
    .filter(Boolean)
    .join(', ');
  const address =
    order?.billing_counter_address ||
    sale?.billing_counter_address ||
    settings?.active_counter_billing_address ||
    activeDev?.effective_billing_address ||
    fallbackCoAddr;
  const phone = activeDev?.counter_phone || activeDev?.store_phone || company.support_phone || company.phone || '';
  const email = company.support_email || company.email || '';
  const gstin = company.gstin || '';
  const billNo = sale?.bill_no || order?.invoice_number || order?.order_id || '';
  const dateStr = new Date(sale?.created_at || order?.created_at || Date.now()).toLocaleString('en-IN');

  const rowsHtml = (items || [])
    .map((it) => {
      const qty = Number(it.quantity || it.qty || 1);
      const unitPrice = Number(
        it.price ??
        it.unit_price ??
        (qty > 0 && it.line_total != null ? Number(it.line_total) / qty : 0)
      );
      const lineAmt = it.line_total != null ? Number(it.line_total) : unitPrice * qty;
      return `
      <tr>
        <td style="padding:4px 0;vertical-align:top;">
          <div style="font-weight:600;">${escapeHtml(it.title || it.product_name)}</div>
          <div style="font-size:10px;color:#555;">${it.color ? `Colour: ${escapeHtml(it.color)} | ` : ''}Size: ${escapeHtml(it.size || '-')} | Rate: ₹${unitPrice.toFixed(2)} ${it.sku ? '| ' + escapeHtml(it.sku) : ''}</div>
        </td>
        <td style="padding:4px 4px;text-align:center;vertical-align:top;">${qty}</td>
        <td style="padding:4px 0;text-align:right;vertical-align:top;">₹${lineAmt.toFixed(2)}</td>
      </tr>`;
    })
    .join('');

  const itemsSum = (items || []).reduce((sum, it) => {
    const qty = Number(it.quantity || it.qty || 1);
    const unitPrice = Number(it.price ?? it.unit_price ?? (qty > 0 && it.line_total != null ? Number(it.line_total) / qty : 0));
    return sum + unitPrice * qty;
  }, 0);
  const receiptSubtotal = Number(order?.subtotal ?? sale?.subtotal ?? itemsSum);
  const receiptDiscount = Number(sale?.discount_amount ?? order?.discount_amount ?? sale?.discount ?? order?.discount ?? 0);
  const empDiscType = sale?.discount_type || order?.discount_type;
  const empCode = sale?.employee_benefit_code || order?.employee_benefit_code;
  const empPct = Number(sale?.employee_discount_percent ?? order?.employee_discount_percent ?? 0);
  const discountLabel = empDiscType === 'employee_privilege'
    ? `Employee Privilege (${empPct || 20}%)${empCode ? ` [${escapeHtml(empCode)}]` : ''}`
    : 'Discount';
  const receiptTotal = Number(order?.total ?? sale?.total ?? Math.max(0, receiptSubtotal - receiptDiscount));

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { margin: 4mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; width: 72mm; margin: 0 auto; color: #111; font-size: 11px; line-height: 1.35; }
  .center { text-align: center; }
  .divider { border-top: 1px dashed #333; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  .tot-row td { padding: 2px 0; }
</style>
</head>
<body>
  <div class="center">
    <img src="${resolveImageUrl('./logo-dark.png')}" alt="Shri Ram Clothings" style="max-height:38px;margin-bottom:4px;" />
    <div style="font-size:15px;font-weight:800;letter-spacing:0.5px;">${escapeHtml(brandName)}</div>
    ${storeName ? `<div style="font-size:11px;font-weight:700;margin-top:1px;">${escapeHtml(storeName)}</div>` : ''}
    <div style="font-size:9px;color:#444;">${escapeHtml(partner)}</div>
    ${address ? `<div style="font-size:10px;margin-top:2px;">${escapeHtml(address)}</div>` : ''}
    ${phone || email ? `<div style="font-size:10px;">${escapeHtml([phone, email].filter(Boolean).join(' | '))}</div>` : ''}
    ${gstin ? `<div style="font-size:10px;font-weight:600;">GSTIN: ${escapeHtml(gstin)}</div>` : ''}
  </div>
  <div class="divider"></div>
  <div style="font-size:10.5px;">
    <div><strong>Invoice:</strong> ${escapeHtml(billNo)}</div>
    ${order?.order_id ? `<div><strong>Order ID:</strong> ${escapeHtml(order.order_id)}</div>` : ''}
    <div><strong>Date:</strong> ${escapeHtml(dateStr)}</div>
    <div><strong>Channel:</strong> IN-STORE POS</div>
    <div><strong>Billing Counter:</strong> ${escapeHtml(counterName)}</div>
    <div><strong>Cashier:</strong> ${escapeHtml(cashierName || sale?.cashier_name || 'Staff')}</div>
    <div><strong>Customer:</strong> ${escapeHtml(sale?.customer_name || order?.full_name || 'Walk-in Customer')} ${sale?.customer_phone || order?.mobile ? '(' + escapeHtml(sale?.customer_phone || order?.mobile) + ')' : ''}</div>
  </div>
  <div class="divider"></div>
  <table>
    <thead>
      <tr style="border-bottom:1px solid #333;font-size:10px;">
        <th style="text-align:left;padding-bottom:3px;">Item</th>
        <th style="text-align:center;padding-bottom:3px;">Qty</th>
        <th style="text-align:right;padding-bottom:3px;">Amt</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="divider"></div>
  <table class="tot-row">
    <tr><td>Subtotal</td><td style="text-align:right;">₹${receiptSubtotal.toFixed(2)}</td></tr>
    ${receiptDiscount > 0 ? `<tr><td>${discountLabel}</td><td style="text-align:right;">-₹${receiptDiscount.toFixed(2)}</td></tr>` : ''}
    <tr><td>GST (0%)</td><td style="text-align:right;">₹0.00</td></tr>
    <tr style="font-size:13px;font-weight:800;border-top:1px solid #333;">
      <td style="padding-top:4px;">TOTAL PAYABLE</td>
      <td style="text-align:right;padding-top:4px;">₹${receiptTotal.toFixed(2)}</td>
    </tr>
    <tr><td>Payment</td><td style="text-align:right;text-transform:uppercase;">${escapeHtml(sale?.payment_method || order?.payment_method || 'CASH')}</td></tr>
    ${Number(sale?.cash_received || 0) > 0 ? `<tr><td>Cash Received</td><td style="text-align:right;">₹${Number(sale.cash_received).toFixed(2)}</td></tr>` : ''}
    ${Number(sale?.change_returned || 0) > 0 ? `<tr><td>Change Returned</td><td style="text-align:right;">₹${Number(sale.change_returned).toFixed(2)}</td></tr>` : ''}
  </table>
  <div class="divider"></div>
  <div class="center" style="font-size:9.5px;color:#444;">
    <div>Thank you for shopping at Shri Ram Clothings!</div>
    <div>${escapeHtml(settings?.return_policy_note || 'No Return / No Exchanges unless approved under store policy with original tags & invoice.')}</div>
    <div style="margin-top:3px;">www.shriramclothings.in</div>
  </div>
</body>
</html>`;
}

export function buildA4FallbackHtml(data) {
  return buildThermalReceiptHtml(data).replace('width: 72mm;', 'max-width: 720px; width: 100%; padding: 24px; font-size: 13px;');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
