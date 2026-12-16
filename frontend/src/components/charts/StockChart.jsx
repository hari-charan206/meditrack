import { Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export default function StockChart({ data = [] }) {
  const rows = data.map((row) => ({
    name: row.medicine_name || row.name,
    units: Number(row.units || row.qty_on_hand || 0),
    value: Number(row.stock_value_at_cost || row.revenue || 0),
  }));

  return (
    <div style={{ height: 260 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={rows} margin={{ top: 8, right: 8, left: -20, bottom: 42 }}>
          <XAxis
            dataKey="name"
            tick={{ fill: '#7d938b', fontSize: 10 }}
            interval={0}
            angle={-32}
            textAnchor="end"
            height={54}
            axisLine={false}
            tickLine={false}
          />
          <YAxis tick={{ fill: '#7d938b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            contentStyle={{
              background: 'rgba(6,26,20,0.96)',
              border: '1px solid rgba(127,240,216,0.25)',
              borderRadius: 12,
              color: '#f4f6f2',
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11, color: '#7d938b' }} />
          <Line type="monotone" dataKey="units" stroke="#7ff0d8" strokeWidth={2} dot={false} name="Units" />
          <Line type="monotone" dataKey="value" stroke="#e0b96f" strokeWidth={2} dot={false} name="Value (₹)" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
