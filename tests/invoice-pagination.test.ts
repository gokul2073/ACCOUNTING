import { describe, test, expect } from 'vitest';
import {
  estimateInvoicePageRanges,
  getInvoiceDensity,
  packPagesByMeasuredHeights,
} from '../lib/invoicePagination';

function makeItems(count: number, description = 'MS Conveyor Roller Assembly 150mm') {
  return Array.from({ length: count }, (_, idx) => ({
    description: `${description} #${idx + 1}`,
  }));
}

describe('Invoice A4 Pagination & Density Optimization', () => {
  test('fits 8, 12, and 18 items on a single Page 1 without unnecessary Page 2', () => {
    for (const count of [1, 8, 12, 18]) {
      const items = makeItems(count);
      const pagesWithoutShipping = estimateInvoicePageRanges(items, {
        hasShippingAddress: false,
        hasDiscount: false,
      });
      expect(pagesWithoutShipping).toEqual([{ start: 0, end: count }]);

      const pagesWithShipping = estimateInvoicePageRanges(items, {
        hasShippingAddress: true,
        hasDiscount: true,
      });
      expect(pagesWithShipping).toEqual([{ start: 0, end: count }]);
    }
  });

  test('fits 18 two-line items (like long flange descriptions) on Page 1', () => {
    const longDesc =
      'MS Flange size: 217mm ID x 287mm OD x 252mm PCD x 8 no of holes x 6mm Tk - Hole dia : 12 mm';
    const items = makeItems(18, longDesc);
    const pages = estimateInvoicePageRanges(items, {
      hasShippingAddress: false,
      hasDiscount: false,
    });
    expect(pages).toEqual([{ start: 0, end: 18 }]);
  });

  test('selects density tier intelligently by item count', () => {
    expect(getInvoiceDensity(5)).toBe('normal');
    expect(getInvoiceDensity(12)).toBe('compact');
    expect(getInvoiceDensity(18)).toBe('dense');
  });

  test('splits cleanly into multiple pages when items genuinely exceed A4 Page 1 height', () => {
    const items = makeItems(35, 'Heavy Duty Belt Conveyor Idler Frame with Bearings & Brackets');
    const pages = estimateInvoicePageRanges(items, {
      hasShippingAddress: true,
      hasDiscount: false,
    });

    expect(pages.length).toBeGreaterThan(1);
    expect(pages[0].start).toBe(0);
    expect(pages[pages.length - 1].end).toBe(35);

    // Verify contiguous non-overlapping ranges covering every item
    for (let i = 1; i < pages.length; i++) {
      expect(pages[i].start).toBe(pages[i - 1].end);
    }
  });

  test('packPagesByMeasuredHeights prevents summary overflow on last page', () => {
    const rowHeights = Array(18).fill(38); // 18 * 38 = 684px
    const pages = packPagesByMeasuredHeights({
      pageInnerHeight: 1070,
      firstPageTopHeight: 215,
      continuationTopHeight: 148,
      summaryFooterHeight: 270,
      continuedBarHeight: 36,
      rowHeights,
      safetyBuffer: 10,
    });

    // Page 1 budget with continuedBar = 1070 - 215 - 36 - 10 = 809px -> all 18 rows (684px) would fit without summary,
    // but with summary (684 + 270 + 215 = 1169 > 1060) it must split cleanly across 2 pages!
    expect(pages.length).toBe(2);
    expect(pages[0].end).toBe(pages[1].start);
    expect(pages[1].end).toBe(18);
  });
});
