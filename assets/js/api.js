/**
 * Klien API & Utilitas UI Global
 * Mendukung koneksi langsung ke server PHP saat ini maupun jembatan otomatis ke http://127.0.0.1:8000
 * jika index.html dibuka lewat Live Server, Preview IDE, atau file://.
 */
(function (global) {
    'use strict';

    const FALLBACK_PHP_ORIGINS = ['http://127.0.0.1:8000', 'http://127.0.0.1:8080'];
    const FALLBACK_PHP_ORIGIN = FALLBACK_PHP_ORIGINS[0];
    const TOKEN_STORAGE_KEY = 'archery_cross_origin_token_v1';

    let apiBase = global.location.protocol === 'file:' ? `${FALLBACK_PHP_ORIGIN}/` : '';
    let fallbackChecked = apiBase !== '';

    function getStoredToken() {
        try {
            return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
        } catch (_err) {
            return '';
        }
    }

    function setStoredToken(token) {
        try {
            if (token) {
                localStorage.setItem(TOKEN_STORAGE_KEY, token);
            } else {
                localStorage.removeItem(TOKEN_STORAGE_KEY);
            }
        } catch (_err) {}
    }

    /* Browser messages differ per engine (Safari, Chrome, Firefox).
       Replace technical text with a short message the user understands. */
    function toFriendlyMessage(err, fallback) {
        const raw = String((err && err.message) || '').trim();
        const low = raw.toLowerCase();
        const friendly = [
            'the string did not match the expected pattern',
            'load failed',
            'failed to fetch',
            'networkerror',
            'the internet connection appears to be offline',
            'the request timed out',
        ];
        if (raw === '' || friendly.some((text) => low.includes(text))) {
            return fallback || 'Koneksi ke server gagal. Periksa internet lalu coba lagi.';
        }
        return raw;
    }

    async function readJson(response) {
        const textBody = await response.text().catch(() => '');
        try {
            return JSON.parse(textBody);
        } catch (_err) {
            throw new Error('Server mengirim jawaban yang tidak dikenali. Coba lagi beberapa saat.');
        }
    }

    function resolveUrl(path) {
        if (!path) return '';
        if (/^https?:\/\//i.test(path)) return path;
        const clean = String(path).replace(/^\/+/, '');
        return `${apiBase}${clean}`;
    }

    function buildFetchConfig(options = {}) {
        const headers = { ...(options.headers || {}) };
        const token = getStoredToken();
        if (token && !headers.Authorization) {
            headers.Authorization = `Bearer ${token}`;
        }
        const cfg = {
            ...options,
            headers,
        };
        // Jika origin adalah file://, gunakan mode token tanpa credentials agar CORS '*' diizinkan browser
        if (global.location.protocol !== 'file:') {
            cfg.credentials = 'include';
        }
        return cfg;
    }

    async function tryEnablePhpFallback() {
        if (fallbackChecked) return false;
        fallbackChecked = true;
        if (FALLBACK_PHP_ORIGINS.includes(global.location.origin)) {
            return false;
        }
        for (const origin of FALLBACK_PHP_ORIGINS) {
            try {
                const probe = await fetch(`${origin}/api/auth.php`, buildFetchConfig({ method: 'GET' }));
                const ct = probe.headers.get('content-type') || '';
                if (probe.ok && ct.includes('application/json')) {
                    apiBase = `${origin}/`;
                    return true;
                }
            } catch (_err) {}
        }
        return false;
    }

    async function rawFetch(path, options = {}) {
        let response;
        try {
            response = await fetch(resolveUrl(path), buildFetchConfig(options));
        } catch (networkErr) {
            let switched = false;
            try {
                switched = await tryEnablePhpFallback();
            } catch (_err) {
                switched = false;
            }
            if (switched) {
                response = await fetch(resolveUrl(path), buildFetchConfig(options));
            } else {
                throw new Error(toFriendlyMessage(
                    networkErr,
                    'Tidak dapat terhubung ke server. Periksa internet lalu muat ulang halaman.'
                ));
            }
        }

        const ct = response.headers.get('content-type') || '';
        const isExpectedType = ct.includes('application/json') || ct.includes('application/pdf') || ct.includes('application/sql') || ct.startsWith('image/');

        if (!isExpectedType && await tryEnablePhpFallback()) {
            response = await fetch(resolveUrl(path), buildFetchConfig(options));
        }

        return response;
    }

    async function request(path, options = {}) {
        const mergedOptions = {
            ...options,
            headers: {
                'Content-Type': 'application/json',
                ...(options.headers || {}),
            },
        };

        const response = await rawFetch(path, mergedOptions);
        const contentType = response.headers.get('content-type') || '';

        if (contentType.includes('application/json')) {
            const data = await readJson(response);
            if (!response.ok || data.ok === false) {
                const detailMsg = Array.isArray(data.details) && data.details.length
                    ? ` (${data.details[0]})`
                    : '';
                const err = new Error((data.error || `HTTP ${response.status}`) + detailMsg);
                err.status = response.status;
                err.data = data;
                throw err;
            }
            if (data.token) {
                setStoredToken(data.token);
            }
            return data;
        }

        const textBody = await response.clone().text().catch(() => '');
        if (textBody.trimStart().startsWith('<?php') || response.status === 405 || response.status === 404) {
            throw new Error('Server PHP belum aktif. Buka aplikasi melalui server PHP (mis. Herd atau php -S 127.0.0.1:8000).');
        }

        // PHP fatal error pages are HTML. Do not show their raw text.
        if (/<br\s*\/?>|<b>|fatal error|uncaught/i.test(textBody)) {
            throw new Error('Server sedang bermasalah. Coba lagi beberapa saat.');
        }

        if (!response.ok) {
            throw new Error(`Permintaan gagal dengan status ${response.status}`);
        }
        return response;
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function showToast(message, type = 'info', duration = 3200) {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const toast = document.createElement('div');
        toast.className = `toast toast-${type}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => {
            toast.remove();
        }, duration);
    }

    function openModal(id) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.remove('hidden');
        }
    }

    function closeModal(id) {
        const el = document.getElementById(id);
        if (el) {
            el.classList.add('hidden');
        }
    }

    function confirmDialog({ title = 'Konfirmasi', message, confirmText = 'Ya, Lanjutkan', danger = true }) {
        return new Promise((resolve) => {
            const titleEl = document.getElementById('confirm-modal-title');
            const msgEl = document.getElementById('confirm-modal-message');
            const okBtn = document.getElementById('confirm-ok-btn');
            const cancelBtn = document.getElementById('confirm-cancel-btn');

            titleEl.textContent = title;
            msgEl.textContent = message;
            okBtn.textContent = confirmText;
            okBtn.className = `btn ${danger ? 'btn-danger' : 'btn-primary'}`;

            const cleanup = (result) => {
                okBtn.removeEventListener('click', onOk);
                cancelBtn.removeEventListener('click', onCancel);
                closeModal('confirm-modal');
                resolve(result);
            };

            const onOk = () => cleanup(true);
            const onCancel = () => cleanup(false);

            okBtn.addEventListener('click', onOk);
            cancelBtn.addEventListener('click', onCancel);
            openModal('confirm-modal');
        });
    }

    function formatDateDisplay(isoDate) {
        if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '-';
        const [y, m, d] = isoDate.split('-');
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
        const idx = parseInt(m, 10) - 1;
        return `${d} ${months[idx] || m} ${y}`;
    }

    global.ArcheryApi = {
        request,
        rawFetch,
        resolveUrl,
        clearToken: () => setStoredToken(''),

        getSessions: (params = {}) => {
            const qs = new URLSearchParams();
            Object.entries(params).forEach(([k, v]) => {
                if (v !== '' && v !== null && v !== undefined) qs.set(k, String(v));
            });
            const query = qs.toString();
            return request(`api/sessions.php${query ? '?' + query : ''}`);
        },
        getSession: (id) => request(`api/sessions.php?id=${encodeURIComponent(id)}`),
        createSession: (payload) => request('api/sessions.php', { method: 'POST', body: JSON.stringify(payload) }),
        updateSession: (payload) => request('api/sessions.php', { method: 'PUT', body: JSON.stringify(payload) }),
        deleteSession: (id) => request(`api/sessions.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),

        getAthletes: () => request('api/athletes.php'),
        createAthlete: (payload) => request('api/athletes.php', { method: 'POST', body: JSON.stringify(payload) }),
        updateAthlete: (payload) => request('api/athletes.php', { method: 'PUT', body: JSON.stringify(payload) }),
        deleteAthlete: (id) => request(`api/athletes.php?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),

        getStats: (params = {}) => {
            const qs = new URLSearchParams();
            Object.entries(params).forEach(([k, v]) => {
                if (v !== '' && v !== null && v !== undefined) qs.set(k, String(v));
            });
            const query = qs.toString();
            return request(`api/stats.php${query ? '?' + query : ''}`);
        },

        getSettings: () => request('api/settings.php'),
        saveSettings: (payload) => request('api/settings.php', { method: 'PUT', body: JSON.stringify(payload) }),

        restoreBackup: (payload) => request('api/backup.php', { method: 'POST', body: JSON.stringify(payload) }),

        getAuthStatus: () => request('api/auth.php'),
        register: (payload) => request('api/auth.php', { method: 'POST', body: JSON.stringify({ action: 'register', ...payload }) }),
        login: (payload) => request('api/auth.php', { method: 'POST', body: JSON.stringify({ action: 'login', ...payload }) }),
        completeOnboarding: () => request('api/auth.php', { method: 'POST', body: JSON.stringify({ action: 'complete_onboarding' }) }),
        logout: async () => {
            try {
                return await request('api/auth.php', { method: 'POST', body: JSON.stringify({ action: 'logout' }) });
            } finally {
                setStoredToken('');
            }
        },
        updateProfile: (payload) => request('api/profile.php', { method: 'POST', body: JSON.stringify(payload) }),
        uploadProfileFormData: async (formData) => {
            const response = await rawFetch('api/profile.php', { method: 'POST', body: formData });
            const data = await readJson(response);
            if (!response.ok || data.ok === false) {
                throw new Error(data.error || `HTTP ${response.status}`);
            }
            return data;
        },
    };

    global.AppUtils = {
        escapeHtml,
        showToast,
        openModal,
        closeModal,
        confirmDialog,
        formatDateDisplay,
    };
})(window);
