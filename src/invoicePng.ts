import { noteMarker } from "../platform/shared/notes";
import {
  DEFAULT_INVOICE_LOGO,
  accentThemeVars,
  formatDisplayDate,
  formatExchangeRate,
  formatInvoiceMoney,
  type InvoiceComputed,
  type InvoiceItemStatus,
  type InvoiceTemplate,
} from "./invoiceModel";

export interface InvoiceRenderSpec {
  computed: InvoiceComputed;
  title: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  recipientName: string;
  recipientEmail: string;
  recipientPhone: string;
  senderName: string;
  senderDetails: string;
  footerNote: string;
  accentColor: string;
  logoSrc: string;
  showLogo: boolean;
  template: InvoiceTemplate;
  usdEgpRate: number;
  showNotes: boolean;
  showHistory: boolean;
  showBadges: boolean;
  showSummaryCards: boolean;
}

const FONT_BODY = '"DM Sans", "Cairo", "Segoe UI", sans-serif';
const FONT_DISPLAY = '"Space Grotesk", "DM Sans", "Cairo", "Segoe UI", sans-serif';

const COLORS = {
  ink: "#0f172a",
  muted: "#475569",
  subtle: "#64748b",
  line: "#e2e8f0",
  surface: "#f8fafc",
  paid: "#047857",
  paidBg: "#ecfdf5",
  paidBorder: "#a7f3d0",
  partial: "#b45309",
  partialBg: "#fffbeb",
  partialBorder: "#fde68a",
  unpaid: "#be123c",
  unpaidBg: "#fff1f2",
  unpaidBorder: "#fecdd3",
};

const STATUS_LABEL: Record<InvoiceItemStatus, string> = {
  paid: "Paid",
  partial: "Partial",
  unpaid: "Unpaid",
};

const OVERALL_LABEL: Record<InvoiceItemStatus, string> = {
  paid: "PAID IN FULL",
  partial: "PARTIALLY PAID",
  unpaid: "PAYMENT DUE",
};

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillStrokeRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
  lineWidth = 1
) {
  roundRectPath(ctx, x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const paragraphs = clean.split(/\r?\n/);
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const next = `${current} ${words[i]}`;
      if (ctx.measureText(next).width <= maxWidth) {
        current = next;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    lines.push(current);
  }
  return lines;
}

function stripBoldMarkers(text: string) {
  const parts = text.split("**");
  if (parts.length % 2 === 0) parts[parts.length - 1] = `**${parts[parts.length - 1]}`;
  return parts.join("");
}

interface ParsedNoteLine {
  marker?: string;
  isTask?: boolean;
  done?: boolean;
  heading?: boolean;
  text: string;
}

function parseItemNotes(text?: string, projectNotes?: { text: string; done: boolean }[]): ParsedNoteLine[] {
  if (projectNotes && projectNotes.length > 0) {
    return projectNotes.map(note => ({
      isTask: true,
      done: note.done,
      text: stripBoldMarkers(note.text.replace(/\r?\n+/g, " · ").trim()),
    }));
  }
  const clean = (text || "").trim();
  if (!clean) return [];
  return clean
    .split(/\r?\n/)
    .filter(line => line.trim().length > 0)
    .map(line => {
      const prefix = line.match(noteMarker)?.[0] ?? "";
      const isTask = prefix.includes("[");
      const done = isTask && /x/i.test(prefix);
      const heading = prefix.startsWith("#");
      const marker = !isTask && !heading && prefix ? (prefix.length === 2 ? "•" : prefix.trim()) : undefined;
      return {
        marker,
        isTask,
        done,
        heading,
        text: stripBoldMarkers(line.slice(prefix.length).trim()),
      };
    });
}

async function loadSafeImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return null;
  let resolved = src;
  if (!src.startsWith("data:")) {
    try {
      const response = await fetch(src);
      if (response.ok) {
        const blob = await response.blob();
        resolved = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : src);
          reader.onerror = () => reject(new Error("read failed"));
          reader.readAsDataURL(blob);
        });
      }
    } catch {
      // Keep original src as fallback.
    }
  }
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = resolved;
  });
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  label: string,
  centerX: number,
  centerY: number,
  bg: string,
  fg: string,
  border?: string,
  font = `700 10.5px ${FONT_BODY}`,
  padX = 10,
  height = 22
) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  const metrics = ctx.measureText(label);
  const w = metrics.width + padX * 2;
  const x = centerX - w / 2;
  const y = centerY - height / 2;
  fillStrokeRect(ctx, x, y, w, height, height / 2, bg, border, 1);
  ctx.fillStyle = fg;
  if (typeof metrics.actualBoundingBoxAscent === "number" && typeof metrics.actualBoundingBoxDescent === "number") {
    const opticalY = centerY + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
    ctx.fillText(label, centerX, opticalY);
  } else {
    ctx.textBaseline = "middle";
    ctx.fillText(label, centerX, centerY);
  }
  ctx.restore();
}

function drawCoverLogo(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, size: number, radius: number, borderColor?: string) {
  ctx.save();
  roundRectPath(ctx, x, y, size, size, radius);
  ctx.clip();
  const iw = img.naturalWidth || img.width || size;
  const ih = img.naturalHeight || img.height || size;
  const scale = Math.max(size / iw, size / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
  ctx.restore();
  if (borderColor) {
    roundRectPath(ctx, x, y, size, size, radius);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
}

function renderPass(
  ctx: CanvasRenderingContext2D,
  spec: InvoiceRenderSpec,
  logoImg: HTMLImageElement | null,
  dryRun: boolean
): number {
  const { computed, template, accentColor, showLogo, showSummaryCards, showNotes, showHistory, showBadges } = spec;
  const { items, payments, totals, currency, hasConversion, hasIncoming, hasOutgoing } = computed;
  const vars = accentThemeVars(accentColor);
  const accent = vars["--inv-accent"];
  const accentText = vars["--inv-accent-text"];
  const accentSoft = vars["--inv-accent-soft"];
  const accentBorder = vars["--inv-accent-border"];
  const bannerInk = vars["--inv-banner-ink"];
  const bannerMuted = vars["--inv-banner-muted"];

  const W = 794;
  const padX = 36;
  const contentW = W - padX * 2;
  const paidLabel = hasOutgoing && !hasIncoming ? "Paid" : "Received";
  const remainingLabel = totals.remainingCents <= 0 ? "Settled" : hasOutgoing && !hasIncoming ? "Remaining to pay" : "Balance due";
  const showPersonColumn = !spec.recipientName.trim() && new Set(items.map(item => item.person).filter(Boolean)).size > 1;
  const displayTitle = (spec.title.trim() || computed.suggestedTitle).toUpperCase();
  const senderTitle = spec.senderName.trim() || "WorkflowY";
  const senderLines = spec.senderDetails.split(/\r?\n/).map(s => s.trim()).filter(Boolean);

  if (!dryRun) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, ctx.canvas.height);
  }

  let y = 0;

  // Top bar for Modern
  if (template === "modern") {
    if (!dryRun) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, 5);
    }
    y = 32;
  } else if (template === "minimal") {
    y = 30;
  }

  // Header
  const logoSize = 44;
  const senderMetaH = senderLines.length * 16;
  const leftBlockH = Math.max(showLogo && logoImg ? logoSize : 24, 26 + (senderMetaH ? senderMetaH + 3 : 0));
  const rightBlockH = 14 + (spec.invoiceNumber.trim() ? 24 : 0) + (showBadges ? 26 : 0);
  const headerContentH = Math.max(leftBlockH, rightBlockH);

  if (template === "bold") {
    const bannerH = headerContentH + 46;
    if (!dryRun) {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, W, bannerH);
    }
    const midY = bannerH / 2;
    const textX = padX + (showLogo && logoImg ? logoSize + 14 : 0);
    if (!dryRun) {
      if (showLogo && logoImg) {
        drawCoverLogo(ctx, logoImg, padX, midY - logoSize / 2, logoSize, 10, "rgba(255,255,255,0.32)");
      }
      const textBlockH = 22 + (senderLines.length ? senderLines.length * 16 + 4 : 0);
      let ty = midY - textBlockH / 2;
      ctx.fillStyle = bannerInk;
      ctx.font = `700 20px ${FONT_DISPLAY}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(senderTitle, textX, ty);
      ty += 25;
      ctx.fillStyle = bannerMuted;
      ctx.font = `500 11.5px ${FONT_BODY}`;
      for (const line of senderLines) {
        ctx.fillText(line, textX, ty);
        ty += 16;
      }

      // Right side of Bold header
      let ry = midY - rightBlockH / 2;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillStyle = bannerMuted;
      ctx.font = `700 11px ${FONT_DISPLAY}`;
      ctx.fillText(displayTitle, W - padX, ry);
      ry += 16;
      if (spec.invoiceNumber.trim()) {
        ctx.fillStyle = bannerInk;
        ctx.font = `700 17px ${FONT_BODY}`;
        ctx.fillText(`#${spec.invoiceNumber.trim()}`, W - padX, ry);
        ry += 25;
      }
      if (showBadges) {
        const badgeLabel = OVERALL_LABEL[totals.overallStatus];
        ctx.font = `700 10px ${FONT_BODY}`;
        const bw = ctx.measureText(badgeLabel).width + 20;
        drawBadge(
          ctx,
          badgeLabel,
          W - padX - bw / 2,
          ry + 10,
          vars["--inv-banner-pill-bg"],
          bannerInk,
          vars["--inv-banner-pill-border"],
          `700 10px ${FONT_BODY}`,
          10,
          21
        );
      }
    }
    y = bannerH + 22;
  } else {
    const midY = y + headerContentH / 2;
    const textX = padX + (showLogo && logoImg ? logoSize + 14 : 0);
    if (!dryRun) {
      if (showLogo && logoImg) {
        drawCoverLogo(ctx, logoImg, padX, midY - logoSize / 2, logoSize, 10, COLORS.line);
      }
      const textBlockH = 22 + (senderLines.length ? senderLines.length * 16 + 4 : 0);
      let ty = midY - textBlockH / 2;
      ctx.fillStyle = COLORS.ink;
      ctx.font = `700 20px ${FONT_DISPLAY}`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(senderTitle, textX, ty);
      ty += 25;
      ctx.fillStyle = COLORS.muted;
      ctx.font = `500 11.5px ${FONT_BODY}`;
      for (const line of senderLines) {
        ctx.fillText(line, textX, ty);
        ty += 16;
      }

      let ry = midY - rightBlockH / 2;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillStyle = accentText;
      ctx.font = `700 11px ${FONT_DISPLAY}`;
      ctx.fillText(displayTitle, W - padX, ry);
      ry += 16;
      if (spec.invoiceNumber.trim()) {
        ctx.fillStyle = COLORS.ink;
        ctx.font = `700 17px ${FONT_BODY}`;
        ctx.fillText(`#${spec.invoiceNumber.trim()}`, W - padX, ry);
        ry += 25;
      }
      if (showBadges) {
        const st = totals.overallStatus;
        const badgeLabel = OVERALL_LABEL[st];
        const bg = st === "paid" ? COLORS.paidBg : st === "partial" ? COLORS.partialBg : COLORS.unpaidBg;
        const fg = st === "paid" ? COLORS.paid : st === "partial" ? COLORS.partial : COLORS.unpaid;
        const bd = st === "paid" ? COLORS.paidBorder : st === "partial" ? COLORS.partialBorder : COLORS.unpaidBorder;
        ctx.font = `700 10px ${FONT_BODY}`;
        const bw = ctx.measureText(badgeLabel).width + 20;
        drawBadge(ctx, badgeLabel, W - padX - bw / 2, ry + 10, bg, fg, bd, `700 10px ${FONT_BODY}`, 10, 21);
      }
    }
    y += headerContentH + 18;
    if (!dryRun) {
      ctx.strokeStyle = template === "minimal" ? COLORS.ink : COLORS.line;
      ctx.lineWidth = template === "minimal" ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
    }
    y += 20;
  }

  // Meta grid (Bill To + Dates)
  const recipientDisplay = spec.recipientName.trim() || (showPersonColumn ? "Multiple contacts" : items[0]?.person || "Client");
  const clientMetaLines = [spec.recipientEmail.trim(), spec.recipientPhone.trim()].filter(Boolean);
  const dateRows: [string, string][] = [];
  if (spec.issueDate) dateRows.push(["Issue date", formatDisplayDate(spec.issueDate)]);
  if (spec.dueDate) dateRows.push(["Due date", formatDisplayDate(spec.dueDate)]);
  dateRows.push(["Currency", `${currency}${hasConversion ? ` · 1 USD = ${formatExchangeRate(spec.usdEgpRate)}` : ""}`]);
  dateRows.push(["Items", String(totals.itemCount)]);

  const leftMetaH = 16 + 22 + clientMetaLines.length * 17;
  const rightMetaH = dateRows.length * 20;
  if (!dryRun) {
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = COLORS.subtle;
    ctx.font = `700 10px ${FONT_BODY}`;
    ctx.fillText(hasOutgoing && !hasIncoming ? "PAYABLE TO" : "BILL TO", padX, y);
    ctx.fillStyle = COLORS.ink;
    ctx.font = `700 15.5px ${FONT_BODY}`;
    ctx.fillText(recipientDisplay, padX, y + 17);
    ctx.fillStyle = COLORS.muted;
    ctx.font = `500 12px ${FONT_BODY}`;
    clientMetaLines.forEach((line, idx) => ctx.fillText(line, padX, y + 40 + idx * 17));

    const metaLeftX = W - padX - 245;
    dateRows.forEach(([label, val], idx) => {
      const rowY = y + idx * 20;
      ctx.textAlign = "left";
      ctx.fillStyle = COLORS.subtle;
      ctx.font = `600 12px ${FONT_BODY}`;
      ctx.fillText(label, metaLeftX, rowY);
      ctx.textAlign = "right";
      ctx.fillStyle = COLORS.ink;
      ctx.font = `700 12px ${FONT_BODY}`;
      ctx.fillText(val, W - padX, rowY);
    });
  }
  y += Math.max(leftMetaH, rightMetaH) + 20;

  // KPI summary cards
  if (showSummaryCards) {
    const cards: { label: string; value: string; bg: string; border: string; labelColor: string; valueColor: string }[] = [
      {
        label: "TOTAL",
        value: formatInvoiceMoney(totals.totalCents, currency),
        bg: template === "minimal" ? "#ffffff" : COLORS.surface,
        border: COLORS.line,
        labelColor: COLORS.subtle,
        valueColor: COLORS.ink,
      },
      {
        label: paidLabel.toUpperCase(),
        value: formatInvoiceMoney(totals.paidCents, currency),
        bg: template === "minimal" ? "#ffffff" : COLORS.surface,
        border: COLORS.line,
        labelColor: COLORS.subtle,
        valueColor: COLORS.paid,
      },
    ];
    if (totals.discountCents > 0) {
      cards.push({
        label: "DISCOUNTS",
        value: `−${formatInvoiceMoney(totals.discountCents, currency)}`,
        bg: template === "minimal" ? "#ffffff" : COLORS.surface,
        border: COLORS.line,
        labelColor: COLORS.subtle,
        valueColor: COLORS.ink,
      });
    }
    const isDue = totals.remainingCents > 0;
    cards.push({
      label: remainingLabel.toUpperCase(),
      value: formatInvoiceMoney(totals.remainingCents, currency),
      bg: template === "minimal" ? "#ffffff" : isDue ? accentSoft : COLORS.paidBg,
      border: template === "minimal" ? COLORS.ink : isDue ? accentBorder : COLORS.paidBorder,
      labelColor: isDue ? accentText : COLORS.paid,
      valueColor: isDue ? accentText : COLORS.paid,
    });

    const gap = 10;
    const cardW = (contentW - gap * (cards.length - 1)) / cards.length;
    const cardH = 58;
    if (!dryRun) {
      cards.forEach((card, i) => {
        const cx = padX + i * (cardW + gap);
        fillStrokeRect(ctx, cx, y, cardW, cardH, 9, card.bg, card.border, 1);
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillStyle = card.labelColor;
        ctx.font = `700 10px ${FONT_BODY}`;
        ctx.fillText(card.label, cx + 13, y + 11);
        ctx.fillStyle = card.valueColor;
        ctx.font = `700 17px ${FONT_DISPLAY}`;
        ctx.fillText(card.value, cx + 13, y + 28);
      });
    }
    y += cardH + 22;
  }

  // Items table
  const colNumW = 28;
  const colStatusW = showBadges ? 88 : 0;
  const colMoneyW = 92;
  const colDescW = contentW - colNumW - colStatusW - colMoneyW * 3 - 12;
  const xNum = padX + 8;
  const xDesc = padX + colNumW + 6;
  const xStatusCenter = xDesc + colDescW + colStatusW / 2 + 6;
  const xRemCenter = W - padX - colMoneyW / 2;
  const xPaidCenter = xRemCenter - colMoneyW;
  const xTotalCenter = xPaidCenter - colMoneyW;

  const headH = 31;
  if (!dryRun) {
    if (template !== "minimal") {
      ctx.fillStyle = COLORS.surface;
      ctx.fillRect(padX, y, contentW, headH);
    }
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(W - padX, y);
    ctx.stroke();

    ctx.strokeStyle = template === "minimal" ? COLORS.ink : COLORS.line;
    ctx.lineWidth = template === "minimal" ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(padX, y + headH);
    ctx.lineTo(W - padX, y + headH);
    ctx.stroke();

    ctx.fillStyle = COLORS.subtle;
    ctx.font = `700 10.5px ${FONT_BODY}`;
    ctx.textBaseline = "middle";
    const hy = y + headH / 2 + 0.5;
    ctx.textAlign = "left";
    ctx.fillText("#", xNum, hy);
    ctx.fillText("DESCRIPTION", xDesc, hy);
    ctx.textAlign = "center";
    if (showBadges) ctx.fillText("STATUS", xStatusCenter, hy);
    ctx.fillText("TOTAL", xTotalCenter, hy);
    ctx.fillText(paidLabel.toUpperCase(), xPaidCenter, hy);
    ctx.fillText("REMAINING", xRemCenter, hy);
  }
  y += headH;

  items.forEach((item, index) => {
    const subParts = [
      showPersonColumn && item.person ? item.person : "",
      item.title.trim().toLowerCase() !== item.kindLabel.trim().toLowerCase() ? item.kindLabel : "",
      item.dueDate && item.status !== "paid" ? `Due ${formatDisplayDate(item.dueDate)}` : "",
    ].filter(Boolean);
    const subtitle = subParts.join(" · ");

    ctx.font = `700 13.5px ${FONT_BODY}`;
    const titleLines = wrapText(ctx, item.title, colDescW);
    const parsedNotes = showNotes ? parseItemNotes(item.notes, item.projectNotes) : [];

    const noteWrapped: { meta: ParsedNoteLine; lines: string[] }[] = [];
    ctx.font = `500 11.5px ${FONT_BODY}`;
    for (const note of parsedNotes) {
      const wrapped = wrapText(ctx, note.text, colDescW - 28);
      if (wrapped.length) noteWrapped.push({ meta: note, lines: wrapped });
    }

    const titleH = Math.max(1, titleLines.length) * 18;
    const subH = subtitle ? 16 : 0;
    const notesH = noteWrapped.length > 0 ? 8 + noteWrapped.reduce((sum, n) => sum + n.lines.length * 16 + 2, 0) : 0;
    const descBlockH = titleH + subH + notesH;
    const rowH = Math.max(44, descBlockH + 20);
    const midY = y + rowH / 2;

    if (!dryRun) {
      // # vertically centered
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = COLORS.subtle;
      ctx.font = `600 12.5px ${FONT_BODY}`;
      ctx.fillText(String(index + 1), xNum, midY);

      // Description block vertically centered in row
      let dy = midY - descBlockH / 2;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.ink;
      ctx.font = `700 13.5px ${FONT_BODY}`;
      for (const line of titleLines) {
        ctx.fillText(line, xDesc, dy);
        dy += 18;
      }
      if (subtitle) {
        ctx.fillStyle = COLORS.subtle;
        ctx.font = `500 11px ${FONT_BODY}`;
        ctx.fillText(subtitle, xDesc, dy + 1);
        dy += 16;
      }
      if (noteWrapped.length > 0) {
        dy += 6;
        const noteStartY = dy;
        for (const entry of noteWrapped) {
          const nx = xDesc + 10;
          if (entry.meta.isTask) {
            fillStrokeRect(ctx, nx, dy + 2, 11, 11, 2.5, entry.meta.done ? accentSoft : "#ffffff", accentText, 1.3);
            if (entry.meta.done) {
              ctx.strokeStyle = accentText;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(nx + 2.5, dy + 7.5);
              ctx.lineTo(nx + 4.8, dy + 9.8);
              ctx.lineTo(nx + 8.6, dy + 4.8);
              ctx.stroke();
            }
          } else if (entry.meta.marker) {
            ctx.fillStyle = accentText;
            ctx.font = `700 11.5px ${FONT_BODY}`;
            ctx.fillText(entry.meta.marker, nx, dy);
          }
          const textIndent = entry.meta.isTask ? 17 : entry.meta.marker ? Math.max(14, ctx.measureText(entry.meta.marker).width + 5) : 0;
          ctx.fillStyle = entry.meta.heading ? COLORS.ink : COLORS.muted;
          ctx.font = `${entry.meta.heading ? 700 : 500} 11.5px ${FONT_BODY}`;
          for (const nl of entry.lines) {
            ctx.fillText(nl, nx + textIndent, dy);
            dy += 16;
          }
          dy += 2;
        }
        // Left vertical rule for notes
        ctx.strokeStyle = COLORS.line;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(xDesc + 2, noteStartY);
        ctx.lineTo(xDesc + 2, dy - 3);
        ctx.stroke();
      }

      // Status pill vertically centered
      if (showBadges) {
        const bg = item.status === "paid" ? COLORS.paidBg : item.status === "partial" ? COLORS.partialBg : COLORS.unpaidBg;
        const fg = item.status === "paid" ? COLORS.paid : item.status === "partial" ? COLORS.partial : COLORS.unpaid;
        drawBadge(ctx, STATUS_LABEL[item.status], xStatusCenter, midY, bg, fg);
      }

      // Money columns centered directly under their headers
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const totalStr = formatInvoiceMoney(item.totalCents, currency);
      if (item.converted) {
        ctx.fillStyle = COLORS.ink;
        ctx.font = `600 13px ${FONT_BODY}`;
        ctx.fillText(totalStr, xTotalCenter, midY - 7);
        ctx.fillStyle = COLORS.subtle;
        ctx.font = `500 10.5px ${FONT_BODY}`;
        ctx.fillText(formatInvoiceMoney(item.originalTotalCents, item.originalCurrency), xTotalCenter, midY + 9);
      } else {
        ctx.fillStyle = COLORS.ink;
        ctx.font = `600 13px ${FONT_BODY}`;
        ctx.fillText(totalStr, xTotalCenter, midY);
      }

      const paidStr = formatInvoiceMoney(item.paidCents, currency);
      if (item.discountCents > 0) {
        ctx.fillStyle = COLORS.paid;
        ctx.font = `600 13px ${FONT_BODY}`;
        ctx.fillText(paidStr, xPaidCenter, midY - 7);
        ctx.fillStyle = COLORS.subtle;
        ctx.font = `500 10.5px ${FONT_BODY}`;
        ctx.fillText(`Disc. ${formatInvoiceMoney(item.discountCents, currency)}`, xPaidCenter, midY + 9);
      } else {
        ctx.fillStyle = COLORS.paid;
        ctx.font = `600 13px ${FONT_BODY}`;
        ctx.fillText(paidStr, xPaidCenter, midY);
      }

      ctx.fillStyle = item.remainingCents > 0 ? COLORS.ink : COLORS.subtle;
      ctx.font = `${item.remainingCents > 0 ? 700 : 600} 13px ${FONT_BODY}`;
      ctx.fillText(formatInvoiceMoney(item.remainingCents, currency), xRemCenter, midY);

      // Row divider
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, y + rowH);
      ctx.lineTo(W - padX, y + rowH);
      ctx.stroke();
    }
    y += rowH;
  });

  // Payment history section
  if (showHistory && payments.length > 0) {
    y += 22;
    if (!dryRun) {
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.subtle;
      ctx.font = `700 11px ${FONT_BODY}`;
      ctx.fillText("PAYMENT HISTORY", padX, y);
    }
    y += 20;

    const hHead = 28;
    const xDate = padX + 8;
    const xEntry = padX + 94;
    const xType = W - padX - 210;
    const xAmt = W - padX - 8;

    if (!dryRun) {
      if (template !== "minimal") {
        ctx.fillStyle = COLORS.surface;
        ctx.fillRect(padX, y, contentW, hHead);
      }
      ctx.strokeStyle = COLORS.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.moveTo(padX, y + hHead);
      ctx.lineTo(W - padX, y + hHead);
      ctx.stroke();

      ctx.fillStyle = COLORS.subtle;
      ctx.font = `700 10px ${FONT_BODY}`;
      ctx.textBaseline = "middle";
      const hy = y + hHead / 2 + 0.5;
      ctx.textAlign = "left";
      ctx.fillText("DATE", xDate, hy);
      ctx.fillText("ENTRY", xEntry, hy);
      ctx.fillText("TYPE", xType, hy);
      ctx.textAlign = "right";
      ctx.fillText("AMOUNT", xAmt, hy);
    }
    y += hHead;

    for (const record of payments) {
      const rh = record.note || record.converted ? 42 : 34;
      const midY = y + rh / 2;
      if (!dryRun) {
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.muted;
        ctx.font = `500 12px ${FONT_BODY}`;
        ctx.fillText(record.date ? formatDisplayDate(record.date) : "—", xDate, midY);

        ctx.fillStyle = COLORS.ink;
        ctx.font = `600 12px ${FONT_BODY}`;
        if (record.note) {
          ctx.fillText(record.itemTitle, xEntry, midY - 7);
          ctx.fillStyle = COLORS.subtle;
          ctx.font = `500 11px ${FONT_BODY}`;
          ctx.fillText(record.note, xEntry, midY + 8);
        } else {
          ctx.fillText(record.itemTitle, xEntry, midY);
        }

        const tagLabel = record.kind === "discount" ? "Discount" : record.kind === "marked-paid" ? "Settled" : record.incoming ? "Received" : "Paid";
        const tagBg = record.kind === "discount" ? COLORS.partialBg : COLORS.paidBg;
        const tagFg = record.kind === "discount" ? COLORS.partial : COLORS.paid;
        ctx.font = `700 10.5px ${FONT_BODY}`;
        const tw = ctx.measureText(tagLabel).width + 16;
        drawBadge(ctx, tagLabel, xType + tw / 2, midY, tagBg, tagFg, undefined, `700 10.5px ${FONT_BODY}`, 8, 20);

        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillStyle = COLORS.ink;
        ctx.font = `600 12.5px ${FONT_BODY}`;
        if (record.converted) {
          ctx.fillText(formatInvoiceMoney(record.amountCents, currency), xAmt, midY - 7);
          ctx.fillStyle = COLORS.subtle;
          ctx.font = `500 10.5px ${FONT_BODY}`;
          ctx.fillText(formatInvoiceMoney(record.originalAmountCents, record.originalCurrency), xAmt, midY + 8);
        } else {
          ctx.fillText(formatInvoiceMoney(record.amountCents, currency), xAmt, midY);
        }

        ctx.strokeStyle = COLORS.line;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padX, y + rh);
        ctx.lineTo(W - padX, y + rh);
        ctx.stroke();
      }
      y += rh;
    }
  }

  // Bottom summary & notes
  y += 22;
  const totalsW = 285;
  const notesW = contentW - totalsW - 24;
  ctx.font = `500 12px ${FONT_BODY}`;
  const footerLines = spec.footerNote.trim() ? wrapText(ctx, spec.footerNote.trim(), notesW - 28) : [];
  const termsH = footerLines.length ? 34 + footerLines.length * 18 : 0;

  const summaryRows: { label: string; value: string; color?: string }[] = [
    { label: "Subtotal", value: formatInvoiceMoney(totals.totalCents, currency) },
  ];
  if (totals.discountCents > 0) {
    summaryRows.push({ label: "Discounts", value: `−${formatInvoiceMoney(totals.discountCents, currency)}` });
  }
  summaryRows.push({ label: paidLabel, value: `−${formatInvoiceMoney(totals.paidCents, currency)}`, color: COLORS.paid });
  const totalsH = 26 + summaryRows.length * 24 + 34;

  if (!dryRun) {
    if (footerLines.length) {
      fillStrokeRect(ctx, padX, y, notesW, termsH, 8, COLORS.surface, COLORS.line, 1);
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.subtle;
      ctx.font = `700 10px ${FONT_BODY}`;
      ctx.fillText("NOTES & PAYMENT INSTRUCTIONS", padX + 14, y + 12);
      ctx.fillStyle = COLORS.muted;
      ctx.font = `500 12px ${FONT_BODY}`;
      footerLines.forEach((line, i) => ctx.fillText(line, padX + 14, y + 30 + i * 18));
    }

    const tx = W - padX - totalsW;
    fillStrokeRect(ctx, tx, y, totalsW, totalsH, 9, COLORS.surface, COLORS.line, 1);
    let sy = y + 15;
    summaryRows.forEach(row => {
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillStyle = COLORS.muted;
      ctx.font = `600 12.5px ${FONT_BODY}`;
      ctx.fillText(row.label, tx + 16, sy);
      ctx.textAlign = "right";
      ctx.fillStyle = row.color ?? COLORS.ink;
      ctx.font = `700 12.5px ${FONT_BODY}`;
      ctx.fillText(row.value, tx + totalsW - 16, sy);
      sy += 24;
    });
    ctx.strokeStyle = accentBorder;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(tx + 16, sy + 2);
    ctx.lineTo(tx + totalsW - 16, sy + 2);
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = accentText;
    ctx.font = `800 15px ${FONT_BODY}`;
    ctx.fillText(remainingLabel, tx + 16, sy + 12);
    ctx.textAlign = "right";
    ctx.fillText(formatInvoiceMoney(totals.remainingCents, currency), tx + totalsW - 16, sy + 12);
  }

  y += Math.max(termsH, totalsH) + 26;

  // Footer
  if (!dryRun) {
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(W - padX, y);
    ctx.stroke();

    ctx.textBaseline = "top";
    ctx.fillStyle = COLORS.subtle;
    ctx.font = `500 11px ${FONT_BODY}`;
    ctx.textAlign = "left";
    ctx.fillText(senderTitle, padX, y + 12);
    ctx.textAlign = "right";
    const rightFoot = `${spec.invoiceNumber.trim() ? `#${spec.invoiceNumber.trim()} · ` : ""}${spec.issueDate ? formatDisplayDate(spec.issueDate) : ""}`;
    ctx.fillText(rightFoot, W - padX, y + 12);
  }

  return Math.ceil(y + 40);
}

export async function renderInvoicePngBlob(spec: InvoiceRenderSpec): Promise<Blob> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }
  const logoImg = spec.showLogo ? await loadSafeImage(spec.logoSrc || DEFAULT_INVOICE_LOGO) : null;
  const measureCanvas = document.createElement("canvas");
  measureCanvas.width = 794;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext("2d");
  if (!mctx) throw new Error("Canvas rendering is unavailable.");

  const logicalHeight = renderPass(mctx, spec, logoImg, true);
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = 794 * scale;
  canvas.height = logicalHeight * scale;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas rendering is unavailable.");

  ctx.scale(scale, scale);
  renderPass(ctx, spec, logoImg, false);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode PNG image."));
    }, "image/png");
  });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".png") ? filename : `${filename}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
