export interface InvoicePaginationOptions {
  hasShippingAddress: boolean;
  hasDiscount: boolean;
  hasRoundOff?: boolean;
}

export interface PageRange {
  start: number;
  end: number; // exclusive
}

export interface MeasuredLayoutHeights {
  pageInnerHeight: number;
  firstPageTopHeight: number;
  continuationTopHeight: number;
  summaryFooterHeight: number;
  continuedBarHeight: number;
  rowHeights: number[];
  safetyBuffer?: number;
}

export type InvoiceDensity = 'normal' | 'compact' | 'dense';

/**
 * Choose cell padding and typography density based on total item count
 * so typical invoices (up to ~18-20 items) fit comfortably on Page 1.
 */
export function getInvoiceDensity(itemCount: number): InvoiceDensity {
  if (itemCount <= 10) return 'normal';
  if (itemCount <= 14) return 'compact';
  return 'dense';
}

/**
 * Estimate initial item page ranges before DOM measurement.
 * Aims to keep all items on Page 1 whenever they fit within an A4 sheet.
 */
export function estimateInvoicePageRanges(
  items: { description?: string; item?: { name?: string } }[],
  options: InvoicePaginationOptions
): PageRange[] {
  const count = items.length;
  if (count === 0) {
    return [{ start: 0, end: 0 }];
  }

  const density = getInvoiceDensity(count);
  const charsPerLine = options.hasDiscount ? (density === 'dense' ? 42 : 36) : density === 'dense' ? 54 : 46;
  const lineHeight = density === 'normal' ? 15 : density === 'compact' ? 13 : 12;
  const rowBasePadding = density === 'normal' ? 12 : density === 'compact' ? 8 : 5;

  const rowHeights = items.map((item) => {
    const text = (item.description || item.item?.name || '').trim();
    const explicitLines = text ? text.split(/\r?\n/) : [''];
    let wrappedLines = 0;
    for (const seg of explicitLines) {
      wrappedLines += Math.max(1, Math.ceil(seg.length / charsPerLine));
    }
    return rowBasePadding + wrappedLines * lineHeight;
  });

  // A4 at 96 DPI with 6mm padding => ~1077px inner box height
  const pageInnerHeight = 1074;
  const firstPageTopHeight = options.hasShippingAddress ? 222 : 206;
  const continuationTopHeight = 148;
  const summaryFooterHeight = options.hasRoundOff ? 286 : 268;
  const continuedBarHeight = 36;

  return packPagesByMeasuredHeights({
    pageInnerHeight,
    firstPageTopHeight,
    continuationTopHeight,
    summaryFooterHeight,
    continuedBarHeight,
    rowHeights,
    safetyBuffer: 14,
  });
}

/**
 * Pack invoice item indices into A4 pages using exact pixel heights.
 * - Never splits a row across pages.
 * - Keeps all items on Page 1 whenever they fit alongside header + summary.
 * - Guarantees the summary/signature block never overflows the final page.
 */
export function packPagesByMeasuredHeights(params: MeasuredLayoutHeights): PageRange[] {
  const {
    pageInnerHeight,
    firstPageTopHeight,
    continuationTopHeight,
    summaryFooterHeight,
    continuedBarHeight,
    rowHeights,
    safetyBuffer = 10,
  } = params;

  const totalItems = rowHeights.length;
  if (totalItems === 0) {
    return [{ start: 0, end: 0 }];
  }

  const totalRowsHeight = rowHeights.reduce((sum, h) => sum + h, 0);

  // 1. Single-page check: fit everything on Page 1 whenever possible
  if (firstPageTopHeight + totalRowsHeight + summaryFooterHeight <= pageInnerHeight - safetyBuffer) {
    return [{ start: 0, end: totalItems }];
  }

  // 2. Multi-page packing
  const pages: PageRange[] = [];
  let cursor = 0;

  // Pack Page 1 (header + items + CONTINUED bar)
  const page1Budget = Math.max(80, pageInnerHeight - firstPageTopHeight - continuedBarHeight - safetyBuffer);
  let used = 0;
  let end = cursor;
  while (end < totalItems) {
    const nextH = rowHeights[end];
    if (end > cursor && used + nextH > page1Budget) {
      break;
    }
    used += nextH;
    end++;
  }
  pages.push({ start: cursor, end });
  cursor = end;

  // Pack subsequent pages
  while (cursor < totalItems) {
    const remainingHeight = rowHeights.slice(cursor).reduce((sum, h) => sum + h, 0);
    const lastPageBudget = Math.max(80, pageInnerHeight - continuationTopHeight - summaryFooterHeight - safetyBuffer);

    // If all remaining items + full invoice summary fit on this page, finish here
    if (remainingHeight <= lastPageBudget) {
      pages.push({ start: cursor, end: totalItems });
      cursor = totalItems;
      break;
    }

    // Otherwise pack a continuation page with CONTINUED bar
    const midPageBudget = Math.max(80, pageInnerHeight - continuationTopHeight - continuedBarHeight - safetyBuffer);
    let midUsed = 0;
    let midEnd = cursor;
    while (midEnd < totalItems) {
      const nextH = rowHeights[midEnd];
      if (midEnd > cursor && midUsed + nextH > midPageBudget) {
        break;
      }
      midUsed += nextH;
      midEnd++;
    }

    // Prevent leaving an empty items-less final page if midEnd consumed all rows
    // (because remainingHeight > lastPageBudget, the summary wouldn't fit on midEnd's page)
    if (midEnd === totalItems && midEnd - cursor > 1) {
      midEnd = totalItems - 1;
    }

    pages.push({ start: cursor, end: midEnd });
    cursor = midEnd;
  }

  // Safety check: if the last page still has more rows than fit with summary, spill trailing rows
  const lastPage = pages[pages.length - 1];
  const lastBudget = Math.max(
    80,
    pageInnerHeight -
      (pages.length === 1 ? firstPageTopHeight : continuationTopHeight) -
      summaryFooterHeight -
      safetyBuffer
  );
  const lastRowsHeight = rowHeights.slice(lastPage.start, lastPage.end).reduce((sum, h) => sum + h, 0);
  if (lastRowsHeight > lastBudget && lastPage.end - lastPage.start > 1) {
    let split = lastPage.start;
    let acc = 0;
    const prevBudget = Math.max(
      80,
      pageInnerHeight -
        (pages.length === 1 ? firstPageTopHeight : continuationTopHeight) -
        continuedBarHeight -
        safetyBuffer
    );
    while (split < lastPage.end - 1 && acc + rowHeights[split] <= prevBudget) {
      acc += rowHeights[split];
      split++;
    }
    if (split > lastPage.start) {
      const origEnd = lastPage.end;
      lastPage.end = split;
      pages.push({ start: split, end: origEnd });
    }
  }

  return pages;
}

export function arePageRangesEqual(a: PageRange[], b: PageRange[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].start !== b[i].start || a[i].end !== b[i].end) return false;
  }
  return true;
}
