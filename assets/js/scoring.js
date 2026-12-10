/**
 * Pengelola Halaman Skoring Latihan
 * Mengendalikan 72 input panah, perhitungan real-time, keypad cepat, simpan, reset, cetak & PDF.
 */
(function (global) {
    'use strict';

    const DRAFT_KEY = 'archery_scoring_draft_v1';

    const state = {
        sessionId: null,
        dirty: false,
        athletes: [],
        settings: {
            club_name: 'Archery Club Indonesia',
            default_distance: '18m',
            min_score: 0,
            max_score: 10,
            allow_x: true,
            x_value: 10,
            allow_m: true,
            quick_keypad: 'auto',
            confirm_reset: true,
            auto_save_draft: true,
        },
        activeCell: { r: 0, a: 0 },
        keypadManualToggle: null,
    };

    let inputsMatrix = [];
    let dom = {};

    function getLocalTodayIso() {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function cacheDom() {
        dom = {
            athleteSelect: document.getElementById('scoring-athlete-select'),
            dateInput: document.getElementById('scoring-date'),
            distanceInput: document.getElementById('scoring-distance'),
            coachInput: document.getElementById('scoring-coach'),
            notesInput: document.getElementById('scoring-notes'),
            printNotesMirror: document.getElementById('print-notes-mirror'),

            statusBadge: document.getElementById('session-status-badge'),
            activeRuleLabel: document.getElementById('active-rule-label'),
            metricFilled: document.getElementById('metric-filled-arrows'),
            metricX: document.getElementById('metric-x-count'),
            metricAvg: document.getElementById('metric-avg-arrow'),
            metricGrandTotal: document.getElementById('metric-grand-total'),

            spotlightTotal: document.getElementById('spotlight-total-score'),
            spotlightArrowsInfo: document.getElementById('spotlight-arrows-info'),
            spotlightSub2: document.getElementById('spotlight-sub2-total'),
            spotlightSub4: document.getElementById('spotlight-sub4-total'),
            spotlightAvg: document.getElementById('spotlight-avg-arrow'),
            spotlightSummaryTotal: document.getElementById('spotlight-summary-total'),

            footerSummary: document.getElementById('footer-arrow-summary'),
            total12El: document.getElementById('total-12-rambahan'),
            totalK2El: document.getElementById('total-kelompok-2'),
            totalK4El: document.getElementById('total-kelompok-4'),
            breakdown2List: document.getElementById('breakdown-2-list'),
            breakdown4List: document.getElementById('breakdown-4-list'),

            summaryAthlete: document.getElementById('summary-athlete-name'),
            summaryDate: document.getElementById('summary-session-date'),
            summaryCoach: document.getElementById('summary-coach-name'),
            summaryTotal: document.getElementById('summary-total-score'),

            printHeaderTotal: document.getElementById('print-header-total'),
            printMetaAthlete: document.getElementById('print-meta-athlete'),
            printMetaDate: document.getElementById('print-meta-date'),
            printMetaCoach: document.getElementById('print-meta-coach'),
            printMetaDistance: document.getElementById('print-meta-distance'),

            quickKeypad: document.getElementById('quick-keypad'),
            keypadButtons: document.getElementById('keypad-buttons'),
            keypadTargetLabel: document.getElementById('keypad-target-label'),
            btnToggleKeypad: document.getElementById('btn-toggle-keypad'),
        };

        inputsMatrix = Array.from({ length: 12 }, (_, r) =>
            Array.from({ length: 6 }, (_, a) =>
                document.querySelector(`.arrow-input[data-r="${r}"][data-a="${a}"]`)
            )
        );
    }

    function getCurrentMatrix() {
        return inputsMatrix.map((row) => row.map((inp) => (inp ? inp.value : '')));
    }

    function getResolvedAthleteName() {
        const selectedId = dom.athleteSelect.value;
        if (selectedId) {
            const found = state.athletes.find((a) => String(a.id) === String(selectedId));
            if (found) return found.name;
        }
        if (dom.athleteSelect.selectedIndex >= 0) {
            const opt = dom.athleteSelect.options[dom.athleteSelect.selectedIndex];
            if (opt && opt.value === '' && opt.textContent.trim() !== '' && opt.textContent.trim() !== '-- Pilih Atlet --') {
                return opt.textContent.trim();
            }
        }
        return '';
    }

    function setDirty(isDirty) {
        state.dirty = isDirty;
        updateStatusBadge();
    }

    function updateStatusBadge() {
        if (!dom.statusBadge) return;
        if (state.sessionId) {
            if (state.dirty) {
                dom.statusBadge.className = 'status-pill status-dirty';
                dom.statusBadge.textContent = `Sesi #${state.sessionId} (Belum disimpan)`;
            } else {
                dom.statusBadge.className = 'status-pill status-saved';
                dom.statusBadge.textContent = `Sesi #${state.sessionId} Tersimpan`;
            }
        } else {
            if (state.dirty) {
                dom.statusBadge.className = 'status-pill status-dirty';
                dom.statusBadge.textContent = 'Draft Belum Disimpan';
            } else {
                dom.statusBadge.className = 'status-pill status-draft';
                dom.statusBadge.textContent = 'Sesi Baru';
            }
        }
    }

    function syncMetadataDisplays(calc) {
        const athleteName = getResolvedAthleteName() || '-';
        const dateVal = dom.dateInput.value || '-';
        const coachVal = dom.coachInput.value.trim() || '-';
        const distVal = dom.distanceInput.value.trim() || '-';
        const notesVal = dom.notesInput.value.trim() || '(Tidak ada catatan latihan)';

        dom.summaryAthlete.textContent = athleteName;
        dom.summaryDate.textContent = global.AppUtils.formatDateDisplay(dateVal);
        dom.summaryCoach.textContent = coachVal;
        dom.summaryTotal.textContent = String(calc.totalScore);

        dom.printNotesMirror.textContent = notesVal;
        dom.printHeaderTotal.textContent = String(calc.totalScore);
        dom.printMetaAthlete.textContent = athleteName;
        dom.printMetaDate.textContent = global.AppUtils.formatDateDisplay(dateVal);
        dom.printMetaCoach.textContent = coachVal;
        dom.printMetaDistance.textContent = `${distVal} (${calc.filledArrows}/72 panah • X: ${calc.xCount})`;
    }

    function recalculateAndRender() {
        const matrix = getCurrentMatrix();
        const calc = global.ArcheryCalculator.calculateSession(matrix, state.settings);

        // Update kelas visual tiap kotak anak panah
        for (let r = 0; r < 12; r++) {
            for (let a = 0; a < 6; a++) {
                const inp = inputsMatrix[r][a];
                const res = calc.cellResults[r][a];
                if (!inp) continue;
                inp.classList.remove('is-invalid', 'is-x', 'is-zero');
                if (!res.valid) {
                    inp.classList.add('is-invalid');
                    inp.title = res.error || 'Skor tidak valid';
                } else {
                    inp.title = '';
                    if (res.isX) {
                        inp.classList.add('is-x');
                    } else if (!res.empty && res.numeric === 0) {
                        inp.classList.add('is-zero');
                    }
                }
            }
        }

        // Subkolom 1: 12 kotak total setiap rambahan
        calc.rambahanTotals.forEach((rt, idx) => {
            const el = document.getElementById(`sub1-${idx}`);
            if (!el) return;
            if (rt.total === null) {
                el.textContent = '—';
                el.classList.add('is-empty');
            } else {
                el.textContent = String(rt.total);
                el.classList.remove('is-empty');
            }
        });

        // Subkolom 2: 6 kotak total setiap 2 rambahan
        calc.subtotals2.forEach((val, idx) => {
            const el = document.getElementById(`sub2-${idx}`);
            if (!el) return;
            if (val === null) {
                el.textContent = '—';
                el.classList.add('is-empty');
            } else {
                el.textContent = String(val);
                el.classList.remove('is-empty');
            }
        });

        // Subkolom 3: 3 kotak total setiap 4 rambahan
        calc.subtotals4.forEach((val, idx) => {
            const el = document.getElementById(`sub4-${idx}`);
            if (!el) return;
            if (val === null) {
                el.textContent = '—';
                el.classList.add('is-empty');
            } else {
                el.textContent = String(val);
                el.classList.remove('is-empty');
            }
        });

        // TOTAL SCORE dan metrik langsung
        dom.total12El.textContent = String(calc.totalScore);
        dom.totalK2El.textContent = String(calc.sumGroup2);
        dom.totalK4El.textContent = String(calc.sumGroup4);
        dom.footerSummary.textContent = `Total keseluruhan 12 rambahan (${calc.filledArrows}/72 panah terisi)`;

        dom.metricFilled.textContent = `${calc.filledArrows} / 72`;
        dom.metricX.textContent = String(calc.xCount);
        dom.metricAvg.textContent = calc.avgPerArrow.toFixed(2);
        dom.metricGrandTotal.textContent = String(calc.totalScore);

        if (dom.spotlightTotal) dom.spotlightTotal.textContent = String(calc.totalScore);
        if (dom.spotlightArrowsInfo) dom.spotlightArrowsInfo.textContent = `${calc.filledArrows} dari 72 anak panah`;
        if (dom.spotlightSub2) dom.spotlightSub2.textContent = String(calc.sumGroup2);
        if (dom.spotlightSub4) dom.spotlightSub4.textContent = String(calc.sumGroup4);
        if (dom.spotlightAvg) dom.spotlightAvg.textContent = calc.avgPerArrow.toFixed(2);
        if (dom.spotlightSummaryTotal) dom.spotlightSummaryTotal.textContent = String(calc.totalScore);

        const labels2 = ['R1–2', 'R3–4', 'R5–6', 'R7–8', 'R9–10', 'R11–12'];
        dom.breakdown2List.innerHTML = calc.subtotals2
            .map((v, i) => `<span class="b-pill">${labels2[i]}: <strong>${v === null ? '—' : v}</strong></span>`)
            .join('');

        const labels4 = ['R1–4', 'R5–8', 'R9–12'];
        dom.breakdown4List.innerHTML = calc.subtotals4
            .map((v, i) => `<span class="b-pill b-pill-accent">${labels4[i]}: <strong>${v === null ? '—' : v}</strong></span>`)
            .join('');

        syncMetadataDisplays(calc);
        saveDraftIfEnabled();
        return calc;
    }

    // Draft dipisah per akun agar tidak terbawa saat ganti akun di perangkat yang sama.
    function draftKey() {
        const user = global.AuthManager ? global.AuthManager.getUser() : null;
        return `${DRAFT_KEY}_${user ? user.id : 'anon'}`;
    }

    function saveDraftIfEnabled() {
        if (!state.settings.auto_save_draft || state.sessionId !== null) {
            return;
        }
        try {
            const payload = collectPayload();
            localStorage.setItem(draftKey(), JSON.stringify(payload));
        } catch (_err) {
            // Abaikan error kuota storage
        }
    }

    function clearDraft() {
        try {
            localStorage.removeItem(draftKey());
        } catch (_err) {}
    }

    function restoreDraftIfAvailable() {
        if (!state.settings.auto_save_draft) return;
        try {
            const raw = localStorage.getItem(draftKey());
            if (!raw) return;
            const draft = JSON.parse(raw);
            if (!draft || !Array.isArray(draft.arrows)) return;
            const hasAnyArrow = draft.arrows.some((row) => Array.isArray(row) && row.some((v) => String(v).trim() !== ''));
            if (!hasAnyArrow && !draft.athlete_name && !draft.notes && !draft.coach_name) {
                return;
            }
            applySessionToForm({ ...draft, id: null }, false);
            setDirty(true);
        } catch (_err) {}
    }

    function collectPayload() {
        const athleteId = dom.athleteSelect.value ? parseInt(dom.athleteSelect.value, 10) : null;
        return {
            id: state.sessionId,
            athlete_id: athleteId,
            athlete_name: getResolvedAthleteName(),
            session_date: dom.dateInput.value,
            distance: dom.distanceInput.value.trim() || state.settings.default_distance || '18m',
            coach_name: dom.coachInput.value.trim(),
            notes: dom.notesInput.value.trim(),
            arrows: getCurrentMatrix(),
        };
    }

    function focusCell(r, a) {
        const clampedR = Math.max(0, Math.min(11, r));
        const clampedA = Math.max(0, Math.min(5, a));
        const target = inputsMatrix[clampedR]?.[clampedA];
        if (target) {
            target.focus();
            target.select();
        }
    }

    function advanceCell(r, a, step = 1) {
        const flat = r * 6 + a + step;
        if (flat >= 0 && flat < 72) {
            focusCell(Math.floor(flat / 6), flat % 6);
        }
    }

    function shouldShowKeypad() {
        if (state.keypadManualToggle !== null) {
            return state.keypadManualToggle;
        }
        const mode = state.settings.quick_keypad || 'auto';
        if (mode === 'always') return true;
        if (mode === 'off') return false;
        return window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 900;
    }

    function renderKeypad() {
        if (!dom.quickKeypad || !dom.keypadButtons) return;
        const buttons = [];
        const min = Number(state.settings.min_score ?? 0);
        const max = Number(state.settings.max_score ?? 10);

        if (state.settings.allow_x) {
            buttons.push({
                label: 'X',
                value: 'X',
                cls: 'kp-btn kp-btn-x',
                title: 'X = tepat di tengah target (nilai 10)',
            });
        }
        for (let v = max; v >= min; v--) {
            buttons.push({ label: String(v), value: String(v), cls: 'kp-btn' });
        }
        if (state.settings.allow_m && min <= 0) {
            buttons.push({
                label: 'M',
                value: 'M',
                cls: 'kp-btn',
                title: 'M = meleset, tidak mengenai target (nilai 0)',
            });
        }
        buttons.push({ label: 'Hapus', value: '', cls: 'kp-btn kp-btn-clear' });

        dom.keypadButtons.innerHTML = buttons
            .map((b) => `<button type="button" class="${b.cls}" data-kp-val="${b.value}"${b.title ? ` title="${b.title}" aria-label="${b.title}"` : ''}>${b.label}</button>`)
            .join('');

        dom.keypadTargetLabel.textContent = `Aktif: Rambahan ${state.activeCell.r + 1} • Arrow ${state.activeCell.a + 1}`;
        dom.quickKeypad.classList.toggle('hidden', !shouldShowKeypad());
    }

    function updateSettings(newSettings) {
        state.settings = { ...state.settings, ...newSettings };
        dom.activeRuleLabel.textContent = global.ArcheryCalculator.formatRuleLabel(state.settings);
        if (!state.sessionId && !state.dirty && dom.distanceInput) {
            dom.distanceInput.value = state.settings.default_distance || '18m';
        }
        renderKeypad();
        recalculateAndRender();
    }

    function populateAthletes(athletes) {
        state.athletes = Array.isArray(athletes) ? athletes : [];
        if (!dom.athleteSelect) return;

        const currentVal = dom.athleteSelect.value;
        const options = ['<option value="">-- Pilih Atlet --</option>'];
        state.athletes.forEach((ath) => {
            const label = ath.club ? `${ath.name} (${ath.club})` : ath.name;
            options.push(`<option value="${ath.id}">${global.AppUtils.escapeHtml(label)}</option>`);
        });
        dom.athleteSelect.innerHTML = options.join('');

        if (currentVal && state.athletes.some((a) => String(a.id) === String(currentVal))) {
            dom.athleteSelect.value = currentVal;
        }
        recalculateAndRender();
    }

    function applySessionToForm(session, markSaved = true) {
        state.sessionId = session.id || null;

        // hapus opsi atlet sementara dari sesi sebelumnya
        Array.from(dom.athleteSelect.querySelectorAll('option[data-temp="1"]')).forEach((o) => o.remove());

        if (session.athlete_id && state.athletes.some((a) => Number(a.id) === Number(session.athlete_id))) {
            dom.athleteSelect.value = String(session.athlete_id);
        } else if (session.athlete_name) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.dataset.temp = '1';
            opt.textContent = session.athlete_name;
            dom.athleteSelect.appendChild(opt);
            dom.athleteSelect.selectedIndex = dom.athleteSelect.options.length - 1;
        } else {
            dom.athleteSelect.value = '';
        }

        dom.dateInput.value = session.session_date || getLocalTodayIso();
        dom.distanceInput.value = session.distance || state.settings.default_distance || '18m';
        dom.coachInput.value = session.coach_name || '';
        dom.notesInput.value = session.notes || '';

        const arrows = Array.isArray(session.arrows) ? session.arrows : global.ArcheryCalculator.buildEmptyMatrix();
        for (let r = 0; r < 12; r++) {
            for (let a = 0; a < 6; a++) {
                if (inputsMatrix[r][a]) {
                    inputsMatrix[r][a].value = arrows[r]?.[a] ?? '';
                }
            }
        }

        recalculateAndRender();
        setDirty(!markSaved);
    }

    async function saveSession() {
        const payload = collectPayload();
        if (!payload.athlete_name) {
            global.AppUtils.showToast('Pilih atlet atau isi nama atlet terlebih dahulu.', 'error');
            dom.athleteSelect.focus();
            return;
        }

        const calc = recalculateAndRender();
        if (!calc.valid) {
            global.AppUtils.showToast(calc.errors[0] || 'Ada skor tidak valid. Periksa kotak merah.', 'error', 4200);
            return;
        }

        try {
            const res = state.sessionId
                ? await global.ArcheryApi.updateSession(payload)
                : await global.ArcheryApi.createSession(payload);

            state.sessionId = res.session.id;
            applySessionToForm(res.session, true);
            clearDraft();
            global.AppUtils.showToast(res.message || 'Sesi latihan berhasil disimpan.', 'success');
            document.dispatchEvent(new CustomEvent('archery:sessions-changed'));
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal menyimpan sesi.', 'error', 4200);
        }
    }

    async function resetSession(skipConfirm = false) {
        const calc = recalculateAndRender();
        const hasContent = calc.filledArrows > 0 || dom.notesInput.value.trim() !== '' || dom.coachInput.value.trim() !== '' || getResolvedAthleteName() !== '';

        if (!skipConfirm && state.settings.confirm_reset && (hasContent || state.dirty)) {
            const ok = await global.AppUtils.confirmDialog({
                title: 'Reset Lembar Skoring?',
                message: 'Semua isian skor pada lembar aktif akan dikosongkan. Data yang sudah disimpan di Riwayat tidak akan terhapus.',
                confirmText: 'Ya, Kosongkan',
                danger: true,
            });
            if (!ok) return;
        }

        state.sessionId = null;
        Array.from(dom.athleteSelect.querySelectorAll('option[data-temp="1"]')).forEach((o) => o.remove());
        dom.athleteSelect.value = '';
        dom.dateInput.value = getLocalTodayIso();
        dom.distanceInput.value = state.settings.default_distance || '18m';
        dom.coachInput.value = '';
        dom.notesInput.value = '';

        for (let r = 0; r < 12; r++) {
            for (let a = 0; a < 6; a++) {
                if (inputsMatrix[r][a]) inputsMatrix[r][a].value = '';
            }
        }

        clearDraft();
        recalculateAndRender();
        setDirty(false);
        focusCell(0, 0);
        global.AppUtils.showToast('Lembar skoring telah direset.', 'info');
    }

    function printSession() {
        const calc = recalculateAndRender();
        if (!calc.valid) {
            global.AppUtils.showToast('Perbaiki kotak skor yang tidak valid sebelum mencetak.', 'error');
            return;
        }
        const prevTitle = document.title;
        const athlete = (getResolvedAthleteName() || 'Atlet').replace(/\s+/g, '_');
        const date = dom.dateInput.value || 'sesi';
        document.title = `Archery_Scoring_${athlete}_${date}`;
        window.print();
        setTimeout(() => {
            document.title = prevTitle;
        }, 500);
    }

    async function exportPdf() {
        const calc = recalculateAndRender();
        if (!calc.valid) {
            global.AppUtils.showToast('Perbaiki kotak skor yang tidak valid sebelum ekspor PDF.', 'error');
            return;
        }

        try {
            const payload = collectPayload();
            const response = await global.ArcheryApi.rawFetch('api/export_pdf.php', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            if (!response.ok) {
                throw new Error('Gagal membuat file PDF.');
            }
            const blob = await response.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const safeName = (payload.athlete_name || 'Atlet').replace(/[^A-Za-z0-9_-]+/g, '_');
            const safeDate = payload.session_date || 'sesi';
            a.href = url;
            a.download = `Archery_Scoring_${safeName}_${safeDate}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
            global.AppUtils.showToast('File PDF berhasil diunduh.', 'success');
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal mengekspor PDF.', 'error');
        }
    }

    function bindEvents() {
        // Input 72 panah
        inputsMatrix.forEach((row, r) => {
            row.forEach((inp, a) => {
                if (!inp) return;

                inp.addEventListener('focus', () => {
                    state.activeCell = { r, a };
                    if (dom.keypadTargetLabel) {
                        dom.keypadTargetLabel.textContent = `Aktif: Rambahan ${r + 1} • Arrow ${a + 1}`;
                    }
                    if (shouldShowKeypad() && dom.quickKeypad) {
                        dom.quickKeypad.classList.remove('hidden');
                    }
                    setTimeout(() => inp.select(), 0);
                });

                inp.addEventListener('input', () => {
                    const upper = inp.value.toUpperCase();
                    if (inp.value !== upper) {
                        inp.value = upper;
                    }
                    setDirty(true);
                    recalculateAndRender();
                });

                inp.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === 'ArrowRight') {
                        e.preventDefault();
                        advanceCell(r, a, 1);
                    } else if (e.key === 'ArrowLeft') {
                        e.preventDefault();
                        advanceCell(r, a, -1);
                    } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        focusCell(r + 1, a);
                    } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        focusCell(r - 1, a);
                    } else if (e.key === 'Backspace' && inp.value === '') {
                        e.preventDefault();
                        advanceCell(r, a, -1);
                    }
                });
            });
        });

        // Metadata perubahan
        dom.athleteSelect.addEventListener('change', () => {
            setDirty(true);
            recalculateAndRender();
        });

        [dom.dateInput, dom.distanceInput, dom.coachInput, dom.notesInput].forEach((el) => {
            el.addEventListener('input', () => {
                setDirty(true);
                recalculateAndRender();
            });
        });

        // Keypad cepat
        dom.keypadButtons.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-kp-val]');
            if (!btn) return;
            const val = btn.getAttribute('data-kp-val') || '';
            const { r, a } = state.activeCell;
            const inp = inputsMatrix[r]?.[a];
            if (!inp) return;
            inp.value = val;
            setDirty(true);
            recalculateAndRender();
            if (val !== '') {
                advanceCell(r, a, 1);
            }
        });

        document.getElementById('keypad-prev').addEventListener('click', () => {
            advanceCell(state.activeCell.r, state.activeCell.a, -1);
        });

        document.getElementById('keypad-next').addEventListener('click', () => {
            advanceCell(state.activeCell.r, state.activeCell.a, 1);
        });

        dom.btnToggleKeypad.addEventListener('click', () => {
            const currentlyVisible = !dom.quickKeypad.classList.contains('hidden');
            state.keypadManualToggle = !currentlyVisible;
            dom.quickKeypad.classList.toggle('hidden', currentlyVisible);
        });

        // Tombol aksi utama
        document.getElementById('btn-save-session').addEventListener('click', saveSession);
        const btnSaveSpotlight = document.getElementById('btn-save-spotlight');
        if (btnSaveSpotlight) btnSaveSpotlight.addEventListener('click', saveSession);
        const btnSaveStacked = document.getElementById('btn-save-spotlight-stacked');
        if (btnSaveStacked) btnSaveStacked.addEventListener('click', saveSession);
        document.getElementById('mobile-quick-save-btn').addEventListener('click', saveSession);
        document.getElementById('btn-reset-session').addEventListener('click', () => resetSession(false));
        document.getElementById('btn-print-session').addEventListener('click', printSession);
        document.getElementById('btn-export-pdf').addEventListener('click', exportPdf);

        document.getElementById('btn-quick-add-athlete').addEventListener('click', () => {
            if (global.AthletesPage) {
                global.AthletesPage.openCreateModal((createdAthlete) => {
                    if (createdAthlete && createdAthlete.id) {
                        dom.athleteSelect.value = String(createdAthlete.id);
                        setDirty(true);
                        recalculateAndRender();
                    }
                });
            }
        });
    }

    function init() {
        cacheDom();
        if (dom.dateInput && !dom.dateInput.value) {
            dom.dateInput.value = getLocalTodayIso();
        }
        bindEvents();
        renderKeypad();
        recalculateAndRender();
        restoreDraftIfAvailable();
    }

    global.ScoringPage = {
        init,
        updateSettings,
        populateAthletes,
        loadSessionById: async (id) => {
            try {
                const res = await global.ArcheryApi.getSession(id);
                applySessionToForm(res.session, true);
                global.AppRouter.navigate('skoring');
                global.AppUtils.showToast(`Sesi #${res.session.id} dimuat ke lembar skoring.`, 'info');
            } catch (err) {
                global.AppUtils.showToast(err.message || 'Gagal memuat sesi.', 'error');
            }
        },
        startNewSession: () => {
            resetSession(false);
            global.AppRouter.navigate('skoring');
        },
    };
})(window);
