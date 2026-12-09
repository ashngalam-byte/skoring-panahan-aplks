/**
 * Pengelola Halaman Data Atlet
 */
(function (global) {
    'use strict';

    const state = {
        athletes: [],
        onCreatedCallback: null,
    };

    let dom = {};

    function cacheDom() {
        dom = {
            tbody: document.getElementById('athletes-tbody'),
            form: document.getElementById('athlete-form'),
            modalTitle: document.getElementById('athlete-modal-title'),
            idInput: document.getElementById('ath-id'),
            nameInput: document.getElementById('ath-name'),
            clubInput: document.getElementById('ath-club'),
            bowInput: document.getElementById('ath-bow'),
            notesInput: document.getElementById('ath-notes'),
        };
    }

    async function loadAthletes() {
        try {
            const res = await global.ArcheryApi.getAthletes();
            state.athletes = res.athletes || [];
            renderTable();
            broadcastAthletes();
        } catch (err) {
            dom.tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">${global.AppUtils.escapeHtml(err.message)}</td></tr>`;
        }
    }

    function broadcastAthletes() {
        if (global.ScoringPage) global.ScoringPage.populateAthletes(state.athletes);
        if (global.HistoryPage) global.HistoryPage.populateAthleteFilter(state.athletes);
        if (global.StatsPage) global.StatsPage.populateAthleteFilter(state.athletes);
    }

    function renderTable() {
        if (!state.athletes.length) {
            dom.tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">Belum ada data atlet. Klik "+ Tambah Atlet" untuk menambahkan.</td></tr>';
            return;
        }

        const esc = global.AppUtils.escapeHtml;
        dom.tbody.innerHTML = state.athletes
            .map((a) => `
                <tr>
                    <td data-label="Nama Atlet"><strong>${esc(a.name)}</strong></td>
                    <td data-label="Klub / Tim">${esc(a.club || '-')}</td>
                    <td data-label="Kategori Busur">${esc(a.bow_type || 'Recurve')}</td>
                    <td data-label="Jumlah Sesi">${a.session_count}</td>
                    <td data-label="Skor Terbaik"><span class="score-badge">${a.best_score}</span></td>
                    <td data-label="Rata-rata">${Number(a.avg_score || 0).toFixed(1)}</td>
                    <td data-label="Aksi">
                        <div class="row-actions">
                            <button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${a.id}">Edit</button>
                            <button type="button" class="btn btn-outline-danger btn-sm" data-action="delete" data-id="${a.id}">Hapus</button>
                        </div>
                    </td>
                </tr>
            `)
            .join('');
    }

    function openCreateModal(callback = null) {
        state.onCreatedCallback = typeof callback === 'function' ? callback : null;
        dom.modalTitle.textContent = 'Tambah Atlet Baru';
        dom.idInput.value = '';
        dom.nameInput.value = '';
        dom.clubInput.value = '';
        dom.bowInput.value = 'Recurve';
        dom.notesInput.value = '';
        global.AppUtils.openModal('athlete-modal');
        setTimeout(() => dom.nameInput.focus(), 50);
    }

    function openEditModal(id) {
        const ath = state.athletes.find((a) => Number(a.id) === Number(id));
        if (!ath) return;
        state.onCreatedCallback = null;
        dom.modalTitle.textContent = 'Edit Data Atlet';
        dom.idInput.value = String(ath.id);
        dom.nameInput.value = ath.name || '';
        dom.clubInput.value = ath.club || '';
        dom.bowInput.value = ath.bow_type || 'Recurve';
        dom.notesInput.value = ath.notes || '';
        global.AppUtils.openModal('athlete-modal');
    }

    async function handleDelete(id) {
        const ath = state.athletes.find((a) => Number(a.id) === Number(id));
        const ok = await global.AppUtils.confirmDialog({
            title: 'Hapus Atlet?',
            message: `Hapus "${ath ? ath.name : 'atlet ini'}" dari daftar? Riwayat sesi latihan sebelumnya tetap tersimpan.`,
            confirmText: 'Ya, Hapus',
            danger: true,
        });
        if (!ok) return;

        try {
            await global.ArcheryApi.deleteAthlete(id);
            global.AppUtils.showToast('Data atlet dihapus.', 'success');
            await loadAthletes();
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal menghapus atlet.', 'error');
        }
    }

    async function handleSubmit(e) {
        e.preventDefault();
        const id = dom.idInput.value ? parseInt(dom.idInput.value, 10) : null;
        const payload = {
            id,
            name: dom.nameInput.value.trim(),
            club: dom.clubInput.value.trim(),
            bow_type: dom.bowInput.value,
            notes: dom.notesInput.value.trim(),
        };

        if (!payload.name) {
            global.AppUtils.showToast('Nama atlet wajib diisi.', 'error');
            return;
        }

        try {
            const res = id
                ? await global.ArcheryApi.updateAthlete(payload)
                : await global.ArcheryApi.createAthlete(payload);

            global.AppUtils.closeModal('athlete-modal');
            global.AppUtils.showToast(res.message || 'Data atlet disimpan.', 'success');
            await loadAthletes();

            if (!id && state.onCreatedCallback && res.athlete) {
                state.onCreatedCallback(res.athlete);
                state.onCreatedCallback = null;
            }
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal menyimpan atlet.', 'error');
        }
    }

    function bindEvents() {
        document.getElementById('btn-add-athlete').addEventListener('click', () => openCreateModal());
        dom.form.addEventListener('submit', handleSubmit);
        dom.tbody.addEventListener('click', (e) => {
            const btn = e.target.closest('button[data-action]');
            if (!btn) return;
            const id = parseInt(btn.getAttribute('data-id') || '0', 10);
            const action = btn.getAttribute('data-action');
            if (action === 'edit') openEditModal(id);
            if (action === 'delete') handleDelete(id);
        });
    }

    function init() {
        cacheDom();
        bindEvents();
        loadAthletes();
    }

    global.AthletesPage = {
        init,
        reload: loadAthletes,
        openCreateModal,
    };
})(window);
