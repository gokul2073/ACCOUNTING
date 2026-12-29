/**
 * Centralized Indian GST Engine
 * Calculates CGST, SGST, IGST based on Intra-State vs Inter-State rules
 */

export interface IndianStateInfo {
  code: string;
  name: string;
}

export const INDIAN_STATES: IndianStateInfo[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
];

const STATE_ALIASES: Record<string, string> = {
  'j&k': '01',
  'jammu & kashmir': '01',
  'jammu and kashmir': '01',
  'uttaranchal': '05',
  'nct of delhi': '07',
  'new delhi': '07',
  'orissa': '21',
  'pondicherry': '34',
  'tamilnadu': '33',
  'tn': '33',
  'ka': '29',
  'mh': '27',
  'dl': '07',
  'kl': '32',
  'ap': '37',
  'ts': '36',
  'gj': '24',
  'rj': '08',
  'up': '09',
  'wb': '19',
  'hr': '06',
  'pb': '03',
  'mp': '23',
};

export interface GstItemInput {
  taxableValue: number;
  gstRate: number; // e.g. 5, 12, 18, 28
}

export interface GstCalculationResult {
  isInterState: boolean;
  taxableAmount: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  grandTotal: number;
}

/**
 * Normalize an Indian GST state code or state name to a 2-digit GST state code (when known)
 * or lowercase trimmed string for reliable comparison.
 */
export function normalizeStateIdentifier(value?: string | null): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (!trimmed) return '';

  // Numeric GST state code (e.g. "7" -> "07", "33" -> "33")
  if (/^\d{1,2}$/.test(trimmed)) {
    return trimmed.padStart(2, '0');
  }

  const lower = trimmed.toLowerCase().replace(/\s+/g, ' ');
  if (STATE_ALIASES[lower]) {
    return STATE_ALIASES[lower];
  }

  const byName = INDIAN_STATES.find((s) => s.name.toLowerCase() === lower);
  if (byName) {
    return byName.code;
  }

  return lower;
}

/**
 * Resolve standardized state name and 2-digit GST state code from either field.
 */
export function resolveStateInfo(
  state?: string | null,
  stateCode?: string | null
): { state: string; stateCode: string } {
  const codeCandidate = normalizeStateIdentifier(stateCode);
  const nameCandidate = normalizeStateIdentifier(state);

  const resolvedCode =
    (/^\d{2}$/.test(codeCandidate) ? codeCandidate : '') ||
    (/^\d{2}$/.test(nameCandidate) ? nameCandidate : '');

  const matched = resolvedCode
    ? INDIAN_STATES.find((s) => s.code === resolvedCode)
    : undefined;

  return {
    state: matched?.name || state?.trim() || '',
    stateCode: resolvedCode || codeCandidate || nameCandidate,
  };
}

/**
 * Determine if a transaction is Inter-State based on Company vs Party State Codes or Names.
 * Same state -> false (Intra-State: CGST + SGST)
 * Different state -> true (Inter-State: IGST)
 */
export function isInterStateTransaction(
  companyStateOrCode?: string | null,
  partyStateOrCode?: string | null
): boolean {
  const companyNorm = normalizeStateIdentifier(companyStateOrCode);
  const partyNorm = normalizeStateIdentifier(partyStateOrCode);
  if (!companyNorm || !partyNorm) return false;
  return companyNorm !== partyNorm;
}

/**
 * Calculate GST for a single line item or total taxable value
 */
export function calculateGst(
  companyStateOrCode: string,
  partyStateOrCode: string,
  taxableValue: number,
  gstRate: number
): GstCalculationResult {
  const safeTaxable = Math.max(0, Number(taxableValue) || 0);
  const safeRate = Math.max(0, Number(gstRate) || 0);
  const isInterState = isInterStateTransaction(companyStateOrCode, partyStateOrCode);

  let cgstRate = 0;
  let sgstRate = 0;
  let igstRate = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (isInterState) {
    igstRate = safeRate;
    igstAmount = Number(((safeTaxable * igstRate) / 100).toFixed(2));
  } else {
    cgstRate = safeRate / 2;
    sgstRate = safeRate / 2;
    cgstAmount = Number(((safeTaxable * cgstRate) / 100).toFixed(2));
    sgstAmount = Number(((safeTaxable * sgstRate) / 100).toFixed(2));
  }

  const totalTax = Number((cgstAmount + sgstAmount + igstAmount).toFixed(2));
  const grandTotal = Number((safeTaxable + totalTax).toFixed(2));

  return {
    isInterState,
    taxableAmount: Number(safeTaxable.toFixed(2)),
    cgstRate,
    sgstRate,
    igstRate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax,
    grandTotal,
  };
}

/**
 * Helper to round off amounts
 */
export function calculateRoundOff(totalAmount: number): { roundedTotal: number; roundOffAmount: number } {
  const roundedTotal = Math.round(totalAmount);
  const roundOffAmount = Number((roundedTotal - totalAmount).toFixed(2));
  return { roundedTotal, roundOffAmount };
}

export interface GstDocumentLineInput {
  quantity: number;
  rate: number;
  discount?: number;
  gstRate: number;
}

export interface ComputedGstLine<T extends GstDocumentLineInput> {
  raw: T;
  itemSubtotal: number;
  discount: number;
  taxableValue: number;
  gstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface ComputedGstDocument<T extends GstDocumentLineInput> {
  isInterState: boolean;
  companyStateCode: string;
  partyStateCode: string;
  subtotal: number;
  discountTotal: number;
  productTaxable: number;
  transportCharge: number;
  transportGstRate: number;
  taxableAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalTax: number;
  grandTotal: number;
  lines: ComputedGstLine<T>[];
}

/**
 * Shared item-level + transport-level GST calculation for Invoices, Orders, Quotations, and Bills.
 * Applies discounts before GST, determines Intra-State (CGST+SGST) vs Inter-State (IGST),
 * and enforces 2-decimal precision.
 */
export function computeGstDocument<T extends GstDocumentLineInput>(params: {
  companyStateOrCode?: string | null;
  partyStateOrCode?: string | null;
  items: T[];
  discountMode?: 'TOTAL' | 'PER_UNIT';
  transportCharge?: number;
  transportGstRate?: number;
}): ComputedGstDocument<T> {
  const companyNorm = normalizeStateIdentifier(params.companyStateOrCode);
  const partyNorm = normalizeStateIdentifier(params.partyStateOrCode);
  const isInterState = isInterStateTransaction(companyNorm, partyNorm);
  const discountMode = params.discountMode || 'TOTAL';

  let subtotal = 0;
  let discountTotal = 0;
  let productTaxable = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  const lines: ComputedGstLine<T>[] = params.items.map((item) => {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const rate = Math.max(0, Number(item.rate) || 0);
    const rawDiscount = Math.max(0, Number(item.discount) || 0);
    const gstRate = item.gstRate !== undefined && item.gstRate !== null ? Math.max(0, Number(item.gstRate)) : 18;

    const itemSubtotal = Number((qty * rate).toFixed(2));
    const lineDiscount = Number(
      (discountMode === 'PER_UNIT' ? qty * rawDiscount : rawDiscount).toFixed(2)
    );
    const taxableValue = Number(Math.max(0, itemSubtotal - lineDiscount).toFixed(2));

    const gstRes = calculateGst(companyNorm, partyNorm, taxableValue, gstRate);

    subtotal += itemSubtotal;
    discountTotal += lineDiscount;
    productTaxable += taxableValue;
    cgstTotal += gstRes.cgstAmount;
    sgstTotal += gstRes.sgstAmount;
    igstTotal += gstRes.igstAmount;

    return {
      raw: item,
      itemSubtotal,
      discount: lineDiscount,
      taxableValue,
      gstRate,
      cgstAmount: gstRes.cgstAmount,
      sgstAmount: gstRes.sgstAmount,
      igstAmount: gstRes.igstAmount,
      totalAmount: gstRes.grandTotal,
    };
  });

  const transportCharge = Math.max(0, Number(params.transportCharge) || 0);
  const transportGstRate =
    params.transportGstRate !== undefined && params.transportGstRate !== null
      ? Math.max(0, Number(params.transportGstRate))
      : 18;

  if (transportCharge > 0) {
    const transportGst = calculateGst(companyNorm, partyNorm, transportCharge, transportGstRate);
    cgstTotal += transportGst.cgstAmount;
    sgstTotal += transportGst.sgstAmount;
    igstTotal += transportGst.igstAmount;
  }

  subtotal = Number(subtotal.toFixed(2));
  discountTotal = Number(discountTotal.toFixed(2));
  productTaxable = Number(productTaxable.toFixed(2));
  const taxableAmount = Number((productTaxable + transportCharge).toFixed(2));
  cgstTotal = Number(cgstTotal.toFixed(2));
  sgstTotal = Number(sgstTotal.toFixed(2));
  igstTotal = Number(igstTotal.toFixed(2));
  const totalTax = Number((cgstTotal + sgstTotal + igstTotal).toFixed(2));
  const grandTotal = Number((taxableAmount + totalTax).toFixed(2));

  return {
    isInterState,
    companyStateCode: companyNorm,
    partyStateCode: partyNorm,
    subtotal,
    discountTotal,
    productTaxable,
    transportCharge: Number(transportCharge.toFixed(2)),
    transportGstRate,
    taxableAmount,
    cgstTotal,
    sgstTotal,
    igstTotal,
    totalTax,
    grandTotal,
    lines,
  };
}

/**
 * Derive clean GST rate labels for invoice/order/quotation printouts.
 * Shows exact rate (e.g. "9%" / "18%", "6%" / "12%", "14%" / "28%") when uniform,
 * or omits percentage when items use mixed GST slabs.
 */
export function getGstRateLabels(
  items: { gstRate?: number }[],
  transportCharge = 0,
  transportGstRate = 18
): { cgstLabel: string; sgstLabel: string; igstLabel: string } {
  const rates = new Set<number>();
  for (const item of items || []) {
    if (item.gstRate !== undefined && item.gstRate !== null) {
      rates.add(Number(item.gstRate));
    }
  }
  if (transportCharge > 0 && transportGstRate !== undefined && transportGstRate !== null) {
    rates.add(Number(transportGstRate));
  }

  if (rates.size === 1) {
    const rate = Array.from(rates)[0];
    const half = rate / 2;
    return {
      cgstLabel: `CGST ${half}%`,
      sgstLabel: `SGST ${half}%`,
      igstLabel: `IGST ${rate}%`,
    };
  }

  return {
    cgstLabel: 'CGST',
    sgstLabel: 'SGST',
    igstLabel: 'IGST',
  };
}
