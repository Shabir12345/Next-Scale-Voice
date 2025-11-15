"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type ActivityDatum = {
  date: string;
  total: number;
};

type ClientActivityChartProps = {
  data: ActivityDatum[];
};

export const ClientActivityChart = ({ data }: ClientActivityChartProps) => {
  return (
    <Card className="border border-blue-100 bg-white shadow-sm">
      <CardHeader className="pb-4">
        <CardTitle className="text-lg font-semibold text-slate-900">
          Agent usage (last 30 days)
        </CardTitle>
        <CardDescription>Daily voice interactions captured by Supabase.</CardDescription>
      </CardHeader>
      <CardContent className="h-72">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ left: 0, right: 0, top: 10, bottom: 0 }}>
            <CartesianGrid
              strokeDasharray="3 3"
              stroke="hsl(var(--border))"
              strokeOpacity={0.3}
            />
            <XAxis
              dataKey="date"
              stroke="hsl(var(--muted-foreground))"
              tick={{ fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              allowDecimals={false}
              stroke="hsl(var(--muted-foreground))"
              tick={{ fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ strokeDasharray: "3 3" }}
              contentStyle={{
                borderRadius: "0.75rem",
                backgroundColor: "hsl(var(--background))",
                borderColor: "hsl(var(--border))",
              }}
            />
            <Line
              activeDot={{ r: 6, fill: "#2563eb" }}
              dot={{ r: 3, fill: "#2563eb" }}
              stroke="#2563eb"
              strokeWidth={3}
              type="monotone"
              dataKey="total"
            />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
};


