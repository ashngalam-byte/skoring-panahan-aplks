/**
 * Pengendali Utama Aplikasi: Navigasi Top Nav Bar, Sidebar, Drawer Mobile, Modal & Sinkronisasi Global
 */
(function (global) {
    'use strict';

    const PAGE_LABELS = {
        home: 'Beranda',
        onboarding: 'Panduan Awal',
        profil: 'Akun & Foto Profil',
        skoring: 'Skoring Latihan',
        riwayat: 'Riwayat Latihan',
        atlet: 'Data Atlet',
        statistik: 'Statistik',
        pengaturan: 'Pengaturan',
        backup: 'Backup Data',
        tentang: 'Tentang',
    };

    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const topbarTitle = document.getElementById('topbar-page-title');
    const mobileQuickSaveBtn = document.getElementById('mobile-quick-save-btn');
    const mobileMoreBtn = document.getElementById('btn-mobile-more');
    const mobileMoreSheet = document.getElementById('mobile-more-sheet');
    const MORE_PAGES = ['atlet', 'pengaturan', 'backup', 'tentang'];
    let dataInitialized = false;

    function openSidebar() {
        sidebar.classList.add('open');
        backdrop.classList.add('open');
    }

    function closeSidebar() {
        sidebar.classList.remove('open');
        backdrop.classList.remove('open');
    }

    function closeMoreSheet() {
        if (mobileMoreSheet) mobileMoreSheet.classList.add('hidden');
        if (mobileMoreBtn) mobileMoreBtn.setAttribute('aria-expanded', 'false');
    }

    function toggleMoreSheet() {
        if (!mobileMoreSheet || !mobileMoreBtn) return;
        const willOpen = mobileMoreSheet.classList.contains('hidden');
        mobileMoreSheet.classList.toggle('hidden', !willOpen);
        mobileMoreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    }

    function navigate(pageKey) {
        if (!PAGE_LABELS[pageKey]) pageKey = 'home';

        document.querySelectorAll('.nav-item[data-page]').forEach((btn) => {
            btn.classList.toggle('active', btn.getAttribute('data-page') === pageKey);
        });

        document.querySelectorAll('.nav-pill[data-page]').forEach((btn) => {
            btn.classList.toggle('active', btn.getAttribute('data-page') === pageKey);
        });

        document.querySelectorAll('.bottom-nav-item[data-page], .more-sheet-item[data-page]').forEach((btn) => {
            btn.classList.toggle('active', btn.getAttribute('data-page') === pageKey);
        });
        if (mobileMoreBtn) {
            mobileMoreBtn.classList.toggle('active', MORE_PAGES.includes(pageKey));
        }
        closeMoreSheet();

        document.querySelectorAll('.page-view').forEach((sec) => {
            sec.classList.toggle('active', sec.id === `page-${pageKey}`);
        });

        if (topbarTitle) {
            topbarTitle.textContent = PAGE_LABELS[pageKey];
        }

        if (mobileQuickSaveBtn) {
            mobileQuickSaveBtn.classList.toggle('visible-on-scoring', pageKey === 'skoring');
        }

        if (pageKey === 'home' && global.AuthManager) {
            global.AuthManager.refreshOverview();
        } else if (pageKey === 'onboarding' && global.AuthManager) {
            global.AuthManager.goToOnboardingStep(0);
        } else if (pageKey === 'riwayat' && global.HistoryPage) {
            global.HistoryPage.reload();
        } else if (pageKey === 'atlet' && global.AthletesPage) {
            global.AthletesPage.reload();
        } else if (pageKey === 'statistik' && global.StatsPage) {
            global.StatsPage.reload();
            if (typeof global.StatsPage.showFilterGuide === 'function') global.StatsPage.showFilterGuide();
        }

        closeSidebar();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function bindGlobalUi() {
        document.querySelectorAll('.nav-item[data-page], .nav-pill[data-page], .bottom-nav-item[data-page], .more-sheet-item[data-page]').forEach((btn) => {
            btn.addEventListener('click', () => {
                navigate(btn.getAttribute('data-page'));
            });
        });

        if (mobileMoreBtn) {
            mobileMoreBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleMoreSheet();
            });
        }
        document.addEventListener('click', (e) => {
            if (mobileMoreSheet && !mobileMoreSheet.classList.contains('hidden')) {
                if (!e.target.closest('#mobile-more-sheet') && !e.target.closest('#btn-mobile-more')) {
                    closeMoreSheet();
                }
            }
        });

        const topSearch = document.getElementById('topbar-search-input');
        if (topSearch) {
            topSearch.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const histSearch = document.getElementById('history-search');
                    if (histSearch) {
                        histSearch.value = topSearch.value.trim();
                    }
                    navigate('riwayat');
                }
            });
        }

        document.getElementById('mobile-menu-btn').addEventListener('click', openSidebar);
        document.getElementById('sidebar-close-btn').addEventListener('click', closeSidebar);
        backdrop.addEventListener('click', closeSidebar);

        document.querySelectorAll('[data-close-modal]').forEach((btn) => {
            btn.addEventListener('click', () => {
                global.AppUtils.closeModal(btn.getAttribute('data-close-modal'));
            });
        });

        document.querySelectorAll('.modal-backdrop').forEach((modal) => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal && modal.id !== 'confirm-modal') {
                    modal.classList.add('hidden');
                }
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                document.querySelectorAll('.modal-backdrop:not(.hidden)').forEach((m) => {
                    if (m.id !== 'confirm-modal') m.classList.add('hidden');
                });
                if (global.AuthManager) global.AuthManager.closeProfileDropdown();
                closeMoreSheet();
                closeSidebar();
            }
        });

        document.addEventListener('archery:sessions-changed', () => {
            if (global.HistoryPage) global.HistoryPage.reload();
            if (global.AthletesPage) global.AthletesPage.reload();
            if (global.StatsPage) global.StatsPage.reload();
            if (global.AuthManager) global.AuthManager.refreshOverview();
        });
    }

    async function bootstrapAppData() {
        if (dataInitialized) {
            await Promise.all([
                global.HistoryPage.reload(),
                global.AthletesPage.reload(),
                global.StatsPage.reload(),
                global.SettingsPage.reload(),
            ]);
            return;
        }
        dataInitialized = true;
        global.ScoringPage.init();
        global.HistoryPage.init();
        global.AthletesPage.init();
        global.StatsPage.init();
        global.SettingsPage.init();
        global.BackupPage.init();
    }

    global.AppRouter = { navigate };
    global.AppBootstrapData = bootstrapAppData;

    document.addEventListener('DOMContentLoaded', async () => {
        bindGlobalUi();
        const isLoggedIn = await global.AuthManager.init();
        if (isLoggedIn) {
            await bootstrapAppData();
            const user = global.AuthManager ? global.AuthManager.getUser() : null;
            // Pengguna baru yang belum menyelesaikan panduan masuk ke Onboarding lebih dulu.
            const needsOnboarding = Boolean(user && user.onboarding_done === false);
            navigate(needsOnboarding ? 'onboarding' : 'home');
        }
    });
})(window);
