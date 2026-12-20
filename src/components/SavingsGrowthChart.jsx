import { useState, useMemo } from 'react';
import { TrendingUp, Sparkles, CalendarCheck } from 'lucide-react';

const formatCompactUgx = (value) => {
  const num = Number(value || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${Math.round(num / 1_000)}K`;
  return String(Math.round(num));
};

const computeMemberSavingStats = (member, savingsList) => {
  const verified = (savingsList || []).filter(
    (s) => s.status === 'Verified' && s.category !== 'Shares'
  );
  const currentSavings = verified.reduce((sum, s) => sum + Number(s.amount || 0), 0);

  const now = new Date();
  const joinDate = member?.joinedAt ? new Date(member.joinedAt) : now;
  const rawMonthsSinceJoin =
    (now.getFullYear() - joinDate.getFullYear()) * 12 +
    (now.getMonth() - joinDate.getMonth()) +
    1;
  const windowMonths = Math.min(12, Math.max(1, Number.isFinite(rawMonthsSinceJoin) ? rawMonthsSinceJoin : 1));

  const windowStart = new Date(now.getFullYear(), now.getMonth() - (windowMonths - 1), 1);
  const recentWindow = verified.filter((s) => new Date(s.date) >= windowStart);

  const monthBuckets = new Map();
  for (const s of recentWindow) {
    const key = String(s.date || '').slice(0, 7);
    if (!key) continue;
    monthBuckets.set(key, (monthBuckets.get(key) || 0) + Number(s.amount || 0));
  }

  const activeMonths = monthBuckets.size;
  const consistencyPct = activeMonths > 0
    ? Math.min(100, Math.round((activeMonths / windowMonths) * 100))
    : 0;

  const totalRecent = [...monthBuckets.values()].reduce((a, b) => a + b, 0);
  const avgMonthlyDeposit = activeMonths > 0 ? Math.round(totalRecent / activeMonths) : 0;

  return {
    currentSavings,
    activeMonths,
    windowMonths,
    consistencyPct,
    avgMonthlyDeposit
  };
};

const SavingsGrowthChart = ({ member, savings = [] }) => {
  const stats = useMemo(() => computeMemberSavingStats(member, savings), [member, savings]);

  const [monthlyAmount, setMonthlyAmount] = useState(() =>
    stats.avgMonthlyDeposit > 0 ? stats.avgMonthlyDeposit : 50000
  );
  const [consistencyPct, setConsistencyPct] = useState(() =>
    stats.consistencyPct > 0 ? stats.consistencyPct : 75
  );
  const [annualDividendRate, setAnnualDividendRate] = useState(8);
  const [hoveredMonth, setHoveredMonth] = useState(24);

  const series = useMemo(() => {
    const r = Math.max(0, Number(annualDividendRate) || 0) / 100 / 12;
    const baseDeposit = Math.max(0, Number(monthlyAmount) || 0);
    const ratio = Math.min(1, Math.max(0, Number(consistencyPct) / 100));

    let curPace = stats.currentSavings;
    let consistentPace = stats.currentSavings;
    let boostedPace = stats.currentSavings;

    const points = [
      {
        month: 0,
        label: 'Now',
        currentPace: Math.round(curPace),
        consistent: Math.round(consistentPace),
        boosted: Math.round(boostedPace)
      }
    ];

    for (let m = 1; m <= 24; m++) {
      curPace = (curPace + baseDeposit * ratio) * (1 + r);
      consistentPace = (consistentPace + baseDeposit) * (1 + r);
      boostedPace = (boostedPace + baseDeposit * 1.25) * (1 + r);
      points.push({
        month: m,
        label: m === 12 ? '1 Yr' : m === 24 ? '2 Yrs' : `M${m}`,
        currentPace: Math.round(curPace),
        consistent: Math.round(consistentPace),
        boosted: Math.round(boostedPace)
      });
    }
    return points;
  }, [stats.currentSavings, monthlyAmount, consistencyPct, annualDividendRate]);

  // SVG Chart Geometry
  const width = 760;
  const height = 280;
  const pad = { top: 20, right: 24, bottom: 36, left: 64 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxVal = Math.max(
    100000,
    ...series.map((p) => Math.max(p.currentPace, p.consistent, p.boosted))
  );
  const yMax = Math.ceil(maxVal / 50000) * 50000;
  const yMin = Math.min(stats.currentSavings, 0);

  const getX = (month) => pad.left + (month / 24) * plotW;
  const getY = (val) => pad.top + plotH - ((val - yMin) / Math.max(1, yMax - yMin)) * plotH;

  const buildPath = (key) =>
    series
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(p.month).toFixed(1)} ${getY(p[key]).toFixed(1)}`)
      .join(' ');

  const currentPacePath = buildPath('currentPace');
  const consistentPath = buildPath('consistent');
  const boostedPath = buildPath('boosted');
  const currentAreaPath = `${currentPacePath} L ${getX(24).toFixed(1)} ${(pad.top + plotH).toFixed(1)} L ${getX(0).toFixed(1)} ${(pad.top + plotH).toFixed(1)} Z`;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMin + (yMax - yMin) * t));
  const xTicks = [0, 6, 12, 18, 24];
  const activePoint = series[hoveredMonth] || series[24];
  const endPoint = series[24];

  return (
    <div className="glass-panel card" style={{ gap: '1.25rem' }}>
      <div className="flex-between">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <TrendingUp size={22} color="var(--primary)" />
            <h2 style={{ margin: 0 }}>2-Year Savings Growth Estimator</h2>
          </div>
          <p className="text-muted" style={{ marginTop: '0.25rem' }}>
            Observed history: <strong>{stats.activeMonths}/{stats.windowMonths}</strong> active month(s) ({stats.consistencyPct}% consistency) · Avg deposit:{' '}
            <strong>UGX {stats.avgMonthlyDeposit.toLocaleString()}</strong>
          </p>
        </div>
        <button
          type="button"
          className="btn"
          style={{ padding: '0.45rem 0.9rem', minHeight: '36px', fontSize: '0.82rem' }}
          onClick={() => {
            setMonthlyAmount(stats.avgMonthlyDeposit > 0 ? stats.avgMonthlyDeposit : 50000);
            setConsistencyPct(stats.consistencyPct > 0 ? stats.consistencyPct : 75);
            setAnnualDividendRate(8);
          }}
        >
          Reset to My History
        </button>
      </div>

      {/* Interactive Sliders */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem', background: 'rgba(255,255,255,0.45)', padding: '1rem', borderRadius: '12px' }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem' }}>
            <span>Monthly Deposit</span>
            <strong>UGX {Number(monthlyAmount).toLocaleString()}</strong>
          </div>
          <input
            type="range"
            min="10000"
            max="1000000"
            step="10000"
            value={Math.min(1000000, Math.max(10000, Number(monthlyAmount) || 10000))}
            onChange={(e) => setMonthlyAmount(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--primary)' }}
          />
          <input
            type="number"
            className="form-control"
            value={monthlyAmount}
            min="0"
            step="5000"
            onChange={(e) => setMonthlyAmount(Math.max(0, Number(e.target.value)))}
            style={{ marginTop: '0.4rem', minHeight: '36px', padding: '0.35rem 0.65rem', fontSize: '0.88rem' }}
          />
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem' }}>
            <span>Saving Consistency</span>
            <strong>{consistencyPct}% ({Math.round((consistencyPct / 100) * 12)}/12 mo)</strong>
          </div>
          <input
            type="range"
            min="10"
            max="100"
            step="5"
            value={consistencyPct}
            onChange={(e) => setConsistencyPct(Number(e.target.value))}
            style={{ width: '100%', accentColor: 'var(--success)' }}
          />
          <p className="text-muted" style={{ fontSize: '0.76rem', marginTop: '0.35rem' }}>
            Effective monthly savings: <strong>UGX {Math.round(monthlyAmount * (consistencyPct / 100)).toLocaleString()}</strong>
          </p>
        </div>

        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem' }}>
            <span>Est. Annual SACCO Return</span>
            <strong>{annualDividendRate}% p.a.</strong>
          </div>
          <input
            type="range"
            min="0"
            max="20"
            step="1"
            value={annualDividendRate}
            onChange={(e) => setAnnualDividendRate(Number(e.target.value))}
            style={{ width: '100%', accentColor: '#8b5cf6' }}
          />
          <p className="text-muted" style={{ fontSize: '0.76rem', marginTop: '0.35rem' }}>
            Includes projected annual dividend compounding.
          </p>
        </div>
      </div>

      {/* Legend + Hovered Month Readout */}
      <div className="flex-between" style={{ fontSize: '0.84rem', background: 'rgba(59,130,246,0.08)', padding: '0.65rem 1rem', borderRadius: '10px' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#3b82f6' }} />
            Selected Pace ({consistencyPct}%): <strong>UGX {activePoint.currentPace.toLocaleString()}</strong>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#10b981' }} />
            100% Consistent: <strong>UGX {activePoint.consistent.toLocaleString()}</strong>
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ width: '12px', height: '12px', borderRadius: '3px', background: '#8b5cf6' }} />
            Boosted (+25%): <strong>UGX {activePoint.boosted.toLocaleString()}</strong>
          </span>
        </div>
        <div style={{ fontWeight: '700', color: 'var(--primary)' }}>
          Month {activePoint.month} ({activePoint.label})
        </div>
      </div>

      {/* SVG Line Chart */}
      <div style={{ width: '100%', overflowX: 'auto' }}>
        <svg
          viewBox={`0 0 ${width} ${height}`}
          style={{ width: '100%', minWidth: '480px', height: 'auto', display: 'block' }}
          role="img"
          aria-label="Two-year member savings growth projection chart"
        >
          <defs>
            <linearGradient id="paceAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y Labels */}
          {yTicks.map((val, idx) => {
            const y = getY(val);
            return (
              <g key={idx}>
                <line x1={pad.left} y1={y} x2={width - pad.right} y2={y} stroke="rgba(15,23,42,0.1)" strokeDasharray="4 4" />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#475569">
                  {formatCompactUgx(val)}
                </text>
              </g>
            );
          })}

          {/* X Axis Ticks */}
          {xTicks.map((m) => {
            const x = getX(m);
            return (
              <g key={m}>
                <line x1={x} y1={pad.top} x2={x} y2={pad.top + plotH} stroke="rgba(15,23,42,0.06)" />
                <text x={x} y={height - 10} textAnchor="middle" fontSize="11" fill="#475569">
                  {m === 0 ? 'Now' : m === 12 ? '12 Mo (1 Yr)' : m === 24 ? '24 Mo (2 Yrs)' : `${m} Mo`}
                </text>
              </g>
            );
          })}

          {/* Curves */}
          <path d={currentAreaPath} fill="url(#paceAreaGrad)" />
          <path d={boostedPath} fill="none" stroke="#8b5cf6" strokeWidth="2.5" strokeDasharray="6 4" />
          <path d={consistentPath} fill="none" stroke="#10b981" strokeWidth="3" />
          <path d={currentPacePath} fill="none" stroke="#3b82f6" strokeWidth="3" />

          {/* Active Month Vertical Indicator & Points */}
          <line
            x1={getX(activePoint.month)}
            y1={pad.top}
            x2={getX(activePoint.month)}
            y2={pad.top + plotH}
            stroke="rgba(59,130,246,0.4)"
            strokeWidth="1.5"
          />
          <circle cx={getX(activePoint.month)} cy={getY(activePoint.boosted)} r="4.5" fill="#8b5cf6" stroke="#fff" strokeWidth="1.5" />
          <circle cx={getX(activePoint.month)} cy={getY(activePoint.consistent)} r="5" fill="#10b981" stroke="#fff" strokeWidth="1.5" />
          <circle cx={getX(activePoint.month)} cy={getY(activePoint.currentPace)} r="5" fill="#3b82f6" stroke="#fff" strokeWidth="1.5" />

          {/* Interactive Hover/Tap Columns */}
          {series.map((p) => {
            const colW = plotW / 24;
            return (
              <rect
                key={p.month}
                x={getX(p.month) - colW / 2}
                y={pad.top}
                width={colW}
                height={plotH}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={() => setHoveredMonth(p.month)}
                onClick={() => setHoveredMonth(p.month)}
              />
            );
          })}
        </svg>
      </div>

      {/* 2-Year Milestone Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem' }}>
        <div style={{ background: 'rgba(59,130,246,0.1)', padding: '0.9rem 1rem', borderRadius: '10px' }}>
          <div className="text-muted" style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <CalendarCheck size={14} /> Year-2 Estimate ({consistencyPct}% Pace)
          </div>
          <div style={{ fontSize: '1.2rem', fontWeight: '700', color: 'var(--primary)', marginTop: '0.2rem' }}>
            UGX {endPoint.currentPace.toLocaleString()}
          </div>
          <div className="text-muted" style={{ fontSize: '0.75rem' }}>
            3x Loan Limit: UGX {(endPoint.currentPace * 3).toLocaleString()}
          </div>
        </div>

        <div style={{ background: 'rgba(16,185,129,0.12)', padding: '0.9rem 1rem', borderRadius: '10px' }}>
          <div className="text-muted" style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Sparkles size={14} /> Year-2 at 100% Consistency
          </div>
          <div style={{ fontSize: '1.2rem', fontWeight: '700', color: 'var(--success)', marginTop: '0.2rem' }}>
            UGX {endPoint.consistent.toLocaleString()}
          </div>
          <div className="text-muted" style={{ fontSize: '0.75rem' }}>
            +{Math.max(0, endPoint.consistent - endPoint.currentPace).toLocaleString()} UGX extra vs {consistencyPct}% pace
          </div>
        </div>

        <div style={{ background: 'rgba(139,92,246,0.12)', padding: '0.9rem 1rem', borderRadius: '10px' }}>
          <div className="text-muted" style={{ fontSize: '0.78rem' }}>Year-2 Boosted (+25% / mo)</div>
          <div style={{ fontSize: '1.2rem', fontWeight: '700', color: '#8b5cf6', marginTop: '0.2rem' }}>
            UGX {endPoint.boosted.toLocaleString()}
          </div>
          <div className="text-muted" style={{ fontSize: '0.75rem' }}>
            3x Loan Limit: UGX {(endPoint.boosted * 3).toLocaleString()}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SavingsGrowthChart;
