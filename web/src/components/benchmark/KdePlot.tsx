import { useMemo } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { gaussianKde } from '../../lib/kde';
import { OKABE_ITO } from '../../lib/palette';

export interface KdePlotProps {
  readonly samples: readonly number[];
  readonly median: number;
  readonly ci95: readonly [number, number];
  readonly width?: number;
  readonly height?: number;
}

/**
 * Kernel-density plot of raw compute timings (Phase 12.6). Median +
 * BCa CI endpoints rendered as `ReferenceLine` overlays so the reader
 * can see exactly where the summary statistics sit inside the
 * distribution they came from.
 */
export function KdePlot({ samples, median, ci95, height = 200 }: KdePlotProps) {
  const data = useMemo(() => gaussianKde(samples, { points: 128 }), [samples]);
  if (data.length === 0) return null;
  return (
    <div className="kde-plot">
      <p className="chart-caption">
        Gaussian kernel density (Silverman's rule). The green dashed line is the sample median; the
        red dashed lines mark the BCa 95% bootstrap confidence interval on the median.
      </p>
      <ResponsiveContainer width="100%" height={height}>
        <LineChart data={[...data]} margin={{ top: 10, right: 20, left: 24, bottom: 24 }}>
          <CartesianGrid strokeDasharray="3 3" />
          <XAxis
            dataKey="x"
            type="number"
            domain={['auto', 'auto']}
            tickFormatter={(v: number) => v.toFixed(2)}
            fontSize={11}
            label={{ value: 'compute ms', position: 'insideBottom', offset: -8, fontSize: 11 }}
          />
          <YAxis
            fontSize={11}
            tickFormatter={(v: number) => v.toFixed(2)}
            label={{ value: 'density', angle: -90, position: 'insideLeft', fontSize: 11 }}
          />
          <Tooltip
            wrapperClassName="chart-tooltip"
            formatter={(value) => (typeof value === 'number' ? value.toFixed(4) : String(value))}
          />
          <Line
            type="monotone"
            dataKey="y"
            stroke={OKABE_ITO.blue}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
          />
          <ReferenceLine
            x={median}
            stroke={OKABE_ITO.bluishGreen}
            strokeDasharray="4 2"
            label="median"
          />
          <ReferenceLine
            x={ci95[0]}
            stroke={OKABE_ITO.vermillion}
            strokeDasharray="2 2"
            label="CI low"
          />
          <ReferenceLine
            x={ci95[1]}
            stroke={OKABE_ITO.vermillion}
            strokeDasharray="2 2"
            label="CI high"
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
