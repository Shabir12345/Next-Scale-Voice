"use client";

import { memo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TooltipProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";

type ChartDatum = Record<string, string | number>;

type ConversationSuccessChartProps = {
  data: ChartDatum[];
  agentNames: string[];
};

const COLORS = ["#0f172a", "#2563eb", "#22c55e", "#f97316", "#9333ea", "#14b8a6", "#ec4899", "#0ea5e9"];

const ChartTooltip = ({ active, payload, label }: TooltipProps<ValueType, NameType>) => {
  if (!active || !payload?.length) {
    return null;
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 shadow-sm">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <div className="mt-1 space-y-1 text-xs text-slate-600">
        {payload.map((entry) => (
          <div className="flex items-center justify-between gap-4" key={entry.name}>
            <span className="flex items-center gap-2">
              <span
                className="inline-block size-2 rounded-full"
                style={{ backgroundColor: entry.color ?? "#0f172a" }}
              />
              {entry.name}
            </span>
            <span className="font-medium text-slate-900">{Number(entry.value ?? 0).toFixed(1)}%</span>
          </div>
        ))}
      </div>
    </div>
  );
};

ChartTooltip.displayName = "ConversationSuccessChartTooltip";

const ConversationSuccessChartInternal = ({ data, agentNames }: ConversationSuccessChartProps) => {
  if (!agentNames.length) {
    return (
      <div className="flex h-[320px] flex-col items-center justify-center gap-2 text-sm text-slate-500">
        <p>No agents linked yet.</p>
        <p className="text-xs text-slate-400">Assign an agent from the developer dashboard to unlock trends.</p>
      </div>
    );
  }

  return (
    <ResponsiveContainer height={360} width="100%">
      <BarChart
        data={data}
        margin={{ top: 16, right: 24, left: 0, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
        <XAxis
          dataKey="label"
          stroke="#475569"
          tickLine={false}
        />
        <YAxis
          domain={[0, 100]}
          stroke="#475569"
          tickLine={false}
          tickFormatter={(value) => `${value}%`}
        />
        <Tooltip content={<ChartTooltip />} />
        <Legend />
        {agentNames.map((agentName, index) => (
          <Bar
            key={agentName}
            dataKey={agentName}
            fill={COLORS[index % COLORS.length]}
            radius={[4, 4, 0, 0]}
            maxBarSize={48}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
};

ConversationSuccessChartInternal.displayName = "ConversationSuccessChart";

export const ConversationSuccessChart = memo(ConversationSuccessChartInternal);


