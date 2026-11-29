import { useMemo, useState } from "react";
import type { PricePoint } from "./api";

const PAD = { top: 18, right: 12, bottom: 36, left: 58 };
const WIDTH = 760;
const HEIGHT = 360;

interface Props {
  ticker: string;
  currency: string;
  points: PricePoint[];
  live?: boolean;
}

export function PriceChart({ ticker, currency, points, live = false }: Props) {
  const [hover, setHover] = useState<number | null>(null);

  const geometry = useMemo(() => {
    const closes = points.map((point) => point.close);
    const min = Math.min(...closes);
    const max = Math.max(...closes);
    const pad = min === max ? min * 0.02 || 1 : (max - min) * 0.08;
    const yMin = min - pad;
    const yMax = max + pad;
    const innerW = WIDTH - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    const xAt = (index: number) =>
      PAD.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
    const yAt = (close: number) => PAD.top + ((yMax - close) / (yMax - yMin)) * innerH;
    const line = points
      .map((point, index) => `${index === 0 ? "M" : "L"} ${xAt(index).toFixed(2)} ${yAt(point.close).toFixed(2)}`)
      .join(" ");
    const area = `${line} L ${xAt(points.length - 1).toFixed(2)} ${(PAD.top + innerH).toFixed(2)} L ${xAt(0).toFixed(2)} ${(PAD.top + innerH).toFixed(2)} Z`;
    const yTicks = [yMin, (yMin + yMax) / 2, yMax];
    const xTicks = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter(
      (index, pos, all) => all.indexOf(index) === pos,
    );
    return { xAt, yAt, line, area, yTicks, xTicks, innerW, innerH };
  }, [points]);

  if (points.length === 0) {
    return <p className="empty">No closes for this ISIN.</p>;
  }

  const active = hover === null ? points.length - 1 : hover;
  const activePoint = points[active];

  return (
    <div className="chart-wrap">
      <svg
        className="chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${ticker} ${live ? "delayed" : "sample"} close series in ${currency}`}
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const svg = event.currentTarget;
          const rect = svg.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * WIDTH;
          let nearest = 0;
          let best = Infinity;
          for (let i = 0; i < points.length; i += 1) {
            const dx = Math.abs(geometry.xAt(i) - x);
            if (dx < best) {
              best = dx;
              nearest = i;
            }
          }
          setHover(nearest);
        }}
      >
        {geometry.yTicks.map((tick) => (
          <g key={tick}>
            <line
              className="grid"
              x1={PAD.left}
              x2={WIDTH - PAD.right}
              y1={geometry.yAt(tick)}
              y2={geometry.yAt(tick)}
            />
            <text className="tick" x={PAD.left - 8} y={geometry.yAt(tick) + 4} textAnchor="end">
              {tick.toFixed(2)}
            </text>
          </g>
        ))}
        {geometry.xTicks.map((index) => {
          const point = points[index];
          if (!point) return null;
          const isFirst = index === 0;
          const isLast = index === points.length - 1;
          return (
            <text
              key={point.date}
              className="tick"
              x={geometry.xAt(index)}
              y={HEIGHT - 12}
              textAnchor={isFirst ? "start" : isLast ? "end" : "middle"}
            >
              {point.date}
            </text>
          );
        })}
        <path className="area" d={geometry.area} />
        <path className="line" d={geometry.line} />
        {activePoint ? (
          <>
            <line
              className="cross"
              x1={geometry.xAt(active)}
              x2={geometry.xAt(active)}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
            />
            <circle className="dot" cx={geometry.xAt(active)} cy={geometry.yAt(activePoint.close)} r="4" />
          </>
        ) : null}
      </svg>
      {activePoint ? (
        <p className="hover-readout">
          {activePoint.date}
          <strong>
            {activePoint.close.toFixed(2)} {currency}
          </strong>
        </p>
      ) : null}
    </div>
  );
}
