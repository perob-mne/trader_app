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
    const last = series.points[series.points.length - 1];
    if (!first || !last) return undefined;
    const change = last.close - first.close;
    const pct = (change / first.close) * 100;
    return { first, last, change, pct };
  }, [series]);

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">trader_app</p>
          <h1>Sample ETF prices</h1>
        </div>
        <p className="note">Synthetic closes from the JSON store. Not live market data.</p>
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
                </div>
                {stats ? (
                  <div className="stats">
                    <p className="last">
                      {stats.last.close.toFixed(2)} <span>{series?.currency}</span>
                    </p>
                    <p className={stats.change >= 0 ? "chg up" : "chg down"}>
                      {stats.change >= 0 ? "+" : ""}
                      {stats.change.toFixed(2)} ({stats.pct >= 0 ? "+" : ""}
                      {stats.pct.toFixed(2)}%)
                    </p>
                    <p className="muted">
                      {stats.first.date} → {stats.last.date}
                    </p>
                  </div>
                ) : null}
              </div>
              {loadingSeries ? <p className="muted">Loading series…</p> : null}
              {series ? (
                <PriceChart ticker={selected.ticker} currency={series.currency} points={series.points} />
              ) : null}
            </>
          ) : (
            <p className="empty">Select an ETF to see its sample series.</p>
          )}
        </main>
      </div>
    </div>
  );
}
