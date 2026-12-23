"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export function StageChart({ data }: { data: { label: string; n: number }[] }) {
  return (
    <div className="h-72">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#D9DFEA" horizontal={false} />
          <XAxis type="number" allowDecimals={false} fontSize={12} tickLine={false} axisLine={{ stroke: "#B9C3D6" }} />
          <YAxis type="category" dataKey="label" width={170} fontSize={12} tickLine={false} axisLine={false} />
          <Tooltip />
          <Bar dataKey="n" name="Applications" fill="#2251C9" radius={[0, 3, 3, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DailyChart({ data }: { data: { day: string; n: number }[] }) {
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: 0, right: 12, top: 8 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#D9DFEA" vertical={false} />
          <XAxis dataKey="day" fontSize={11} tickLine={false} axisLine={{ stroke: "#B9C3D6" }} interval={1} />
          <YAxis allowDecimals={false} fontSize={12} width={28} tickLine={false} axisLine={false} />
          <Tooltip />
          <Line type="monotone" dataKey="n" name="Submitted" stroke="#0E2240" strokeWidth={2} dot={{ r: 2.5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
