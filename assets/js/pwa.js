/**
 * PWA: daftarkan service worker dan tampilkan tombol pasang aplikasi.
 */
(function (global) {
    'use strict';

    let deferredPrompt = null;
    const installButtons = Array.from(document.querySelectorAll('[data-install-app]'));

    function isStandalone() {
        return (global.matchMedia && global.matchMedia('(display-mode: standalone)').matches)
            || global.navigator.standalone === true;
    }

    function hideInstallButton() {
        installButtons.forEach((button) => button.classList.add('hidden'));
    }

    function showInstallButton() {
        if (!isStandalone()) {
            installButtons.forEach((button) => button.classList.remove('hidden'));
        }
    }

    function isIos() {
        return /iphone|ipad|ipod/i.test(global.navigator.userAgent)
            || (global.navigator.platform === 'MacIntel' && global.navigator.maxTouchPoints > 1);
    }

    global.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event;
        showInstallButton();
    });

    global.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        hideInstallButton();
        if (global.AppUtils) {
            global.AppUtils.showToast('ArrowScore sudah terpasang di HP Anda.', 'success', 4200);
        }
    });

    installButtons.forEach((button) => {
        button.addEventListener('click', async () => {
            if (deferredPrompt) {
                const prompt = deferredPrompt;
                deferredPrompt = null;
                prompt.prompt();
                const choice = await prompt.userChoice;
                if (choice && choice.outcome === 'accepted') {
                    hideInstallButton();
                }
                return;
            }

            const message = isIos()
                ? 'Di iPhone/iPad: ketuk tombol Bagikan, lalu pilih "Tambahkan ke Layar Utama".'
                : 'Buka menu browser (titik tiga), lalu pilih "Instal aplikasi" atau "Tambahkan ke Layar Utama".';

            if (global.AppUtils) {
                global.AppUtils.showToast(message, 'info', 7000);
            } else {
                global.alert(message);
            }
        });
    });

    document.addEventListener('DOMContentLoaded', () => {
        if (!global.navigator.onLine) {
            global.location.replace('/offline.html');
            return;
        }

        if (isStandalone()) {
            hideInstallButton();
        } else {
            showInstallButton();
        }
    });

    if ('serviceWorker' in global.navigator) {
        global.addEventListener('load', () => {
            global.navigator.serviceWorker.register('/sw.js').catch(() => {
                /* PWA tetap bisa dipakai tanpa service worker. */
            });
        });
    }
})(window);
