import { BrainCircuit, ChevronLeft, Sparkles } from 'lucide-react';

export default function AIRecommendations({ recommendations = [], loading = false }) {
  return (
    <section className="panel ai-panel">
      <div className="panel-heading">
        <div>
          <div className="ai-title"><Sparkles size={16} /> توصيات النظام الذكي</div>
          <p>اقتراحات مبنية على نتائج الجلسات الأخيرة</p>
        </div>
      </div>
      {loading ? (
        <div className="dashboard-empty" role="status">جاري تحميل التوصيات...</div>
      ) : recommendations.length === 0 ? (
        <div className="dashboard-empty">لا توجد توصيات متاحة حالياً.</div>
      ) : (
        <div className="ai-list">
          {recommendations.map((item, index) => {
            const name = item.patientName || (typeof item.patient === 'string' ? item.patient : item.patient?.name) || item.name || 'مريض';
            const domain = item.domain || item.category || '';
            const level = item.level || item.recommendedLevel || '';
            const text = item.reason || item.text || item.recommendation || item.description || '';
            return (
              <div className="ai-row" key={item.id || name + '-' + index}>
                <div className="ai-icon"><BrainCircuit size={18} /></div>
                <div className="ai-copy">
                  <strong>{name}</strong>
                  {(domain || level) && <span>{domain}{level ? ' · ' + level : ''}</span>}
                  {text && <small>{text}</small>}
                </div>
                <button className="circle-arrow" aria-label={'عرض توصية ' + name}><ChevronLeft size={16} /></button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
