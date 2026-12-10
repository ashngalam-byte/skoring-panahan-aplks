/**
 * Pengelola Autentikasi (Masuk & Daftar Username + Password),
 * Nav Bar Akun Profil, Upload Foto Profil, Home Page, dan Onboarding.
 */
(function (global) {
    'use strict';

    const state = {
        user: null,
        overview: null,
        authMode: 'login',
        onboardingStep: 0,
        totalOnboardingSteps: 4,
        // Pengguna baru wajib menyelesaikan panduan sebelum masuk beranda
        firstRunOnboarding: false,
    };

    let dom = {};

    function cacheDom() {
        dom = {
            authScreen: document.getElementById('auth-screen'),
            appShell: document.getElementById('app-shell'),

            segBtns: document.querySelectorAll('.seg-btn[data-auth-mode]'),
            loginForm: document.getElementById('auth-login-form'),
            registerForm: document.getElementById('auth-register-form'),
            loginUsername: document.getElementById('login-username'),
            loginPassword: document.getElementById('login-password'),
            btnGoRegister: document.getElementById('btn-go-register'),

            regUsername: document.getElementById('reg-username'),
            regRole: document.getElementById('reg-role'),
            regPassword: document.getElementById('reg-password'),
            regPasswordConfirm: document.getElementById('reg-password-confirm'),

            // Top Navbar & Profile Dropdown
            navProfileBtn: document.getElementById('nav-profile-btn'),
            profileDropdown: document.getElementById('profile-dropdown'),
            navAvatarWrap: document.getElementById('nav-avatar-wrap'),
            navUserName: document.getElementById('nav-user-name'),
            navUserRole: document.getElementById('nav-user-role'),
            dropdownAvatarWrap: document.getElementById('dropdown-avatar-wrap'),
            dropdownUserName: document.getElementById('dropdown-user-name'),
            dropdownUserUsername: document.getElementById('dropdown-user-username'),
            btnLogout: document.getElementById('btn-logout'),

            // Home Page
            homeAvatarWrap: document.getElementById('home-avatar-wrap'),
            homeUserName: document.getElementById('home-user-name'),
            homeTotalSessions: document.getElementById('home-total-sessions'),
            homeBestScore: document.getElementById('home-best-score'),
            homeAvgScore: document.getElementById('home-avg-score'),
            homeLatestLabel: document.getElementById('home-latest-label'),

            // Onboarding
            onboardingTrack: document.getElementById('onboarding-track'),
            onboardingDots: Array.from(document.querySelectorAll('#onboarding-dots .ob-dot')),
            btnObPrev: document.getElementById('btn-ob-prev'),
            btnObNext: document.getElementById('btn-ob-next'),
            btnSkipOb: document.getElementById('btn-skip-onboarding'),

            // Profile Page
            profileAvatarButton: document.getElementById('profile-avatar-button'),
            btnViewAvatar: document.getElementById('btn-view-avatar'),
            profileStatSessions: document.getElementById('profile-stat-sessions'),
            profileStatBest: document.getElementById('profile-stat-best'),
            profileStatAvg: document.getElementById('profile-stat-avg'),
            profileBioText: document.getElementById('profile-bio-text'),
            profileRoleLine: document.getElementById('profile-role-line'),

            // Avatar viewer modal
            avatarModal: document.getElementById('avatar-modal'),
            avatarViewerFrame: document.getElementById('avatar-viewer-frame'),
            avatarViewerName: document.getElementById('avatar-viewer-name'),
            avatarViewerHandle: document.getElementById('avatar-viewer-handle'),
            avatarViewerEmpty: document.getElementById('avatar-viewer-empty'),
            btnAvatarModalUpload: document.getElementById('btn-avatar-modal-upload'),

            // Bottom nav & more sheet account
            bottomNavAvatar: document.getElementById('bottom-nav-avatar'),
            bottomNavMoreIcon: document.getElementById('bottom-nav-more-icon'),
            moreSheetAvatar: document.getElementById('more-sheet-avatar'),
            moreSheetName: document.getElementById('more-sheet-name'),
            moreSheetUsername: document.getElementById('more-sheet-username'),

            profileAvatarPreview: document.getElementById('profile-avatar-preview'),
            profileCardDisplayName: document.getElementById('profile-card-display-name'),
            profileCardUsername: document.getElementById('profile-card-username'),
            profileAvatarInput: document.getElementById('profile-avatar-input'),
            btnChooseAvatar: document.getElementById('btn-choose-avatar'),
            btnRemoveAvatar: document.getElementById('btn-remove-avatar'),
            profileForm: document.getElementById('profile-form'),
            profUsername: document.getElementById('prof-username'),
            profName: document.getElementById('prof-name'),
            profRole: document.getElementById('prof-role'),
            profClub: document.getElementById('prof-club'),
            profNewPassword: document.getElementById('prof-new-password'),
            profBio: document.getElementById('prof-bio'),
        };
    }

    function getInitials(name) {
        const parts = String(name || 'P').trim().split(/\s+/).filter(Boolean);
        if (parts.length === 0) return 'P';
        if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }

    function renderAvatarInto(el, user) {
        if (!el) return;
        const esc = global.AppUtils.escapeHtml;
        if (user && user.avatar_url) {
            const avatarSrc = global.ArcheryApi.resolveUrl(user.avatar_url);
            el.innerHTML = `<img src="${esc(avatarSrc)}" alt="Foto profil ${esc(user.name || user.username)}">`;
        } else {
            el.textContent = getInitials(user ? (user.name || user.username) : 'P');
        }
    }

    function applyUserToUi(user, overview = null) {
        state.user = user;
        if (overview) {
            state.overview = overview;
        }
        if (!user) return;

        const displayName = user.name || user.username || 'Pengguna';
        const usernameHandle = `@${user.username || displayName}`;

        renderAvatarInto(dom.navAvatarWrap, user);
        renderAvatarInto(dom.dropdownAvatarWrap, user);
        dom.navUserName.textContent = displayName;
        dom.navUserRole.textContent = user.role || 'Atlet';
        dom.dropdownUserName.textContent = displayName;
        if (dom.dropdownUserUsername) dom.dropdownUserUsername.textContent = usernameHandle;

        renderAvatarInto(dom.homeAvatarWrap, user);
        dom.homeUserName.textContent = displayName;
        renderOverview(state.overview);

        renderAvatarInto(dom.profileAvatarPreview, user);
        dom.profileCardDisplayName.textContent = displayName;
        if (dom.profileCardUsername) dom.profileCardUsername.textContent = usernameHandle;
        dom.btnRemoveAvatar.classList.toggle('hidden', !user.avatar_url);

        if (dom.profileBioText) {
            dom.profileBioText.textContent = user.bio || 'Belum ada bio. Tambahkan lewat formulir di bawah.';
        }
        if (dom.profileRoleLine) {
            dom.profileRoleLine.textContent = `${user.role || 'Atlet'} • ${user.club || 'Archery Club Indonesia'}`;
        }

        // Avatar di bilah bawah dan panel akun mobile
        renderAvatarInto(dom.moreSheetAvatar, user);
        if (dom.moreSheetName) dom.moreSheetName.textContent = displayName;
        if (dom.moreSheetUsername) dom.moreSheetUsername.textContent = usernameHandle;
        renderAvatarInto(dom.bottomNavAvatar, user);
        if (dom.bottomNavAvatar) dom.bottomNavAvatar.classList.toggle('hidden', !user.avatar_url);
        if (dom.bottomNavMoreIcon) dom.bottomNavMoreIcon.classList.toggle('hidden', Boolean(user.avatar_url));

        if (dom.avatarModal && !dom.avatarModal.classList.contains('hidden')) {
            fillAvatarViewer();
        }

        if (dom.profUsername) dom.profUsername.value = user.username || '';
        dom.profName.value = user.name || '';
        dom.profRole.value = user.role || 'Atlet';
        dom.profClub.value = user.club || '';
        dom.profBio.value = user.bio || '';
        if (dom.profNewPassword) dom.profNewPassword.value = '';
    }

    function fillAvatarViewer() {
        const user = state.user;
        if (!user || !dom.avatarViewerFrame) return;
        const name = user.name || user.username || 'Pengguna';
        const esc = global.AppUtils.escapeHtml;

        if (user.avatar_url) {
            const src = global.ArcheryApi.resolveUrl(user.avatar_url);
            dom.avatarViewerFrame.innerHTML = `<img src="${esc(src)}" alt="Foto profil ${esc(name)}">`;
            dom.avatarViewerFrame.classList.remove('is-empty');
        } else {
            dom.avatarViewerFrame.innerHTML = `<span class="avatar-viewer-initials">${esc(getInitials(name))}</span>`;
            dom.avatarViewerFrame.classList.add('is-empty');
        }

        dom.avatarViewerName.textContent = name;
        dom.avatarViewerHandle.textContent = `@${user.username || ''}`;
        dom.avatarViewerEmpty.classList.toggle('hidden', Boolean(user.avatar_url));
    }

    function openAvatarViewer() {
        if (!dom.avatarModal) return;
        fillAvatarViewer();
        dom.avatarModal.classList.remove('hidden');
    }

    function renderOverview(overview) {
        if (!overview) return;
        dom.homeTotalSessions.textContent = String(overview.total_sessions || 0);
        dom.homeBestScore.textContent = String(overview.best_score || 0);
        dom.homeAvgScore.textContent = Number(overview.avg_score || 0).toFixed(1);
        if (dom.profileStatSessions) {
            dom.profileStatSessions.textContent = String(overview.total_sessions || 0);
            dom.profileStatBest.textContent = String(overview.best_score || 0);
            dom.profileStatAvg.textContent = Number(overview.avg_score || 0).toFixed(1);
        }
        if (overview.latest_session) {
            const ls = overview.latest_session;
            dom.homeLatestLabel.textContent = `${ls.athlete_name} (${ls.total_score}) • ${global.AppUtils.formatDateDisplay(ls.session_date)}`;
        } else {
            dom.homeLatestLabel.textContent = 'Belum ada';
        }
    }

    async function refreshOverview() {
        try {
            const res = await global.ArcheryApi.getAuthStatus();
            if (res.overview) {
                state.overview = res.overview;
                renderOverview(res.overview);
            }
        } catch (_err) {}
    }

    function setAuthMode(mode) {
        state.authMode = mode === 'register' ? 'register' : 'login';
        dom.segBtns.forEach((btn) => {
            const active = btn.getAttribute('data-auth-mode') === state.authMode;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        dom.loginForm.classList.toggle('hidden', state.authMode !== 'login');
        dom.registerForm.classList.toggle('hidden', state.authMode !== 'register');
    }

    function setFirstRunOnboarding(enabled) {
        state.firstRunOnboarding = Boolean(enabled);
        if (dom.btnSkipOb) {
            dom.btnSkipOb.classList.toggle('hidden', state.firstRunOnboarding);
        }
    }

    async function completeAuthSuccess(res) {
        dom.authScreen.classList.add('hidden');
        dom.appShell.classList.remove('hidden');

        dom.loginPassword.value = '';
        dom.regPassword.value = '';
        dom.regPasswordConfirm.value = '';
        await refreshOverview();
        applyUserToUi(res.user);
        if (global.AppBootstrapData) {
            await global.AppBootstrapData();
        }

        // Pengguna baru (atau yang belum menyelesaikan panduan) diarahkan ke Onboarding dulu.
        // Setelah panduan selesai barulah masuk ke Beranda.
        const needsOnboarding = Boolean(res.is_new_user) || Boolean(res.user && res.user.onboarding_done === false);
        setFirstRunOnboarding(needsOnboarding);

        if (needsOnboarding) {
            goToOnboardingStep(0);
            global.AppRouter.navigate('onboarding');
        } else {
            global.AppRouter.navigate('home');
        }
        global.AppUtils.showToast(res.message || 'Berhasil masuk!', 'success');
    }

    async function handleLoginSubmit(e) {
        e.preventDefault();
        const username = dom.loginUsername.value.trim();
        const password = dom.loginPassword.value;

        if (!username || !password) {
            global.AppUtils.showToast('Masukkan username dan password Anda.', 'error');
            return;
        }

        try {
            const res = await global.ArcheryApi.login({ username, password });
            await completeAuthSuccess(res);
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal masuk ke akun.', 'error');
        }
    }

    async function handleRegisterSubmit(e) {
        e.preventDefault();
        const username = dom.regUsername.value.trim();
        const role = dom.regRole.value;
        const password = dom.regPassword.value;
        const passwordConfirm = dom.regPasswordConfirm.value;

        if (username.length < 3) {
            global.AppUtils.showToast('Username minimal harus 3 karakter.', 'error');
            dom.regUsername.focus();
            return;
        }
        if (password.length < 6) {
            global.AppUtils.showToast('Password minimal harus 6 karakter.', 'error');
            dom.regPassword.focus();
            return;
        }
        if (password !== passwordConfirm) {
            global.AppUtils.showToast('Konfirmasi password tidak cocok.', 'error');
            dom.regPasswordConfirm.focus();
            return;
        }

        try {
            const res = await global.ArcheryApi.register({
                username,
                role,
                password,
                password_confirm: passwordConfirm,
            });
            dom.loginUsername.value = username;
            await completeAuthSuccess(res);
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal membuat akun baru.', 'error');
        }
    }

    function goToOnboardingStep(idx) {
        const clamped = Math.max(0, Math.min(state.totalOnboardingSteps - 1, idx));
        state.onboardingStep = clamped;
        dom.onboardingTrack.style.transform = `translateX(-${clamped * 100}%)`;
        dom.onboardingDots.forEach((dot, i) => {
            dot.classList.toggle('active', i === clamped);
        });
        dom.btnObPrev.disabled = clamped === 0;
        dom.btnObNext.textContent = clamped === state.totalOnboardingSteps - 1 ? 'Selesai & Buka Beranda' : 'Lanjut';
    }

    async function finishOnboarding() {
        try {
            const res = await global.ArcheryApi.completeOnboarding();
            if (res.user) {
                applyUserToUi(res.user);
            }
        } catch (_err) {}

        setFirstRunOnboarding(false);
        // Panduan selesai -> masuk ke halaman Beranda
        global.AppRouter.navigate('home');
        global.AppUtils.showToast('Selamat berlatih! Anda siap mencatat skor panahan.', 'success');
    }

    function closeProfileDropdown() {
        dom.profileDropdown.classList.add('hidden');
        dom.navProfileBtn.setAttribute('aria-expanded', 'false');
    }

    function toggleProfileDropdown() {
        const willOpen = dom.profileDropdown.classList.contains('hidden');
        dom.profileDropdown.classList.toggle('hidden', !willOpen);
        dom.navProfileBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    }

    // Foto dari kamera HP biasanya jauh di atas batas 2 MB, jadi diperkecil dulu di browser.
    async function shrinkImage(file, maxSide = 800) {
        const url = URL.createObjectURL(file);
        try {
            const img = new Image();
            img.src = url;
            await img.decode();
            const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff'; // JPEG tidak punya transparansi
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
            if (!blob) throw new Error('toBlob gagal');
            return new File([blob], 'avatar.jpg', { type: 'image/jpeg' });
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    async function handleAvatarFileChange() {
        const file = dom.profileAvatarInput.files && dom.profileAvatarInput.files[0];
        if (!file) return;

        let photo;
        try {
            photo = await shrinkImage(file);
        } catch (_err) {
            global.AppUtils.showToast('Foto tidak bisa dibaca. Pilih gambar JPG, PNG, atau WEBP.', 'error');
            dom.profileAvatarInput.value = '';
            return;
        }

        const fd = new FormData();
        fd.append('avatar', photo);
        fd.append('username', dom.profUsername.value.trim() || state.user?.username || 'pengguna');
        fd.append('name', dom.profName.value.trim() || state.user?.name || 'Pengguna');
        fd.append('role', dom.profRole.value);
        fd.append('club', dom.profClub.value.trim());
        fd.append('bio', dom.profBio.value.trim());

        try {
            const res = await global.ArcheryApi.uploadProfileFormData(fd);
            applyUserToUi(res.user);
            global.AppUtils.showToast('Foto profil berhasil diperbarui!', 'success');
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal mengunggah foto profil.', 'error');
        } finally {
            dom.profileAvatarInput.value = '';
        }
    }

    async function handleRemoveAvatar() {
        const ok = await global.AppUtils.confirmDialog({
            title: 'Hapus Foto Profil?',
            message: 'Foto profil Anda akan dihapus dan diganti dengan inisial nama.',
            confirmText: 'Ya, Hapus',
            danger: true,
        });
        if (!ok) return;

        try {
            const res = await global.ArcheryApi.updateProfile({
                remove_avatar: true,
                username: dom.profUsername.value.trim() || state.user?.username,
                name: dom.profName.value.trim() || state.user?.name,
                role: dom.profRole.value,
                club: dom.profClub.value.trim(),
                bio: dom.profBio.value.trim(),
            });
            applyUserToUi(res.user);
            global.AppUtils.showToast('Foto profil dihapus.', 'info');
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal menghapus foto profil.', 'error');
        }
    }

    async function handleSaveProfile(e) {
        e.preventDefault();
        const username = dom.profUsername.value.trim();
        const newPass = dom.profNewPassword ? dom.profNewPassword.value : '';
        if (username.length < 3) {
            global.AppUtils.showToast('Username minimal harus 3 karakter.', 'error');
            dom.profUsername.focus();
            return;
        }
        if (newPass !== '' && newPass.length < 6) {
            global.AppUtils.showToast('Password baru minimal harus 6 karakter.', 'error');
            return;
        }

        try {
            const res = await global.ArcheryApi.updateProfile({
                username,
                name: dom.profName.value.trim() || username,
                role: dom.profRole.value,
                club: dom.profClub.value.trim(),
                bio: dom.profBio.value.trim(),
                new_password: newPass,
            });
            applyUserToUi(res.user);
            global.AppUtils.showToast(res.message || 'Profil disimpan.', 'success');
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal menyimpan profil.', 'error');
        }
    }

    async function handleLogout() {
        closeProfileDropdown();
        const ok = await global.AppUtils.confirmDialog({
            title: 'Keluar dari Akun?',
            message: 'Anda bisa masuk lagi kapan saja menggunakan username dan password Anda.',
            confirmText: 'Ya, Keluar',
            danger: true,
        });
        if (!ok) return;

        try {
            await global.ArcheryApi.logout();
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal keluar. Coba lagi.', 'error');
            return;
        }

        // Muat ulang agar data akun sebelumnya tidak tertinggal di layar.
        global.location.reload();
    }

    function bindEvents() {
        dom.segBtns.forEach((btn) => {
            btn.addEventListener('click', () => setAuthMode(btn.getAttribute('data-auth-mode')));
        });
        if (dom.btnGoRegister) {
            dom.btnGoRegister.addEventListener('click', () => {
                setAuthMode('register');
                dom.regUsername.focus();
            });
        }
        dom.loginForm.addEventListener('submit', handleLoginSubmit);
        dom.registerForm.addEventListener('submit', handleRegisterSubmit);

        // Toggle tampilkan / sembunyikan password
        document.querySelectorAll('.toggle-pass-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const targetId = btn.getAttribute('data-target');
                const inp = targetId ? document.getElementById(targetId) : null;
                if (!inp) return;
                const willShow = inp.type === 'password';
                inp.type = willShow ? 'text' : 'password';
                btn.textContent = willShow ? 'Tutup' : 'Lihat';
            });
        });

        // Top Navbar & Profile Dropdown
        dom.navProfileBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleProfileDropdown();
        });
        document.addEventListener('click', (e) => {
            if (!dom.profileDropdown.classList.contains('hidden') && !e.target.closest('.profile-menu-wrap')) {
                closeProfileDropdown();
            }
        });
        document.querySelectorAll('[data-profile-nav]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const target = btn.getAttribute('data-profile-nav');
                closeProfileDropdown();
                if (target === 'onboarding') {
                    goToOnboardingStep(0);
                }
                global.AppRouter.navigate(target);
            });
        });
        dom.btnLogout.addEventListener('click', handleLogout);

        // Home Page CTAs
        document.getElementById('btn-home-to-onboarding').addEventListener('click', () => {
            goToOnboardingStep(0);
            global.AppRouter.navigate('onboarding');
        });
        document.getElementById('btn-home-to-scoring').addEventListener('click', () => {
            global.AppRouter.navigate('skoring');
        });
        document.getElementById('btn-home-to-profile').addEventListener('click', () => {
            global.AppRouter.navigate('profil');
        });
        document.querySelectorAll('[data-page-jump]').forEach((btn) => {
            btn.addEventListener('click', () => {
                global.AppRouter.navigate(btn.getAttribute('data-page-jump'));
            });
        });

        // Onboarding slider controls
        dom.btnObPrev.addEventListener('click', () => goToOnboardingStep(state.onboardingStep - 1));
        dom.btnObNext.addEventListener('click', () => {
            if (state.onboardingStep >= state.totalOnboardingSteps - 1) {
                finishOnboarding();
            } else {
                goToOnboardingStep(state.onboardingStep + 1);
            }
        });
        dom.btnSkipOb.addEventListener('click', finishOnboarding);
        dom.onboardingDots.forEach((dot) => {
            dot.addEventListener('click', () => {
                goToOnboardingStep(parseInt(dot.getAttribute('data-ob-step') || '0', 10));
            });
        });

        // Akun Profil & Foto Profil
        dom.btnChooseAvatar.addEventListener('click', () => dom.profileAvatarInput.click());
        dom.profileAvatarInput.addEventListener('change', handleAvatarFileChange);
        dom.btnRemoveAvatar.addEventListener('click', handleRemoveAvatar);
        dom.profileForm.addEventListener('submit', handleSaveProfile);

        // Lihat foto profil (klik foto = pratinjau besar)
        if (dom.profileAvatarButton) dom.profileAvatarButton.addEventListener('click', openAvatarViewer);
        if (dom.btnViewAvatar) dom.btnViewAvatar.addEventListener('click', openAvatarViewer);
        if (dom.homeAvatarWrap) {
            dom.homeAvatarWrap.addEventListener('click', openAvatarViewer);
            dom.homeAvatarWrap.setAttribute('role', 'button');
            dom.homeAvatarWrap.setAttribute('tabindex', '0');
            dom.homeAvatarWrap.setAttribute('title', 'Lihat foto profil');
            dom.homeAvatarWrap.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openAvatarViewer();
                }
            });
        }
        if (dom.btnAvatarModalUpload) {
            dom.btnAvatarModalUpload.addEventListener('click', () => {
                global.AppUtils.closeModal('avatar-modal');
                dom.profileAvatarInput.click();
            });
        }
    }

    async function init() {
        cacheDom();
        bindEvents();

        try {
            const status = await global.ArcheryApi.getAuthStatus();
            if (status.authenticated && status.user) {
                dom.authScreen.classList.add('hidden');
                dom.appShell.classList.remove('hidden');
                applyUserToUi(status.user, status.overview);
                // Pengguna yang belum menuntaskan panduan tetap dibawa ke Onboarding.
                setFirstRunOnboarding(status.user.onboarding_done === false);
                return true;
            }
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal memeriksa status login.', 'error', 4500);
        }

        dom.appShell.classList.add('hidden');
        dom.authScreen.classList.remove('hidden');
        return false;
    }

    global.AuthManager = {
        init,
        refreshOverview,
        goToOnboardingStep,
        closeProfileDropdown,
        getUser: () => state.user,
    };
})(window);
