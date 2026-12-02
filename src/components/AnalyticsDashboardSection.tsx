import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  FileText,
  Globe2,
  Monitor,
  MousePointerClick,
  RefreshCw,
  Smartphone,
  Tablet,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  AnalyticsEventRecord,
  buildAnalyticsSummary,
  formatMonthLabel,
} from '../services/analytics';

interface AnalyticsDashboardSectionProps {
  events: AnalyticsEventRecord[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

export const AnalyticsDashboardSection: React.FC<AnalyticsDashboardSectionProps> = ({
  events,
  loading,
  error,
  onRefresh,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string | 'all'>('all');
  const [monthWindow, setMonthWindow] = useState<6 | 12>(6);

  const summary = useMemo(
    () => buildAnalyticsSummary(events, selectedMonth, monthWindow),
    [events, selectedMonth, monthWindow]
  );

  const maxMonthlyValue = useMemo(() => {
    let maxVal = 0;
    for (const pt of summary.monthlySeries) {
      if (pt.pageViews > maxVal) maxVal = pt.pageViews;
      if (pt.visits > maxVal) maxVal = pt.visits;
    }
    return maxVal;
  }, [summary.monthlySeries]);

  const deviceIcon = (deviceType: 'mobile' | 'tablet' | 'desktop') => {
    if (deviceType === 'mobile') return <Smartphone className="w-3.5 h-3.5 text-[#0D5B36]" />;
    if (deviceType === 'tablet') return <Tablet className="w-3.5 h-3.5 text-amber-600" />;
    return <Monitor className="w-3.5 h-3.5 text-slate-800" />;
  };

  return (
    <section className="space-y-4">
      {/* Section Header & Controls */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <h2 className="text-base sm:text-lg font-black text-slate-950 tracking-tight">
              Website Visits &amp; Audience Analytics
            </h2>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[#0D5B36] text-[10px] font-extrabold uppercase tracking-wider">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0D5B36] animate-pulse" />
              Live Firestore
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Real-time visitor sessions, page views, monthly trends, and geographic reach recorded in Firestore.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter analytics by month"
            value={selectedMonth}
            onChange={e => setSelectedMonth(e.target.value)}
            className="bg-[#FAFAF8] border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-[#FFD600] cursor-pointer"
          >
            <option value="all">All Recorded Months</option>
            {summary.availableMonths.map(mk => (
              <option key={mk} value={mk}>
                {formatMonthLabel(mk, false)}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 border border-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            title="Refresh Firestore analytics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#0D5B36]' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl px-4 py-3 text-xs font-medium">
          {error}
        </div>
      )}

      {/* 4 Real Traffic KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Website Visits
            </p>
            <Users className="w-4 h-4 text-[#0D5B36]" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="text-2xl sm:text-3xl font-black text-slate-950 tabular-nums">
              {summary.totalVisits.toLocaleString()}
            </p>
            {summary.monthGrowthPct !== null && (
              <span
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                  summary.monthGrowthPct >= 0
                    ? 'bg-emerald-50 text-[#0D5B36] border border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border border-rose-200'
                }`}
              >
                {summary.monthGrowthPct >= 0 ? (
                  <TrendingUp className="w-2.5 h-2.5" />
                ) : (
                  <TrendingDown className="w-2.5 h-2.5" />
                )}
                {summary.monthGrowthPct >= 0 ? '+' : ''}
                {summary.monthGrowthPct}%
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.todayVisits.toLocaleString()} session{summary.todayVisits === 1 ? '' : 's'} today
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Page Views
            </p>
            <MousePointerClick className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-slate-950 mt-2 tabular-nums">
            {summary.totalPageViews.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.pagesPerVisit} pages / visit • {summary.todayPageViews.toLocaleString()} today
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Unique Visitors
            </p>
            <Activity className="w-4 h-4 text-slate-800" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-[#0D5B36] mt-2 tabular-nums">
            {summary.uniqueVisitors.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {summary.returningVisitors.toLocaleString()} returning browser{summary.returningVisitors === 1 ? '' : 's'}
          </p>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Geography Reach
            </p>
            <Globe2 className="w-4 h-4 text-[#0D5B36]" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-slate-950 mt-2 tabular-nums">
            {summary.activeCountriesCount.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 truncate">
            Top: <span className="font-bold text-slate-700">{summary.topCountryName}</span>
          </p>
        </div>
      </div>

      {/* Monthly Analytics Chart */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#0D5B36]" />
              <h3 className="text-sm sm:text-base font-black text-slate-950 tracking-tight">
                Monthly Analytics
              </h3>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Website visits vs. total page views by month. Click any month bar to filter breakdown panels below.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-3 text-[11px] font-bold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#0D5B36]" />
                Visits
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#FFD600] border border-amber-400" />
                Page Views
              </span>
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200">
              {([6, 12] as const).map(win => (
                <button
                  key={win}
                  type="button"
                  onClick={() => setMonthWindow(win)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                    monthWindow === win
                      ? 'bg-[#111315] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {win}M
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl bg-[#FAFAF8] border border-slate-200/80 p-4 sm:p-5">
          <div className="overflow-x-auto">
            <div
              className={`grid gap-2 sm:gap-3 items-end h-44 ${
                monthWindow === 12 ? 'grid-cols-12 min-w-[560px]' : 'grid-cols-6'
              }`}
            >
            {summary.monthlySeries.map(point => {
              const visitHeightPct =
                maxMonthlyValue > 0 && point.visits > 0
                  ? Math.max(8, Math.round((point.visits / maxMonthlyValue) * 100))
                  : 0;
              const viewHeightPct =
                maxMonthlyValue > 0 && point.pageViews > 0
                  ? Math.max(8, Math.round((point.pageViews / maxMonthlyValue) * 100))
                  : 0;
              const isSelected = selectedMonth === point.monthKey;

              return (
                <button
                  key={point.monthKey}
                  type="button"
                  onClick={() =>
                    setSelectedMonth(prev => (prev === point.monthKey ? 'all' : point.monthKey))
                  }
                  title={`${point.label}: ${point.visits} visits, ${point.pageViews} page views`}
                  className={`group flex flex-col items-center justify-end h-full rounded-xl px-1 pt-2 pb-1.5 transition cursor-pointer ${
                    isSelected
                      ? 'bg-white ring-2 ring-[#0D5B36] shadow-xs'
                      : 'hover:bg-white/80'
                  }`}
                >
                  <div className="text-[10px] font-extrabold text-slate-700 tabular-nums mb-1.5">
                    {point.pageViews > 0 ? point.pageViews : ''}
                  </div>
                  <div className="w-full flex items-end justify-center gap-1 flex-1 min-h-0 px-0.5">
                    <div
                      className="w-2.5 sm:w-3.5 rounded-t-md bg-[#0D5B36] transition-all duration-300"
                      style={{ height: visitHeightPct > 0 ? `${visitHeightPct}%` : '2px', opacity: visitHeightPct > 0 ? 1 : 0.15 }}
                    />
                    <div
                      className="w-2.5 sm:w-3.5 rounded-t-md bg-[#FFD600] border border-amber-400/70 transition-all duration-300"
                      style={{ height: viewHeightPct > 0 ? `${viewHeightPct}%` : '2px', opacity: viewHeightPct > 0 ? 1 : 0.25 }}
                    />
                  </div>
                  <span
                    className={`mt-2 text-[10px] font-bold truncate max-w-full ${
                      isSelected ? 'text-[#0D5B36]' : 'text-slate-500 group-hover:text-slate-900'
                    }`}
                  >
                    {point.shortLabel}
                  </span>
                </button>
              );
            })}
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <span>
              Selected period:{' '}
              <strong className="text-slate-950">
                {selectedMonth === 'all' ? 'All Recorded Months' : formatMonthLabel(selectedMonth, false)}
              </strong>
            </span>
            <span>
              {formatMonthLabel(summary.currentMonthKey, false)}:{' '}
              <strong className="text-[#0D5B36] tabular-nums">
                {summary.currentMonthVisits.toLocaleString()} visits
              </strong>{' '}
              •{' '}
              <strong className="text-slate-950 tabular-nums">
                {summary.currentMonthPageViews.toLocaleString()} views
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Page Views Breakdown + Geography Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Pages */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#0D5B36]" />
              <h3 className="text-sm sm:text-base font-black text-slate-950 tracking-tight">
                Page Views Breakdown
              </h3>
            </div>
            <span className="text-[11px] font-bold text-slate-500 tabular-nums">
              {summary.topPages.length} page{summary.topPages.length === 1 ? '' : 's'}
            </span>
          </div>

          {summary.topPages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#FAFAF8] p-6 text-center text-xs text-slate-500">
              {loading ? 'Loading real page view metrics from Firestore...' : 'No page views recorded in this period yet.'}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {summary.topPages.map(row => (
                <div
                  key={row.pageKey}
                  className="bg-[#FAFAF8] border border-slate-200/80 rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-950 truncate">
                        {row.pageTitle}
                      </p>
                      <p className="text-[10px] font-mono text-slate-500 truncate">/{row.pageKey}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-black text-slate-950 tabular-nums">
                        {row.views.toLocaleString()} view{row.views === 1 ? '' : 's'}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500 tabular-nums">
                        {row.visits.toLocaleString()} visit{row.visits === 1 ? '' : 's'} ({row.sharePct}%)
                      </p>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0D5B36] transition-all duration-300"
                      style={{ width: `${Math.max(4, row.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Geography Breakdown */}
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe2 className="w-4 h-4 text-[#0D5B36]" />
              <h3 className="text-sm sm:text-base font-black text-slate-950 tracking-tight">
                Geography (Countries &amp; Regions)
              </h3>
            </div>
            <span className="text-[11px] font-bold text-slate-500 tabular-nums">
              {summary.geography.length} location{summary.geography.length === 1 ? '' : 's'}
            </span>
          </div>

          {summary.geography.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#FAFAF8] p-6 text-center text-xs text-slate-500">
              {loading ? 'Loading visitor geography from Firestore...' : 'No visitor geography recorded in this period yet.'}
            </div>
          ) : (
            <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
              {summary.geography.map(geo => (
                <div
                  key={`${geo.countryCode}-${geo.country}`}
                  className="bg-[#FAFAF8] border border-slate-200/80 rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-6 rounded-md bg-[#111315] text-[#FFD600] text-[10px] font-black flex items-center justify-center shrink-0 tracking-wider">
                        {geo.countryCode}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-950 truncate">
                          {geo.country}
                        </p>
                        {geo.regions.length > 0 && (
                          <p className="text-[10px] text-slate-500 truncate">
                            {geo.regions.join(' • ')}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-black text-slate-950 tabular-nums">
                        {geo.visits.toLocaleString()} visit{geo.visits === 1 ? '' : 's'}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500 tabular-nums">
                        {geo.views.toLocaleString()} view{geo.views === 1 ? '' : 's'} ({geo.sharePct}%)
                      </p>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#FFD600] transition-all duration-300"
                      style={{ width: `${Math.max(4, geo.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Devices & Traffic Sources + Live Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
          <h3 className="text-sm font-black text-slate-950 tracking-tight">
            Devices &amp; Traffic Sources
          </h3>

          <div className="space-y-2">
            {summary.devices.map(dev => (
              <div
                key={dev.deviceType}
                className="bg-[#FAFAF8] border border-slate-200/80 rounded-xl px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  {deviceIcon(dev.deviceType)}
                  <span className="text-xs font-bold text-slate-900">{dev.label}</span>
                </div>
                <span className="text-xs font-black text-slate-950 tabular-nums">
                  {dev.visits.toLocaleString()} ({dev.sharePct}%)
                </span>
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-slate-200/80 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Top Referrers
            </p>
            {summary.referrers.length === 0 ? (
              <p className="text-xs text-slate-400">No referrer data yet.</p>
            ) : (
              summary.referrers.slice(0, 4).map(ref => (
                <div key={ref.source} className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-700 truncate">{ref.source}</span>
                  <span className="font-black text-slate-950 tabular-nums">
                    {ref.visits.toLocaleString()} ({ref.sharePct}%)
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-2 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#0D5B36]" />
              <h3 className="text-sm font-black text-slate-950 tracking-tight">
                Recent Live Visits (Firestore)
              </h3>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              Latest {summary.recentEvents.length} events
            </span>
          </div>

          {summary.recentEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-[#FAFAF8] p-6 text-center text-xs text-slate-500">
              {loading ? 'Connecting to Firestore telemetry...' : 'No visitor activity recorded yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                    <th className="pb-2 pr-3">Page</th>
                    <th className="pb-2 pr-3">Location</th>
                    <th className="pb-2 pr-3">Device</th>
                    <th className="pb-2 pr-3">Source</th>
                    <th className="pb-2 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {summary.recentEvents.map(ev => (
                    <tr key={ev.eventId} className="hover:bg-[#FAFAF8] transition-colors">
                      <td className="py-2.5 pr-3 font-bold text-slate-950">
                        <span className="inline-flex items-center gap-1.5">
                          {ev.isNewSession && (
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-[#0D5B36] shrink-0"
                              title="Session start"
                            />
                          )}
                          <span className="truncate max-w-[160px]">{ev.pageTitle}</span>
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 text-slate-700 whitespace-nowrap">
                        {ev.country}
                        {ev.region ? ` (${ev.region})` : ''}
                      </td>
                      <td className="py-2.5 pr-3 capitalize text-slate-600">{ev.deviceType}</td>
                      <td className="py-2.5 pr-3 text-slate-600 truncate max-w-[110px]">
                        {ev.referrer}
                      </td>
                      <td className="py-2.5 text-right text-[11px] text-slate-500 whitespace-nowrap tabular-nums">
                        {new Date(ev.createdAtMs).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
