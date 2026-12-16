import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const COLORS = { expired: '#ff7a6b', d30: '#f5b74d', d60: '#e0b96f', d90: '#7cc7ff', safe: '#4ade9b' };
const LABELS = { expired: 'Expired', d30: '≤30d', d60: '≤60d', d90: '≤90d', safe: 'Safe' };

export default function ExpiryChart({ data = [] }) {
  const rows = data.map((row) => ({ ...row, name: LABELS[row.bucket] || row.bucket, units: Number(row.units || 0) }));

  return (
    <div style={{ height: 230 }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 10, right: 6, left: -22, bottom: 0 }}>
          <XAxis dataKey="name" tick={{ fill: '#7d938b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fill: '#7d938b', fontSize: 11 }} axisLine={false} tickLine={false} />
          <Tooltip
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
            contentStyle={{
              background: 'rgba(6,26,20,0.96)',
              border: '1px solid rgba(127,240,216,0.25)',
              borderRadius: 12,
              color: '#f4f6f2',
              fontSize: 12,
            }}
            formatter={(value, key, entry) => [`${value} units`, entry.payload.bucket]}
          />
          <Bar dataKey="units" radius={[7, 7, 2, 2]}>
            {rows.map((row) => (
              <Cell key={row.bucket} fill={COLORS[row.bucket] || '#7ff0d8'} fillOpacity={0.82} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
