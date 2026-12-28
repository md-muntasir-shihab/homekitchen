'use client';

import type { PublicOrderTrackPayload } from '@/lib/types';

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${current} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      current = test;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawDivider(ctx: CanvasRenderingContext2D, y: number, padX: number, width: number, dashed = false) {
  ctx.save();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  if (dashed) ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.restore();
}

function statusDisplayLabel(status: string): string {
  switch (status) {
    case 'pending':
      return 'Pending Verification';
    case 'approved':
      return 'Confirmed';
    case 'packed':
      return 'Packed & Ready';
    case 'out_for_delivery':
      return 'Out for Delivery';
    case 'delivered':
      return 'Delivered';
    case 'returned':
      return 'Returned';
    case 'unreachable':
      return 'Unreachable';
    case 'cancelled':
      return 'Cancelled';
    case 'rejected':
      return 'Rejected';
    default:
      return status;
  }
}

export async function downloadOrderInvoicePng(payload: PublicOrderTrackPayload): Promise<void> {
  if (typeof document === 'undefined') return;
  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }

  const { order, rider, brand } = payload;
  const width = 760;
  const padX = 44;
  const innerW = width - padX * 2;
  const scale = 2;

  // Measure dynamic height first
  const scratch = document.createElement('canvas').getContext('2d');
  const addressText = `${order.messAddress}${order.floorRoom ? `, ${order.floorRoom}` : ''} (${order.zoneName})`;
  let addressLines = [addressText];
  if (scratch) {
    scratch.font = '500 20px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
    addressLines = wrapLines(scratch, addressText, innerW - 24);
  }

  const baseHeight = 760;
  const itemHeight = Math.max(1, order.items.length) * 58;
  const riderHeight = rider ? 112 : 0;
  const noteHeight = order.deliveryNote ? 68 : 0;
  const extraAddrHeight = Math.max(0, addressLines.length - 1) * 28;
  const totalHeight = baseHeight + itemHeight + riderHeight + noteHeight + extraAddrHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // Outer clean off-white frame
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, totalHeight);

  // White receipt card
  const cardX = 20;
  const cardY = 20;
  const cardW = width - 40;
  const cardH = totalHeight - 40;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 24);
  ctx.fill();
  ctx.stroke();

  // Brand top accent bar
  ctx.fillStyle = brand.accentColor || '#B45309';
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, 12, [24, 24, 0, 0]);
  ctx.fill();

  // Optional uploaded brand logo
  let logoImg: HTMLImageElement | null = null;
  const cleanLogo = (brand.logoUrl || '').trim();
  if (cleanLogo && cleanLogo !== '/icon.svg') {
    logoImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new window.Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = cleanLogo;
    });
  }

  let y = 74;

  // Brand Header
  let titleX = padX;
  if (logoImg && logoImg.naturalWidth > 0) {
    const logoSize = 44;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(padX, y - 34, logoSize, logoSize, 10);
    ctx.clip();
    ctx.drawImage(logoImg, padX, y - 34, logoSize, logoSize);
    ctx.restore();
    titleX = padX + logoSize + 14;
  }

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 34px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${brand.brandName} · ${brand.brandNameEn}`, titleX, y);

  ctx.fillStyle = '#0F172A';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  const tokenW = ctx.measureText(order.boxToken).width;
  ctx.fillText(order.boxToken, width - padX - tokenW, y);

  y += 30;
  ctx.fillStyle = '#64748B';
  ctx.font = '500 17px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${brand.campusName} · Helpline: ${brand.helpline}`, padX, y);

  const dateText = new Date(order.placedAt).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  ctx.font = '500 16px "JetBrains Mono", monospace';
  const dateW = ctx.measureText(dateText).width;
  ctx.fillText(dateText, width - padX - dateW, y);

  y += 24;
  drawDivider(ctx, y, padX, width);
  y += 34;

  // Invoice Title & Status
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ORDER INVOICE / অর্ডার রসিদ', padX, y);

  const statusLabel = statusDisplayLabel(order.orderStatus);
  ctx.font = '700 17px "Plus Jakarta Sans", sans-serif';
  const stColor =
    order.orderStatus === 'delivered'
      ? '#15803D'
      : order.orderStatus === 'returned' || order.orderStatus === 'cancelled' || order.orderStatus === 'rejected'
        ? '#DC2626'
        : '#B45309';
  ctx.fillStyle = stColor;
  const stW = ctx.measureText(statusLabel).width;
  ctx.fillText(statusLabel, width - padX - stW, y);

  y += 34;

  // Customer Details Box
  const custBoxH = 104 + extraAddrHeight + (order.deliveryNote ? 42 : 0);
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(padX, y, innerW, custBoxH, 16);
  ctx.fill();
  ctx.stroke();

  let cy = y + 32;
  ctx.fillStyle = '#0F172A';
  ctx.font = '700 20px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${order.customerName}`, padX + 18, cy);

  ctx.font = '600 19px "JetBrains Mono", monospace';
  ctx.fillStyle = '#334155';
  const phoneW = ctx.measureText(order.customerPhone).width;
  ctx.fillText(order.customerPhone, width - padX - 18 - phoneW, cy);

  cy += 28;
  ctx.fillStyle = '#475569';
  ctx.font = '500 18px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
  for (const line of addressLines) {
    ctx.fillText(line, padX + 18, cy);
    cy += 26;
  }

  ctx.fillStyle = '#64748B';
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`Meal Slot: ${order.slotTitle} · Order ID: ${order.id}`, padX + 18, cy + 2);

  if (order.deliveryNote) {
    cy += 30;
    ctx.fillStyle = '#92400E';
    ctx.font = '600 16px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(`Note: ${order.deliveryNote.slice(0, 68)}`, padX + 18, cy);
  }

  y += custBoxH + 24;

  // Assigned Rider Info (if confirmed & assigned)
  if (rider) {
    ctx.fillStyle = '#ECFDF5';
    ctx.strokeStyle = '#A7F3D0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(padX, y, innerW, 84, 16);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#065F46';
    ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('ASSIGNED DELIVERY RIDER / ডেলিভারি রাইডার', padX + 18, y + 30);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 21px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(rider.name, padX + 18, y + 62);

    ctx.font = '700 21px "JetBrains Mono", monospace';
    ctx.fillStyle = '#047857';
    const rPhoneW = ctx.measureText(rider.phone).width;
    ctx.fillText(rider.phone, width - padX - 18 - rPhoneW, y + 62);

    y += 108;
  }

  // Items Table Header
  ctx.fillStyle = '#64748B';
  ctx.font = '700 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('ITEM & PORTION', padX, y);
  const amtHeader = 'AMOUNT';
  ctx.fillText(amtHeader, width - padX - ctx.measureText(amtHeader).width, y);

  y += 14;
  drawDivider(ctx, y, padX, width);
  y += 32;

  // Items
  for (const item of order.items) {
    const title = item.menuItemNameBn
      ? `${item.menuItemNameBn} (${item.menuItemNameEn})`
      : item.menuItemNameEn;
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 19px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
    ctx.fillText(title.slice(0, 44), padX, y);

    const priceStr = `৳${item.lineTotal}`;
    ctx.font = '700 19px "JetBrains Mono", monospace';
    ctx.fillText(priceStr, width - padX - ctx.measureText(priceStr).width, y);

    y += 24;
    ctx.fillStyle = '#64748B';
    ctx.font = '500 16px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
    const subDetail = `${item.pieceLabelEn} × ${item.quantity} · ৳${item.unitPrice}/pack`;
    ctx.fillText(subDetail, padX, y);

    y += 32;
  }

  drawDivider(ctx, y - 10, padX, width, true);
  y += 22;

  const drawRow = (label: string, val: string, bold = false, color = '#334155') => {
    ctx.fillStyle = color;
    ctx.font = `${bold ? '700' : '500'} ${bold ? 22 : 18}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(label, padX, y);
    ctx.font = `${bold ? '700' : '600'} ${bold ? 22 : 18}px "JetBrains Mono", monospace`;
    ctx.fillText(val, width - padX - ctx.measureText(val).width, y);
    y += bold ? 36 : 30;
  };

  drawRow('Food Subtotal', `৳${order.subtotal}`);
  drawRow('Packaging Fee', `৳${order.packagingFee}`);
  drawRow(
    order.freeDeliveryApplied ? 'Delivery Fee (Free 3+ Packs)' : 'Delivery Fee',
    order.freeDeliveryApplied ? 'FREE (৳0)' : `৳${order.deliveryFee}`,
    false,
    order.freeDeliveryApplied ? '#15803D' : '#334155'
  );

  y += 4;
  drawDivider(ctx, y - 12, padX, width);
  y += 16;

  drawRow('Grand Total', `৳${order.totalAmount}`, true, '#0F172A');

  if (order.advancePaid > 0) {
    drawRow(
      `MFS Advance (${(order.mfsProvider || 'MFS').toUpperCase()}${order.mfsTrxId ? ` · ${order.mfsTrxId}` : ''})`,
      `-৳${order.advancePaid}`,
      false,
      '#15803D'
    );
  }

  // COD Due Highlight Bar
  y += 8;
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(padX, y, innerW, 66, 16);
  ctx.fill();

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    order.codDue > 0 ? 'Cash on Delivery Due (COD)' : 'Payment Complete',
    padX + 20,
    y + 40
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  const codStr = `৳${order.codDue}`;
  ctx.fillText(codStr, width - padX - 20 - ctx.measureText(codStr).width, y + 43);

  y += 98;
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 15px "Hind Siliguri", "Plus Jakarta Sans", sans-serif';
  const footerText = `ধন্যবাদ! খাবার সংক্রান্ত যেকোনো প্রয়োজনে কল করুন: ${brand.helpline}`;
  ctx.fillText(footerText, padX, y);

  // Trigger direct PNG download to device gallery / downloads
  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  const safeToken = order.boxToken.replace(/[^a-zA-Z0-9_-]/g, '');
  link.download = `Ghoroa-Invoice-${safeToken || order.id}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
