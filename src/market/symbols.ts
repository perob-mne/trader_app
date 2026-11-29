/**
 * Vendor tickers for the v1 UCITS sample. Identity in this app is ISIN;
 * Yahoo symbols are listing labels owned by the adapter, not the domain.
 *
 * Chosen venues (common European retail listings):
 *   VWCE, IS3N → Xetra (.DE)
 *   IWDA → Euronext Amsterdam (.AS)
 *   CSPX, VUAA → London Stock Exchange (.L)
 */
export const YAHOO_SYMBOLS_BY_ISIN: Readonly<Record<string, string>> = {
  IE00BK5BQT80: "VWCE.DE",
  IE00B4L5Y983: "IWDA.AS",
  IE00B5BMR087: "CSPX.L",
  IE00BFMXXD54: "VUAA.L",
  IE00BKM4GZ66: "IS3N.DE",
};

export function yahooSymbolForIsin(isin: string): string | undefined {
  return YAHOO_SYMBOLS_BY_ISIN[isin.toUpperCase()];
}
