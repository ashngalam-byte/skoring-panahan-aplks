/**
 * Pengelola Halaman Pengaturan Aplikasi & Aturan Skor
 */
(function (global) {
    'use strict';

    let dom = {};

    function cacheDom() {
        dom = {
            form: document.getElementById('settings-form'),
            clubName: document.getElementById('set-club-name'),
            defaultDistance: document.getElementById('set-default-distance'),
            minScore: document.getElementById('set-min-score'),
            maxScore: document.getElementById('set-max-score'),
            xValue: document.getElementById('set-x-value'),
            quickKeypad: document.getElementById('set-quick-keypad'),
            allowX: document.getElementById('set-allow-x'),
            allowM: document.getElementById('set-allow-m'),
            confirmReset: document.getElementById('set-confirm-reset'),
            autoDraft: document.getElementById('set-auto-draft'),
            sidebarClubName: document.getElementById('sidebar-club-name'),
            printClubSub: document.getElementById('print-club-subtitle'),
        };
    }

    function applySettingsToUi(s) {
        if (!s) return;
        dom.clubName.value = s.club_name || 'Archery Club Indonesia';
        dom.defaultDistance.value = s.default_distance || '18m';
        dom.minScore.value = String(s.min_score ?? 0);
        dom.maxScore.value = String(s.max_score ?? 10);
        dom.xValue.value = String(s.x_value ?? 10);
        dom.quickKeypad.value = s.quick_keypad || 'auto';
        dom.allowX.checked = Boolean(s.allow_x);
        dom.allowM.checked = Boolean(s.allow_m);
        dom.confirmReset.checked = Boolean(s.confirm_reset);
        dom.autoDraft.checked = Boolean(s.auto_save_draft);

        if (dom.sidebarClubName) {
            dom.sidebarClubName.textContent = s.club_name || 'Archery Club Indonesia';
        }
        if (dom.printClubSub) {
            dom.printClubSub.textContent = `${s.club_name || 'Archery Club Indonesia'} • Format 12 Rambahan × 6 Anak Panah`;
        }
        if (global.ScoringPage) {
            global.ScoringPage.updateSettings(s);
        }
    }

    async function loadSettings() {
        try {
            const res = await global.ArcheryApi.getSettings();
            applySettingsToUi(res.settings);
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal memuat pengaturan.', 'error');
        }
    }

    async function handleSubmit(e) {
        e.preventDefault();
        const payload = {
            club_name: dom.clubName.value.trim(),
            default_distance: dom.defaultDistance.value.trim(),
            min_score: parseInt(dom.minScore.value, 10),
            max_score: parseInt(dom.maxScore.value, 10),
            x_value: parseInt(dom.xValue.value, 10),
            quick_keypad: dom.quickKeypad.value,
            allow_x: dom.allowX.checked,
            allow_m: dom.allowM.checked,
            confirm_reset: dom.confirmReset.checked,
            auto_save_draft: dom.autoDraft.checked,
        };

        if (payload.min_score > payload.max_score) {
            global.AppUtils.showToast('Skor minimum tidak boleh lebih besar dari skor maksimum.', 'error');
            return;
        }

        try {
            const res = await global.ArcheryApi.saveSettings(payload);
            applySettingsToUi(res.settings);
            global.AppUtils.showToast(res.message || 'Pengaturan disimpan.', 'success');
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal menyimpan pengaturan.', 'error');
        }
    }

    function init() {
        cacheDom();
        dom.form.addEventListener('submit', handleSubmit);
        loadSettings();
    }

    global.SettingsPage = {
        init,
        reload: loadSettings,
    };
})(window);
