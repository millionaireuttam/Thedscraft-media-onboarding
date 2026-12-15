"use client";

import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { date: string; spend: number; leads: number };

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function DailyChart({ data }: { data: Point[] }) {
  if (!data.length) return <p className="py-10 text-center text-sm text-zinc-500">No data for this range yet.</p>;
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
          <CartesianGrid stroke="#e4e4e7" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(d: string) => d.slice(5)} tick={{ fontSize: 11, fill: "#71717a" }} tickLine={false} axisLine={false} />
          <YAxis yAxisId="spend" tickFormatter={(v: number) => inr.format(v)} tick={{ fontSize: 11, fill: "#71717a" }} tickLine={false} axisLine={false} width={80} />
          <YAxis yAxisId="leads" orientation="right" allowDecimals={false} tick={{ fontSize: 11, fill: "#71717a" }} tickLine={false} axisLine={false} width={36} />
          <Tooltip
            formatter={(value, name) => (name === "Spend" ? inr.format(Number(value)) : Number(value).toLocaleString("en-IN"))}
            contentStyle={{ fontSize: 12, borderRadius: 6 }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Bar yAxisId="spend" dataKey="spend" name="Spend" fill="#3b82f6" radius={[3, 3, 0, 0]} maxBarSize={28} />
          <Line yAxisId="leads" dataKey="leads" name="Leads" stroke="#f97316" strokeWidth={2} dot={{ r: 2 }} type="monotone" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
