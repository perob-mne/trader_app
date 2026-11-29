import { useEffect, useMemo, useState } from "react";
import { getPriceSeries, listInstruments, type Instrument, type PriceSeries } from "./api";
import { PriceChart } from "./PriceChart";

export function App() {
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [selectedIsin, setSelectedIsin] = useState<string>();
  const [series, setSeries] = useState<PriceSeries>();
  const [error, setError] = useState<string>();
  const [loadingList, setLoadingList] = useState(true);
  const [loadingSeries, setLoadingSeries] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingList(true);
    listInstruments()
      .then((body) => {
        if (cancelled) return;
        setInstruments(body.records);
        setSelectedIsin((current) => current ?? body.records[0]?.isin);
        setError(undefined);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason));
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!selectedIsin) return;
    let cancelled = false;
    setLoadingSeries(true);
    getPriceSeries(selectedIsin)
      .then((body) => {
        if (cancelled) return;
        setSeries(body);
        setError(undefined);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setSeries(undefined);
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSeries(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedIsin]);

  const selected = instruments.find((row) => row.isin === selectedIsin);
  const stats = useMemo(() => {
    if (!series || series.points.length === 0) return undefined;
    const first = series.points[0];
    const lastPoint = series.points[series.points.length - 1];
    if (!first || !lastPoint) return undefined;
    const last = series.quote?.last ?? lastPoint.close;
    const dailyChange = series.quote?.change;
    const dailyPct = series.quote?.changePercent;
    const periodChange = lastPoint.close - first.close;
    const periodPct = (periodChange / first.close) * 100;
    return { first, lastPoint, last, dailyChange, dailyPct, periodChange, periodPct };
  }, [series]);

  const live = series && series.source !== "sample";

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">trader_app</p>
          <h1>ETF prices</h1>
        </div>
        <p className="note">
          Unofficial Yahoo Finance daily bars, typically delayed 15+ minutes. Not for trading. If
          Yahoo is unreachable, the chart falls back to cached or sample JSON.
        </p>
      </header>
      <div className="layout">
        <aside className="sidebar">
          <h2>Instruments</h2>
          {loadingList ? <p className="muted">Loading…</p> : null}
          <ul className="instrument-list">
            {instruments.map((row) => {
              const active = row.isin === selectedIsin;
              return (
                <li key={row.isin}>
                  <button
                    type="button"
                    className={active ? "instrument active" : "instrument"}
                    onClick={() => setSelectedIsin(row.isin)}
                    aria-pressed={active}
                  >
                    <span className="ticker">{row.ticker}</span>
                    <span className="meta">{row.indexName ?? row.name}</span>
                    <span className="isin">{row.isin}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>
        <main className="main">
          {error ? <p className="error">{error}</p> : null}
          {selected ? (
            <>
              <div className="headline">
                <div>
                  <p className="eyebrow">{selected.isin}</p>
                  <h2>
                    {selected.ticker}{" "}
                    <span className="name">{selected.name}</span>
                  </h2>
                  {series ? <SourceBadge series={series} /> : null}
                </div>
                {stats ? (
                  <div className="stats">
                    <p className="last">
                      {stats.last.toFixed(2)} <span>{series?.currency}</span>
                    </p>
                    {stats.dailyChange !== undefined && stats.dailyPct !== undefined ? (
                      <p className={stats.dailyChange >= 0 ? "chg up" : "chg down"}>
                        {stats.dailyChange >= 0 ? "+" : ""}
                        {stats.dailyChange.toFixed(2)} ({stats.dailyPct >= 0 ? "+" : ""}
                        {stats.dailyPct.toFixed(2)}%) today
                      </p>
                    ) : (
                      <p className={stats.periodChange >= 0 ? "chg up" : "chg down"}>
                        {stats.periodChange >= 0 ? "+" : ""}
                        {stats.periodChange.toFixed(2)} ({stats.periodPct >= 0 ? "+" : ""}
                        {stats.periodPct.toFixed(2)}%)
                      </p>
                    )}
                    {stats.dailyChange !== undefined ? (
                      <p className="muted">
                        {stats.periodChange >= 0 ? "+" : ""}
                        {stats.periodChange.toFixed(2)} ({stats.periodPct >= 0 ? "+" : ""}
                        {stats.periodPct.toFixed(2)}%) {stats.first.date} → {stats.lastPoint.date}
                      </p>
                    ) : (
                      <p className="muted">
                        {stats.first.date} → {stats.lastPoint.date}
                      </p>
                    )}
                  </div>
                ) : null}
              </div>
              {series?.warning ? <p className="warning">{series.warning}</p> : null}
              {loadingSeries ? <p className="muted">Loading series…</p> : null}
              {series ? (
                <PriceChart
                  ticker={selected.ticker}
                  currency={series.currency}
                  points={series.points}
                  live={Boolean(live)}
                />
              ) : null}
            </>
          ) : (
            <p className="empty">Select an ETF to see its price series.</p>
          )}
        </main>
      </div>
    </div>
  );
}

function SourceBadge({ series }: { series: PriceSeries }) {
  if (series.source === "yahoo") {
    return (
      <p className="badge delayed">
        Delayed · Yahoo Finance{series.vendorSymbol ? ` · ${series.vendorSymbol}` : ""}
        {series.quote?.asOf ? ` · as of ${formatAsOf(series.quote.asOf)}` : ""}
      </p>
    );
  }
  if (series.source === "json-cache") {
    return (
      <p className="badge cache">
        Cached Yahoo JSON{series.vendorSymbol ? ` · ${series.vendorSymbol}` : ""}
        {series.fetchedAt ? ` · ${formatAsOf(series.fetchedAt)}` : ""}
      </p>
    );
  }
  return <p className="badge sample">Sample JSON · not live market data</p>;
}

function formatAsOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("de-AT", { timeZone: "Europe/Vienna" });
}
