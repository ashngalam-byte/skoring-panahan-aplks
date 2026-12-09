/**
 * Pengelola Halaman Statistik & Perbandingan Sesi
 * Menggunakan SVG interaktif murni (tanpa dependensi eksternal) agar cepat & andal offline.
 */
(function (global) {
    'use strict';

    const state = {
        sessions: [],
        rambahanAverages: [],
    };

    let dom = {};

    function cacheDom() {
        dom = {
            athleteFilter: document.getElementById('stats-filter-athlete'),
            dateFrom: document.getElementById('stats-date-from'),
            dateTo: document.getElementById('stats-date-to'),
            kpiSessions: document.getElementById('kpi-total-sessions'),
            kpiBest: document.getElementById('kpi-best-score'),
            kpiAvgSession: document.getElementById('kpi-avg-session'),
            kpiAvgArrow: document.getElementById('kpi-avg-arrow'),
            kpiTotalX: document.getElementById('kpi-total-x'),
            trendContainer: document.getElementById('chart-trend-container'),
            rambahanContainer: document.getElementById('chart-rambahan-container'),
            compareA: document.getElementById('compare-session-a'),
            compareB: document.getElementById('compare-session-b'),
            compareResult: document.getElementById('compare-result-container'),
            filterGuide: document.getElementById('stats-filter-guide'),
            filterGuideToggle: document.getElementById('btn-toggle-filter-guide'),
        };
    }

    function populateAthleteFilter(athletes) {
        if (!dom.athleteFilter) return;
        const prev = dom.athleteFilter.value;
        const opts = ['<option value="">Semua Atlet</option>'];
        (athletes || []).forEach((ath) => {
            opts.push(`<option value="${ath.id}">${global.AppUtils.escapeHtml(ath.name)}</option>`);
        });
        dom.athleteFilter.innerHTML = opts.join('');
        if (prev) dom.athleteFilter.value = prev;
    }

    async function loadStats() {
        try {
            const res = await global.ArcheryApi.getStats({
                athlete_id: dom.athleteFilter.value,
                date_from: dom.dateFrom.value,
                date_to: dom.dateTo.value,
            });
            const s = res.summary || {};
            state.sessions = res.sessions || [];
            state.rambahanAverages = res.rambahan_averages || [];

            dom.kpiSessions.textContent = String(s.total_sessions || 0);
            dom.kpiBest.textContent = String(s.best_score || 0);
            dom.kpiAvgSession.textContent = Number(s.avg_session_score || 0).toFixed(1);
            dom.kpiAvgArrow.textContent = Number(s.avg_per_arrow || 0).toFixed(2);
            dom.kpiTotalX.textContent = String(s.total_x || 0);

            renderTrendChart();
            renderRambahanChart();
            populateCompareSelectors();
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal memuat statistik.', 'error');
        }
    }

    // Kurva halus (catmull-rom -> cubic bezier) bergaya grafik saham
    function smoothLinePath(points) {
        if (points.length === 0) return '';
        if (points.length === 1) return `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
        if (points.length === 2) {
            return `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)},${points[1].y.toFixed(1)}`;
        }
        let d = `M ${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
        for (let i = 0; i < points.length - 1; i++) {
            const p0 = points[Math.max(0, i - 1)];
            const p1 = points[i];
            const p2 = points[i + 1];
            const p3 = points[Math.min(points.length - 1, i + 2)];
            const cp1x = p1.x + (p2.x - p0.x) / 6;
            const cp1y = p1.y + (p2.y - p0.y) / 6;
            const cp2x = p2.x - (p3.x - p1.x) / 6;
            const cp2y = p2.y - (p3.y - p1.y) / 6;
            d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
        }
        return d;
    }

    function renderTrendChart() {
        const esc = global.AppUtils.escapeHtml;
        const W = 560;
        const H = 240;
        const padL = 44;
        const padR = 20;
        const padT = 20;
        const padB = 38;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;

        const hasData = state.sessions.length > 0;

        let maxVal, minVal, span;
        if (hasData) {
            const scores = state.sessions.map((s) => s.total_score);
            const rawMax = Math.max(...scores, 100);
            const rawMin = Math.min(...scores, 0);
            maxVal = Math.ceil(rawMax / 50) * 50 || 720;
            minVal = Math.max(0, Math.floor(rawMin / 50) * 50 - 50);
        } else {
            maxVal = 720;
            minVal = 0;
        }
        span = Math.max(10, maxVal - minVal);

        let gridSvg = '';
        for (let i = 0; i <= 4; i++) {
            const val = Math.round(minVal + (span * i) / 4);
            const gy = padT + plotH - (plotH * i) / 4;
            gridSvg += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="#e2e8f0" stroke-dasharray="3 3" />`;
            gridSvg += `<text x="${padL - 8}" y="${gy + 4}" text-anchor="end" font-size="10.5" font-weight="600" fill="#334155">${val}</text>`;
        }

        let dataSvg = '';
        if (hasData) {
            const pts = state.sessions.map((s, idx) => {
                const x = state.sessions.length === 1
                    ? padL + plotW / 2
                    : padL + (idx / (state.sessions.length - 1)) * plotW;
                const y = padT + plotH - ((s.total_score - minVal) / span) * plotH;
                return { x, y, s };
            });
            // Kurva halus bergaya grafik saham (catmull-rom -> bezier)
            const linePath = smoothLinePath(pts);
            if (pts.length > 1) {
                const areaD = `M ${pts[0].x.toFixed(1)},${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} ${linePath.replace(/^M [^ ]+ /, '')} L ${pts[pts.length - 1].x.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;
                dataSvg += `<path d="${areaD}" fill="url(#scoreAreaGrad)" />`;
                dataSvg += `<path d="${linePath}" fill="none" stroke="#16a34a" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round" filter="url(#scoreGlow)" />`;
            } else if (pts.length === 1) {
                dataSvg += `<circle cx="${pts[0].x.toFixed(1)}" cy="${pts[0].y.toFixed(1)}" r="5" fill="#16a34a" stroke="#ffffff" stroke-width="2" />`;
            }
            dataSvg += pts
                .map((p, idx) => {
                    const showLabel = state.sessions.length <= 8 || idx === 0 || idx === state.sessions.length - 1 || idx % Math.ceil(state.sessions.length / 6) === 0;
                    const dateShort = p.s.session_date.slice(5);
                    return `
                        <g>
                            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" fill="#16a34a" stroke="#ffffff" stroke-width="2">
                                <title>${esc(p.s.session_date)} • ${esc(p.s.athlete_name)} • Skor: ${p.s.total_score}</title>
                            </circle>
                            <text x="${p.x.toFixed(1)}" y="${(p.y - 9).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#1d4ed8">${p.s.total_score}</text>
                            ${showLabel ? `<text x="${p.x.toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" font-weight="600" fill="#334155">${esc(dateShort)}</text>` : ''}
                        </g>
                    `;
                })
                .join('');
        } else {
            dataSvg = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="13" font-weight="600" fill="#475569">Belum ada data sesi latihan untuk ditampilkan.</text>`;
        }

        dom.trendContainer.innerHTML = `
            <svg viewBox="0 0 ${W} ${H}" width="100%" height="240" role="img" aria-label="Grafik Perkembangan Skor">
                <defs>
                    <linearGradient id="scoreAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#16a34a" stop-opacity="0.30"></stop>
                        <stop offset="100%" stop-color="#16a34a" stop-opacity="0.02"></stop>
                    </linearGradient>
                    <filter id="scoreGlow" x="-20%" y="-20%" width="140%" height="140%">
                        <feGaussianBlur stdDeviation="2.2" result="blur" />
                        <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
                    </filter>
                </defs>
                ${gridSvg}
                ${dataSvg}
            </svg>
        `;
    }

    function renderRambahanChart() {
        const hasAny = state.rambahanAverages.some((r) => r.count > 0);

        const W = 560;
        const H = 240;
        const padL = 44;
        const padR = 20;
        const padT = 20;
        const padB = 38;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;

        const maxVal = hasAny
            ? Math.max(60, ...state.rambahanAverages.map((r) => Math.ceil(r.avg_score)))
            : 60;

        let gridSvg = '';
        for (let i = 0; i <= 4; i++) {
            const val = Math.round((maxVal * i) / 4);
            const gy = padT + plotH - (plotH * i) / 4;
            gridSvg += `<line x1="${padL}" y1="${gy}" x2="${W - padR}" y2="${gy}" stroke="#e2e8f0" stroke-dasharray="3 3" />`;
            gridSvg += `<text x="${padL - 8}" y="${gy + 4}" text-anchor="end" font-size="10.5" font-weight="600" fill="#334155">${val}</text>`;
        }

        const barSlot = plotW / 12;
        const barW = Math.min(28, barSlot * 0.64);

        let barsSvg = '';
        if (hasAny) {
            barsSvg = state.rambahanAverages
                .map((item, idx) => {
                    const bx = padL + idx * barSlot + (barSlot - barW) / 2;
                    const bh = (item.avg_score / maxVal) * plotH;
                    const by = padT + plotH - bh;
                    const fill = item.count > 0 ? 'url(#barGrad)' : '#e2e8f0';
                    return `
                        <g>
                            <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="4" fill="${fill}">
                                <title>Rambahan ${item.rambahan_no}: Rata-rata ${item.avg_score} (${item.count} sesi)</title>
                            </rect>
                            ${item.count > 0 ? `<text x="${(bx + barW / 2).toFixed(1)}" y="${(by - 5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#166534">${item.avg_score}</text>` : ''}
                            <text x="${(bx + barW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" font-weight="600" fill="#334155">R${item.rambahan_no}</text>
                        </g>
                    `;
                })
                .join('');
        } else {
            // Tampilkan kerangka rambahan (R1–R12) walau belum ada data
            barsSvg = Array.from({ length: 12 }, (_, idx) => {
                const bx = padL + idx * barSlot + (barSlot - barW) / 2;
                const by = padT + plotH - 2;
                return `
                    <g>
                        <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="2" rx="4" fill="#e2e8f0"></rect>
                        <text x="${(bx + barW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" font-weight="600" fill="#334155">R${idx + 1}</text>
                    </g>
                `;
            }).join('');
            barsSvg += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" font-size="13" font-weight="600" fill="#475569">Belum ada data rambahan untuk dianalisis.</text>`;
        }

        dom.rambahanContainer.innerHTML = `
            <svg viewBox="0 0 ${W} ${H}" width="100%" height="240" role="img" aria-label="Grafik Rata-rata Skor Per Rambahan">
                <defs>
                    <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="#22c55e" stop-opacity="0.95"></stop>
                        <stop offset="100%" stop-color="#16a34a" stop-opacity="0.55"></stop>
                    </linearGradient>
                </defs>
                ${gridSvg}
                ${barsSvg}
            </svg>
        `;
    }

    function populateCompareSelectors() {
        const esc = global.AppUtils.escapeHtml;
        const opts = ['<option value="">-- Pilih Sesi --</option>'];
        state.sessions
            .slice()
            .reverse()
            .forEach((s) => {
                opts.push(`<option value="${s.id}">${esc(s.session_date)} — ${esc(s.athlete_name)} (Skor: ${s.total_score})</option>`);
            });

        const html = opts.join('');
        dom.compareA.innerHTML = html;
        dom.compareB.innerHTML = html;

        if (state.sessions.length >= 2) {
            dom.compareA.value = String(state.sessions[state.sessions.length - 2].id);
            dom.compareB.value = String(state.sessions[state.sessions.length - 1].id);
        } else if (state.sessions.length === 1) {
            dom.compareA.value = String(state.sessions[0].id);
        }
        renderComparison();
    }

    function renderComparison() {
        const idA = parseInt(dom.compareA.value || '0', 10);
        const idB = parseInt(dom.compareB.value || '0', 10);
        const sA = state.sessions.find((s) => s.id === idA);
        const sB = state.sessions.find((s) => s.id === idB);

        if (!sA || !sB) {
            dom.compareResult.innerHTML = '<div class="chart-empty compare-empty">Pilih dua sesi latihan di atas untuk membandingkan detail skor antarsesi.</div>';
            return;
        }

        const esc = global.AppUtils.escapeHtml;
        const diffCell = (a, b, decimals = 0) => {
            if (a === null || b === null || a === undefined || b === undefined) return '<td>—</td>';
            const d = b - a;
            const sign = d > 0 ? '+' : '';
            const cls = d > 0 ? 'diff-pos' : d < 0 ? 'diff-neg' : '';
            const txt = decimals > 0 ? `${sign}${d.toFixed(decimals)}` : `${sign}${d}`;
            return `<td class="${cls}">${txt}</td>`;
        };

        const group4Rows = ['Rambahan 1–4', 'Rambahan 5–8', 'Rambahan 9–12']
            .map((label, idx) => {
                const a = sA.subtotals_4?.[idx] ?? null;
                const b = sB.subtotals_4?.[idx] ?? null;
                return `<tr><td>${label}</td><td>${a ?? '—'}</td><td>${b ?? '—'}</td>${diffCell(a, b)}</tr>`;
            })
            .join('');

        const rmbRows = Array.from({ length: 12 }, (_, idx) => {
            const a = sA.rambahan_totals?.[idx] ?? null;
            const b = sB.rambahan_totals?.[idx] ?? null;
            return `<tr><td>Rambahan ${idx + 1}</td><td>${a ?? '—'}</td><td>${b ?? '—'}</td>${diffCell(a, b)}</tr>`;
        }).join('');

        dom.compareResult.innerHTML = `
            <div class="table-scroll-wrapper">
                <table class="compare-table">
                    <thead>
                        <tr>
                            <th>Metrik Perbandingan</th>
                            <th>Sesi A (${esc(sA.session_date)} • ${esc(sA.athlete_name)})</th>
                            <th>Sesi B (${esc(sB.session_date)} • ${esc(sB.athlete_name)})</th>
                            <th>Selisih (B - A)</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td>Total Score (12 Rambahan)</td>
                            <td><strong>${sA.total_score}</strong></td>
                            <td><strong>${sB.total_score}</strong></td>
                            ${diffCell(sA.total_score, sB.total_score)}
                        </tr>
                        <tr>
                            <td>Rata-rata per Panah</td>
                            <td>${sA.avg_per_arrow.toFixed(2)}</td>
                            <td>${sB.avg_per_arrow.toFixed(2)}</td>
                            ${diffCell(sA.avg_per_arrow, sB.avg_per_arrow, 2)}
                        </tr>
                        <tr>
                            <td>Jumlah Nilai X</td>
                            <td>${sA.x_count}</td>
                            <td>${sB.x_count}</td>
                            ${diffCell(sA.x_count, sB.x_count)}
                        </tr>
                        ${group4Rows}
                        ${rmbRows}
                    </tbody>
                </table>
            </div>
        `;
    }

    function showFilterGuide() {
        if (!dom.filterGuide) return;
        dom.filterGuide.classList.remove('is-collapsed');
        if (dom.filterGuideToggle) dom.filterGuideToggle.textContent = 'Sembunyikan';
    }

    function hideFilterGuide() {
        if (!dom.filterGuide) return;
        dom.filterGuide.classList.add('is-collapsed');
        if (dom.filterGuideToggle) dom.filterGuideToggle.textContent = 'Tampilkan';
    }

    function bindEvents() {
        document.getElementById('btn-refresh-stats').addEventListener('click', loadStats);
        dom.athleteFilter.addEventListener('change', loadStats);
        dom.compareA.addEventListener('change', renderComparison);
        dom.compareB.addEventListener('change', renderComparison);
        if (dom.filterGuideToggle) {
            dom.filterGuideToggle.addEventListener('click', () => {
                if (dom.filterGuide.classList.contains('is-collapsed')) showFilterGuide();
                else hideFilterGuide();
            });
        }
    }

    function init() {
        cacheDom();
        bindEvents();
        showFilterGuide();
        loadStats();
    }

    global.StatsPage = {
        init,
        reload: loadStats,
        showFilterGuide,
        populateAthleteFilter,
    };
})(window);
