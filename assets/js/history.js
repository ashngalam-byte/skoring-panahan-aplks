/**
 * Pengelola Halaman Riwayat Latihan
 */
(function (global) {
    'use strict';

    const state = {
        sessions: [],
        activeDetailId: null,
        searchTimer: null,
    };

    let dom = {};

    function cacheDom() {
        dom = {
            tbody: document.getElementById('history-tbody'),
            search: document.getElementById('history-search'),
            athleteFilter: document.getElementById('history-filter-athlete'),
            dateFrom: document.getElementById('history-date-from'),
            dateTo: document.getElementById('history-date-to'),
            detailBody: document.getElementById('detail-modal-body'),
            detailTitle: document.getElementById('detail-modal-title'),
            detailOpenBtn: document.getElementById('detail-open-btn'),
            detailPdfBtn: document.getElementById('detail-pdf-btn'),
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

    async function loadHistory() {
        try {
            const res = await global.ArcheryApi.getSessions({
                q: dom.search.value.trim(),
                athlete_id: dom.athleteFilter.value,
                date_from: dom.dateFrom.value,
                date_to: dom.dateTo.value,
            });
            state.sessions = res.sessions || [];
            renderTable();
        } catch (err) {
            dom.tbody.innerHTML = `<tr><td colspan="8" class="empty-cell">${global.AppUtils.escapeHtml(err.message)}</td></tr>`;
        }
    }

    function renderTable() {
        if (!state.sessions.length) {
            dom.tbody.innerHTML = '<tr><td colspan="8" class="empty-cell">Belum ada riwayat latihan yang sesuai filter.</td></tr>';
            return;
        }

        const esc = global.AppUtils.escapeHtml;
        dom.tbody.innerHTML = state.sessions
            .map((s) => {
                const dateLabel = global.AppUtils.formatDateDisplay(s.session_date);
                return `
                    <tr>
                        <td data-label="Tanggal">${esc(dateLabel)}</td>
                        <td data-label="Atlet"><strong>${esc(s.athlete_name)}</strong></td>
                        <td data-label="Pelatih">${esc(s.coach_name || '-')}</td>
                        <td data-label="Jarak">${esc(s.distance || '-')}</td>
                        <td data-label="Panah">${s.filled_arrows} / 72</td>
                        <td data-label="X">${s.x_count}</td>
                        <td data-label="Total Skor"><span class="score-badge">${s.total_score}</span></td>
                        <td data-label="Aksi">
                            <div class="row-actions">
                                <button type="button" class="btn btn-secondary btn-sm" data-action="detail" data-id="${s.id}">Detail</button>
                                <button type="button" class="btn btn-primary btn-sm" data-action="open" data-id="${s.id}">Buka</button>
                                <a class="btn btn-outline btn-sm" href="${esc(global.ArcheryApi.resolveUrl(`api/export_pdf.php?id=${s.id}`))}" target="_blank" rel="noopener">PDF</a>
                                <button type="button" class="btn btn-outline-danger btn-sm" data-action="delete" data-id="${s.id}">Hapus</button>
                            </div>
                        </td>
                    </tr>
                `;
            })
            .join('');
    }

    function buildReadOnlyScoreTableHtml(session) {
        const esc = global.AppUtils.escapeHtml;
        let rowsHtml = '';
        for (let r = 0; r < 12; r++) {
            let arrowCells = '';
            for (let a = 0; a < 6; a++) {
                const val = session.arrows?.[r]?.[a] ?? '';
                arrowCells += `<td class="cell-arrow"><div class="arrow-input" style="display:grid;place-items:center;height:34px;">${esc(val)}</div></td>`;
            }

            const rt = session.rambahan_totals?.[r]?.total;
            const sub1Html = `<td class="cell-subtotal cell-sub-1 ${rt === null || rt === undefined ? 'is-empty' : ''}">${rt === null || rt === undefined ? '—' : rt}</td>`;

            let sub2Html = '';
            if (r % 2 === 0) {
                const v2 = session.subtotals_2?.[Math.floor(r / 2)];
                sub2Html = `<td class="cell-subtotal cell-sub-2 ${v2 === null || v2 === undefined ? 'is-empty' : ''}" rowspan="2">${v2 === null || v2 === undefined ? '—' : v2}</td>`;
            }

            let sub4Html = '';
            if (r % 4 === 0) {
                const v4 = session.subtotals_4?.[Math.floor(r / 4)];
                sub4Html = `<td class="cell-subtotal cell-sub-4 ${v4 === null || v4 === undefined ? 'is-empty' : ''}" rowspan="4">${v4 === null || v4 === undefined ? '—' : v4}</td>`;
            }

            rowsHtml += `<tr><td class="cell-rambahan">${r + 1}</td>${arrowCells}${sub1Html}${sub2Html}${sub4Html}</tr>`;
        }

        const sum2 = (session.subtotals_2 || []).reduce((acc, v) => acc + (v ?? 0), 0);
        const sum4 = (session.subtotals_4 || []).reduce((acc, v) => acc + (v ?? 0), 0);
        const labels2 = ['R1–2', 'R3–4', 'R5–6', 'R7–8', 'R9–10', 'R11–12'];
        const labels4 = ['R1–4', 'R5–8', 'R9–12'];
        const p2 = labels2.map((lbl, i) => `<span class="b-pill">${lbl}: <strong>${session.subtotals_2?.[i] ?? '—'}</strong></span>`).join('');
        const p4 = labels4.map((lbl, i) => `<span class="b-pill b-pill-accent">${lbl}: <strong>${session.subtotals_4?.[i] ?? '—'}</strong></span>`).join('');

        return `
            <div class="live-metrics-strip" style="margin-top:0;padding-top:0;border-top:none;margin-bottom:12px;">
                <div class="metric-chip"><span>Atlet</span><strong>${esc(session.athlete_name)}</strong></div>
                <div class="metric-chip"><span>Tanggal</span><strong>${esc(global.AppUtils.formatDateDisplay(session.session_date))}</strong></div>
                <div class="metric-chip"><span>Pelatih</span><strong>${esc(session.coach_name || '-')}</strong></div>
                <div class="metric-chip"><span>Jarak / Panah</span><strong>${esc(session.distance || '-')} (${session.filled_arrows}/72)</strong></div>
                <div class="metric-chip metric-chip-blue"><span>Total Score</span><strong>${session.total_score}</strong></div>
            </div>
            <div class="table-scroll-wrapper">
                <table class="scoring-table">
                    <thead>
                        <tr>
                            <th rowspan="2" class="col-rambahan"><span class="th-full">RAMBAHAN</span><span class="th-short">RMB</span></th>
                            <th rowspan="2" class="col-arrow"><span class="th-full">ARROW 1</span><span class="th-short">A1</span></th>
                            <th rowspan="2" class="col-arrow"><span class="th-full">ARROW 2</span><span class="th-short">A2</span></th>
                            <th rowspan="2" class="col-arrow"><span class="th-full">ARROW 3</span><span class="th-short">A3</span></th>
                            <th rowspan="2" class="col-arrow"><span class="th-full">ARROW 4</span><span class="th-short">A4</span></th>
                            <th rowspan="2" class="col-arrow"><span class="th-full">ARROW 5</span><span class="th-short">A5</span></th>
                            <th rowspan="2" class="col-arrow"><span class="th-full">ARROW 6</span><span class="th-short">A6</span></th>
                            <th colspan="3" class="col-jumlah-group">JUMLAH</th>
                        </tr>
                        <tr>
                            <th class="col-jumlah-sub"><span class="th-full">1 Rambahan</span><span class="th-short">1 Rmb</span></th>
                            <th class="col-jumlah-sub"><span class="th-full">2 Rambahan</span><span class="th-short">2 Rmb</span></th>
                            <th class="col-jumlah-sub"><span class="th-full">4 Rambahan</span><span class="th-short">4 Rmb</span></th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                    <tfoot>
                        <tr class="total-score-row">
                            <td colspan="7" class="total-label-cell"><strong>TOTAL SCORE</strong></td>
                            <td class="total-value-cell total-primary">${session.total_score}</td>
                            <td class="total-value-cell total-group-sum">${sum2}</td>
                            <td class="total-value-cell total-group-sum">${sum4}</td>
                        </tr>
                        <tr class="total-breakdown-row">
                            <td colspan="10">
                                <div class="breakdown-container">
                                    <div class="breakdown-group"><span class="breakdown-title">Kelompok 2 Rambahan:</span><div class="breakdown-pills">${p2}</div></div>
                                    <div class="breakdown-group"><span class="breakdown-title">Kelompok 4 Rambahan:</span><div class="breakdown-pills">${p4}</div></div>
                                </div>
                            </td>
                        </tr>
                    </tfoot>
                </table>
            </div>
            <div class="session-summary-box" style="margin-top:12px;">
                <div class="summary-line"><span>Catatan Latihan</span><strong>${esc(session.notes || '-')}</strong></div>
            </div>
        `;
    }

    async function showDetail(id) {
        try {
            const res = await global.ArcheryApi.getSession(id);
            const s = res.session;
            state.activeDetailId = s.id;
            dom.detailTitle.textContent = `Detail Sesi #${s.id} — ${s.athlete_name}`;
            dom.detailBody.innerHTML = buildReadOnlyScoreTableHtml(s);
            global.AppUtils.openModal('detail-modal');
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal memuat detail sesi.', 'error');
        }
    }

    async function deleteSession(id) {
        const ok = await global.AppUtils.confirmDialog({
            title: 'Hapus Riwayat Latihan?',
            message: 'Data sesi latihan beserta seluruh 72 skor panahnya akan dihapus permanen.',
            confirmText: 'Hapus Sesi',
            danger: true,
        });
        if (!ok) return;

        try {
            await global.ArcheryApi.deleteSession(id);
            global.AppUtils.showToast('Riwayat latihan dihapus.', 'success');
            await loadHistory();
            document.dispatchEvent(new CustomEvent('archery:sessions-changed'));
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal menghapus sesi.', 'error');
        }
    }

    function bindEvents() {
        dom.search.addEventListener('input', () => {
            clearTimeout(state.searchTimer);
            state.searchTimer = setTimeout(loadHistory, 250);
        });
        dom.athleteFilter.addEventListener('change', loadHistory);
        dom.dateFrom.addEventListener('change', loadHistory);
        dom.dateTo.addEventListener('change', loadHistory);

        document.getElementById('btn-new-from-history').addEventListener('click', () => {
            global.ScoringPage.startNewSession();
        });

        dom.tbody.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-action]');
            if (!btn) return;
            const id = parseInt(btn.getAttribute('data-id') || '0', 10);
            const action = btn.getAttribute('data-action');
            if (!id) return;
            if (action === 'detail') showDetail(id);
            if (action === 'open') global.ScoringPage.loadSessionById(id);
            if (action === 'delete') deleteSession(id);
        });

        dom.detailOpenBtn.addEventListener('click', () => {
            if (state.activeDetailId) {
                global.AppUtils.closeModal('detail-modal');
                global.ScoringPage.loadSessionById(state.activeDetailId);
            }
        });

        dom.detailPdfBtn.addEventListener('click', () => {
            if (state.activeDetailId) {
                window.open(global.ArcheryApi.resolveUrl(`api/export_pdf.php?id=${state.activeDetailId}`), '_blank', 'noopener');
            }
        });
    }

    function init() {
        cacheDom();
        bindEvents();
        loadHistory();
    }

    global.HistoryPage = {
        init,
        reload: loadHistory,
        populateAthleteFilter,
    };
})(window);
