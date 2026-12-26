import { Cell, Pie, PieChart, ResponsiveContainer } from 'recharts';

const statusDefinitions = [
  { key: 'stable', name: 'مستقر', color: '#159A9C' },
  { key: 'followUp', name: 'متابعة', color: '#E9A23B' },
  { key: 'review', name: 'مراجعة', color: '#D95C5C' },
];

export default function PatientStatusChart({ patientStatus = {}, totalPatients, loading = false }) {
  const data = statusDefinitions.map((status) => ({
    ...status,
    value: Number(patientStatus[status.key]) || 0,
  }));
  const statusTotal = data.reduce((sum, item) => sum + item.value, 0);
  const total = Number.isFinite(Number(totalPatients)) ? Number(totalPatients) : statusTotal;
  const hasData = statusTotal > 0;

  return (
    <section className="panel status-panel">
      <div className="panel-heading">
        <div><h2>المرضى حسب الحالة</h2><p>توزيع المرضى الحالي</p></div>
      </div>
      {loading ? (
        <div className="chart-empty" role="status">جاري تحميل توزيع الحالات...</div>
      ) : !hasData ? (
        <div className="chart-empty">لا توجد بيانات حالات لعرضها حالياً.</div>
      ) : (
        <div className="donut-area">
          <div className="donut-chart">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data} dataKey="value" innerRadius="66%" outerRadius="92%" paddingAngle={3}>
                  {data.map((item) => <Cell key={item.key} fill={item.color} />)}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
            <div className="donut-center"><strong>{new Intl.NumberFormat('ar').format(total)}</strong><span>مريض</span></div>
          </div>
          <div className="legend-list">
            {data.map((item) => (
              <div className="legend-item" key={item.key}>
                <span className="legend-label"><i style={{ background: item.color }} />{item.name}</span>
                <strong>{new Intl.NumberFormat('ar').format(item.value)}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
