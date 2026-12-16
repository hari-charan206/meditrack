import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const inr = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

export default function SalesChart({ data = [] }) {
  const rows = data.map((row) => ({
    ...row,
    label: new Date(row.sale_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
    revenue: Number(row.revenue || 0),
  }));

  return (
    <div style={{ height: 260 }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2ee0b6" stopOpacity={0.5} />
              <stop offset="100%" stopColor="#2ee0b6" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: '#7d938b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: '#7d938b', fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={inr} />
          <Tooltip
            contentStyle={{
              background: 'rgba(6,26,20,0.96)',
              border: '1px solid rgba(127,240,216,0.25)',
              borderRadius: 12,
              color: '#f4f6f2',
              fontSize: 12,
            }}
            formatter={(value) => [inr(value), 'Revenue']}
          />
          <Area type="monotone" dataKey="revenue" stroke="#7ff0d8" strokeWidth={2} fill="url(#salesFill)" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
