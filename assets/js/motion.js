/**
 * Motion iOS: ripple saat tap dan pulse angka saat nilainya berubah.
 */
(function () {
    'use strict';

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const RIPPLE_TARGETS = [
        '.btn',
        '.nav-item',
        '.bottom-nav-item',
        '.seg-btn',
        '.more-sheet-item',
        '.nav-pill',
        '.shortcut-card',
        '.dropdown-item',
        '.profile-trigger',
    ].join(', ');

    const PULSE_TARGETS = [
        '#home-total-sessions',
        '#home-best-score',
        '#home-avg-score',
        '#spotlight-total-score',
        '#spotlight-sub2-total',
        '#spotlight-sub4-total',
        '#spotlight-avg-arrow',
        '#spotlight-summary-total',
        '.spotlight-value',
        '.spotlight-row strong',
        '.kpi-card > strong',
        '.total-value-cell',
        '.live-metric-value',
        '.metric-chip strong',
    ].join(', ');

    function makeRipple(event) {
        if (reducedMotion.matches || event.button > 0) return;

        const target = event.target.closest(RIPPLE_TARGETS);
        if (!target || target.disabled) return;

        const rect = target.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 2;
        const ripple = document.createElement('span');

        ripple.className = 'motion-ripple';
        ripple.style.width = size + 'px';
        ripple.style.height = size + 'px';
        ripple.style.left = (event.clientX - rect.left - size / 2) + 'px';
        ripple.style.top = (event.clientY - rect.top - size / 2) + 'px';

        target.appendChild(ripple);
        window.setTimeout(function () {
            ripple.remove();
        }, 650);
    }

    function pulse(element) {
        if (reducedMotion.matches) return;
        // Lewati elemen yang sedang tidak tampil agar class tidak menumpuk.
        if (!element.getClientRects().length) return;

        element.classList.remove('motion-pulse');
        // Memaksa reflow agar animasi dapat diputar ulang.
        void element.offsetWidth;
        element.classList.add('motion-pulse');

        window.setTimeout(function () {
            element.classList.remove('motion-pulse');
        }, 600);
    }

    document.addEventListener('pointerdown', makeRipple, { passive: true });

    document.addEventListener('animationend', function (event) {
        if (event.animationName === 'iosValuePulse') {
            event.target.classList.remove('motion-pulse');
        }
    });

    const observer = new MutationObserver(function (mutations) {
        const pulsed = new Set();

        mutations.forEach(function (mutation) {
            const node = mutation.target.nodeType === Node.TEXT_NODE
                ? mutation.target.parentElement
                : mutation.target;

            if (!node || typeof node.closest !== 'function') return;

            const target = node.closest(PULSE_TARGETS);
            if (!target || pulsed.has(target)) return;

            pulsed.add(target);
            pulse(target);
        });
    });

    observer.observe(document.body, {
        childList: true,
        characterData: true,
        subtree: true,
    });

    // Putar ulang animasi masuk setiap kali layar login ditampilkan.
    const authScreen = document.getElementById('auth-screen');

    if (authScreen) {
        let wasHidden = authScreen.classList.contains('hidden');

        new MutationObserver(function () {
            const isHidden = authScreen.classList.contains('hidden');

            // Abaikan perubahan class yang dipicu oleh handler ini sendiri.
            if (isHidden === wasHidden) return;
            wasHidden = isHidden;

            if (isHidden) {
                authScreen.classList.remove('motion-screen-enter');
                return;
            }

            authScreen.classList.remove('motion-screen-enter');
            // Memaksa reflow agar animasi dapat diputar ulang.
            void authScreen.offsetWidth;
            authScreen.classList.add('motion-screen-enter');
        }).observe(authScreen, { attributes: true, attributeFilter: ['class'] });
    }
})();
