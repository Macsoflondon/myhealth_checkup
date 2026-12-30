/**
 * Daily columns: stacked, with a tooltip, a legend and a table view. Colours
 * come from the .os-root tokens in src/styles.css. Kept apart from ui.tsx
 * because it brings in the chart library.
 */
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from "recharts";
import { formatDay } from "@/lib/os/format";
type ChartColor = "series1" | "series1Soft" | "series2" | "neutral";

const COLOR_VAR: Record<ChartColor, string> = {
  series1: "var(--os-series-1)",
  series1Soft: "var(--os-series-1-soft)",
  series2: "var(--os-series-2)",
  neutral: "var(--os-neutral)",
};

export type DailySeries = { key: string; label: string; color: ChartColor };

type DailyRow = { day: string } & Record<string, number | string>;

function DailyTooltip({
  active,
  payload,
  label,
  series,
  format,
}: TooltipProps<number, string> & {
  series: DailySeries[];
  format: (n: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload as DailyRow | undefined;
  if (!row) return null;
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium">{formatDay(String(label))}</div>
      {series.map((s) => (
        <div key={s.key} className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span
              className="inline-block h-2 w-2 rounded-sm"
              style={{ background: COLOR_VAR[s.color] }}
              aria-hidden
            />
            {s.label}
          </span>
          <span className="font-medium tabular-nums text-foreground">
            {format(Number(row[s.key] ?? 0))}
          </span>
        </div>
      ))}
    </div>
  );
}

export function DailyChart({
  data,
  series,
  format,
  ariaLabel,
  height = 220,
}: {
  data: DailyRow[];
  series: DailySeries[];
  format: (n: number) => string;
  ariaLabel: string;
  height?: number;
}) {
  const last = series.length - 1;
  return (
    <div className="space-y-2">
      {series.length > 1 && (
        <ul
          className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
          aria-label="Legend"
        >
          {series.map((s) => (
            <li key={s.key} className="inline-flex items-center gap-1.5">
              <span
                className="inline-block h-2.5 w-2.5 rounded-sm"
                style={{ background: COLOR_VAR[s.color] }}
                aria-hidden
              />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div role="img" aria-label={ariaLabel} style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 4, right: 4, bottom: 0, left: -12 }}
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--os-grid)"
              strokeWidth={1}
            />
            <XAxis
              dataKey="day"
              tickFormatter={formatDay}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={{ stroke: "var(--os-grid)" }}
              minTickGap={18}
              interval="preserveStartEnd"
            />
            <YAxis
              allowDecimals={false}
              tickFormatter={(v: number) => format(v)}
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              width={52}
            />
            <Tooltip
              cursor={{ fill: "var(--os-grid)", opacity: 0.6 }}
              content={<DailyTooltip series={series} format={format} />}
            />
            {series.map((s, i) => (
              <Bar
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stackId="daily"
                fill={COLOR_VAR[s.color]}
                stroke="var(--os-surface)"
                strokeWidth={series.length > 1 ? 1 : 0}
                maxBarSize={24}
                radius={i === last ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer select-none py-3 text-muted-foreground">
          Show as table
        </summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left tabular-nums">
            <thead className="sticky top-0 bg-card text-muted-foreground">
              <tr>
                <th className="py-1 pr-3 font-medium">Day</th>
                {series.map((s) => (
                  <th key={s.key} className="py-1 pr-3 text-right font-medium">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row) => (
                <tr key={String(row.day)} className="border-t">
                  <td className="py-1 pr-3">{formatDay(String(row.day))}</td>
                  {series.map((s) => (
                    <td key={s.key} className="py-1 pr-3 text-right">
                      {format(Number(row[s.key] ?? 0))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
