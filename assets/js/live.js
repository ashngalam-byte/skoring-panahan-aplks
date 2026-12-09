/**
 * Info Latihan Langsung: jam real-time, lokasi (peta OpenStreetMap), dan kompas.
 */
(function (global) {
    'use strict';

    const $ = (id) => document.getElementById(id);

    const el = {
        clockTime: $('live-clock-time'),
        clockSeconds: $('live-clock-seconds'),
        clockDate: $('live-clock-date'),
        clockOffset: $('live-clock-offset'),
        clockZone: $('live-clock-zone'),
        locationStatus: $('live-location-status'),
        mapFrame: $('live-map-frame'),
        map: $('live-map'),
        mapPlaceholderText: $('live-map-placeholder-text'),
        coords: $('live-coords'),
        accuracy: $('live-accuracy'),
        updated: $('live-updated'),
        address: $('live-address'),
        mapLinks: $('live-map-links'),
        mapLink: $('live-map-link'),
        directionsLink: $('live-directions-link'),
        btnLocation: $('btn-live-location'),
        locationQuery: $('live-location-query'),
        btnLocationSearch: $('btn-live-location-search'),
        compassDial: $('live-compass-dial'),
        compassStatus: $('live-compass-status'),
        compassDir: $('live-compass-dir'),
        compassDeg: $('live-compass-deg'),
        btnCompass: $('btn-live-compass'),
        weatherIcon: $('live-weather-icon'),
        weatherStatus: $('live-weather-status'),
        weatherPhase: $('live-weather-phase'),
        weatherTemp: $('live-weather-temp'),
        weatherDesc: $('live-weather-desc'),
        weatherFeels: $('live-weather-feels'),
        weatherHumidity: $('live-weather-humidity'),
        weatherWind: $('live-weather-wind'),
        weatherRain: $('live-weather-rain'),
        weatherBmkg: $('live-weather-bmkg'),
        weatherSource: $('live-weather-source'),
        homeStripClock: $('home-strip-clock'),
        homeStripDate: $('home-strip-date'),
        homeStripWeather: $('home-strip-weather'),
        homeStripWeatherMeta: $('home-strip-weather-meta'),
        homeStripWeatherIcon: $('home-strip-weather-icon'),
        homeStripPlace: $('home-strip-place'),
        homeStripPlaceMeta: $('home-strip-place-meta'),
        homeStripPlaceLink: $('home-strip-place-link'),
    };

    if (!el.clockTime || !el.map) return;

    const pad = (value) => String(value).padStart(2, '0');

    /* ---------------------------------------------------------------- Jam */
    function offsetLabel(date) {
        const minutes = -date.getTimezoneOffset();
        const sign = minutes >= 0 ? '+' : '-';
        const abs = Math.abs(minutes);
        return `GMT${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
    }

    function tickClock() {
        const now = new Date();

        el.clockTime.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

        const secondsText = `:${pad(now.getSeconds())}`;
        if (el.clockSeconds.textContent !== secondsText) {
            el.clockSeconds.textContent = secondsText;
            el.clockSeconds.classList.remove('tick');
            void el.clockSeconds.offsetWidth;
            el.clockSeconds.classList.add('tick');
        }

        el.clockDate.textContent = now.toLocaleDateString('id-ID', {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
            year: 'numeric',
        });

        if (el.homeStripClock) el.homeStripClock.textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
        if (el.homeStripDate) {
            el.homeStripDate.textContent = now.toLocaleDateString('id-ID', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
            });
        }

        if (el.clockOffset) el.clockOffset.textContent = offsetLabel(now);
        if (el.clockZone) {
            const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
            el.clockZone.textContent = zone ? zone.replace(/_/g, ' ') : 'Zona waktu perangkat';
        }
    }

    tickClock();
    setInterval(tickClock, 1000);

    /* ------------------------------------------------------------ Lokasi */
    let watchId = null;
    let lastMapPoint = null;

    function setLocationStatus(text, tone) {
        if (!el.locationStatus) return;
        el.locationStatus.textContent = text;
        el.locationStatus.dataset.tone = tone || '';
    }

    function buildMapSrc(lat, lon) {
        // z=18 memberi skala jalan (±100 m) sehingga titik GPS tampak presisi.
        return `https://maps.google.com/maps?q=${lat},${lon}&z=18&hl=id&t=m&output=embed`;
    }

    /* Alamat dari koordinat (reverse geocoding) — diperbarui saat posisi berubah. */
    let lastGeocode = { lat: null, lon: null, at: 0, ok: false };
    let geocodePending = false;
    let geocodeTimer = null;
    let geocodeForce = false;

    function distanceMeters(lat1, lon1, lat2, lon2) {
        const toRad = (deg) => (deg * Math.PI) / 180;
        const dLat = toRad(lat2 - lat1);
        const dLon = toRad(lon2 - lon1);
        const a = Math.sin(dLat / 2) ** 2
            + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
        return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /* Status label lokasi beranda: alamat presisi (Google Maps/OSM) + akurasi GPS */
    let stripPlaceArea = '';
    let stripPlaceRegion = '';
    let stripPlaceFull = '';
    let stripAccuracy = null;

    function renderHomeStripPlace() {
        if (el.homeStripPlace && stripPlaceArea) {
            el.homeStripPlace.textContent = stripPlaceArea;
            el.homeStripPlace.title = stripPlaceFull || stripPlaceArea;
            el.homeStripPlace.dataset.filled = '1';
        }
        if (el.homeStripPlaceMeta) {
            const bits = [];
            if (stripPlaceRegion) bits.push(stripPlaceRegion);
            if (Number.isFinite(stripAccuracy)) bits.push(`±${Math.round(stripAccuracy)} m`);
            bits.push('Google Maps');
            el.homeStripPlaceMeta.textContent = bits.join(' · ');
        }
    }

    /* Alamat diambil dari server sendiri (api/geocode.php): Google Maps bila kunci
       tersedia, sehingga nama tempat sama persis dengan aplikasi Google Maps. */
    async function fetchAddress(lat, lon) {
        if (!el.address || geocodePending) return;
        geocodePending = true;
        el.address.classList.add('is-loading');
        if (!el.address.dataset.filled) el.address.textContent = 'Mencari alamat lokasi…';

        try {
            const base = (window.location.protocol === 'file:')
                ? 'http://127.0.0.1:8000/'
                : (window.ArcheryApi && typeof window.ArcheryApi.resolveUrl === 'function'
                    ? window.ArcheryApi.resolveUrl('')
                    : '');
            const refreshParam = geocodeForce ? '&refresh=1' : '';
            geocodeForce = false;
            const url = `${base}api/geocode.php?lat=${encodeURIComponent(lat.toFixed(6))}&lon=${encodeURIComponent(lon.toFixed(6))}${refreshParam}`;
            const res = await fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const data = await res.json();
            if (!data || data.ok !== true) throw new Error((data && data.error) || 'Geocoding gagal');

            const placeLabel = String(data.label || '').trim();
            const text = String(data.full || placeLabel).trim();

            if (placeLabel) {
                stripPlaceArea = placeLabel;
                stripPlaceRegion = String(data.region || '').trim();
                stripPlaceFull = text;
                renderHomeStripPlace();
            }

            if (text) {
                el.address.textContent = text;
                el.address.dataset.filled = '1';
            } else {
                el.address.textContent = 'Alamat tidak ditemukan untuk titik ini. Koordinat tetap diperbarui.';
                delete el.address.dataset.filled;
            }
            lastGeocode = { lat, lon, at: Date.now(), ok: Boolean(text) };
        } catch (err) {
            el.address.textContent = 'Alamat belum dapat diambil. Koordinat dan peta tetap diperbarui.';
            delete el.address.dataset.filled;
            lastGeocode = { lat, lon, at: Date.now(), ok: false };
        } finally {
            geocodePending = false;
            el.address.classList.remove('is-loading');
        }
    }

    function scheduleAddress(lat, lon) {
        if (!el.address) return;
        const sinceLast = Date.now() - lastGeocode.at;
        const movedFar = lastGeocode.lat === null
            || distanceMeters(lastGeocode.lat, lastGeocode.lon, lat, lon) > 15;

        // Ikuti pergerakan nyata (real time), tetapi hindari permintaan berlebihan.
        if (!movedFar && sinceLast < 30000) return;
        if (!lastGeocode.ok && sinceLast < 10000) return;

        if (geocodeTimer) clearTimeout(geocodeTimer);
        geocodeTimer = setTimeout(() => fetchAddress(lat, lon), 500);
    }

    /* Ambil hanya titik yang paling presisi: kunci GPS terbaik menang,
       tapi pergerakan nyata > 40 m atau data lama tetap diikuti. */
    let bestFix = null;

    function acceptFix(latitude, longitude, accuracy) {
        if (!Number.isFinite(accuracy)) return true;
        if (!bestFix) {
            bestFix = { lat: latitude, lon: longitude, accuracy, at: Date.now() };
            return true;
        }
        const drifted = distanceMeters(bestFix.lat, bestFix.lon, latitude, longitude) > 40;
        const stale = Date.now() - bestFix.at > 45000;
        if (drifted || stale || accuracy <= bestFix.accuracy + 10) {
            bestFix = { lat: latitude, lon: longitude, accuracy, at: Date.now() };
            return true;
        }
        return false;
    }

    function renderLocation(latitude, longitude, accuracy) {
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        el.coords.textContent = `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
        el.accuracy.textContent = Number.isFinite(accuracy) ? `±${Math.round(accuracy)} m` : '—';
        el.updated.textContent = new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
        });

        const mapsQuery = `${latitude.toFixed(6)},${longitude.toFixed(6)}`;
        const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;
        if (el.mapLink) {
            el.mapLink.href = mapsUrl;
        }
        if (el.homeStripPlaceLink) {
            el.homeStripPlaceLink.href = mapsUrl;
            el.homeStripPlaceLink.title = Number.isFinite(accuracy)
                ? `Buka titik presisi (±${Math.round(accuracy)} m) di Google Maps`
                : 'Buka lokasi latihan di Google Maps';
        }
        // Tampilkan koordinat dulu sampai alamat hasil geocoding siap.
        if (el.homeStripPlace && (!el.homeStripPlace.dataset.filled)) {
            el.homeStripPlace.textContent = `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
        }
        stripAccuracy = Number.isFinite(accuracy) ? accuracy : stripAccuracy;
        renderHomeStripPlace();
        if (el.directionsLink) {
            el.directionsLink.href = `https://www.google.com/maps/dir/?api=1&destination=${mapsQuery}&travelmode=driving`;
        }
        if (el.mapLinks) el.mapLinks.classList.remove('hidden');

        const moved = !lastMapPoint
            || Math.abs(latitude - lastMapPoint.lat) > 0.0001
            || Math.abs(longitude - lastMapPoint.lon) > 0.0001;

        if (moved) {
            lastMapPoint = { lat: latitude, lon: longitude };
            if (el.mapPlaceholderText) el.mapPlaceholderText.textContent = 'Memuat peta…';
            el.map.src = buildMapSrc(latitude, longitude);
            el.mapFrame.classList.add('is-live');
        }
    }

    function applyPosition(coords) {
        const latitude = Number(coords && coords.latitude);
        const longitude = Number(coords && coords.longitude);
        const accuracy = Number(coords && coords.accuracy);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        if (!acceptFix(latitude, longitude, accuracy)) return;

        renderLocation(latitude, longitude, accuracy);

        const accuracyText = Number.isFinite(accuracy) ? `±${Math.round(accuracy)} m` : '';
        setLocationStatus(
            accuracyText
                ? (accuracy > 100
                    ? `Lokasi ditemukan (akurasi ${accuracyText}). Untuk hasil lebih presisi, aktifkan GPS/Wi-Fi atau pindah ke area terbuka.`
                    : `Lokasi ditemukan (akurasi ${accuracyText})`)
                : 'Lokasi ditemukan',
            'ok'
        );

        scheduleAddress(latitude, longitude);
        fetchWeather(latitude, longitude);
    }

    async function applyManualLocation(latitude, longitude) {
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;
        bestFix = null;
        lastGeocode = { lat: null, lon: null, at: 0, ok: false };
        geocodeForce = true;
        renderLocation(latitude, longitude, NaN);
        el.accuracy.textContent = 'manual';
        setLocationStatus('Lokasi diterapkan secara manual. Alamat diambil ulang.', 'ok');
        scheduleAddress(latitude, longitude);
        fetchWeather(latitude, longitude);
    }

    async function searchAndApplyLocation() {
        const query = String((el.locationQuery && el.locationQuery.value) || '').trim();
        if (!query) return;

        // Dukung input koordinat langsung: "-7.5836, 110.8054"
        const coordMatch = query.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
        if (coordMatch) {
            const lat = Number(coordMatch[1]);
            const lon = Number(coordMatch[2]);
            if (Number.isFinite(lat) && Number.isFinite(lon)) {
                await applyManualLocation(lat, lon);
                return;
            }
        }

        if (el.btnLocationSearch) el.btnLocationSearch.disabled = true;
        try {
            const base = (window.location.protocol === 'file:')
                ? 'http://127.0.0.1:8000/'
                : (window.ArcheryApi && typeof window.ArcheryApi.resolveUrl === 'function'
                    ? window.ArcheryApi.resolveUrl('')
                    : '');
            // Forward geocode via Nominatim (cadangan bebas kunci)
            const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`;
            const res = await fetch(url, { headers: { Accept: 'application/json' } });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (!Array.isArray(data) || data.length === 0) {
                setLocationStatus('Alamat tidak ditemukan. Coba kata kunci lain atau koordinat.', 'error');
                return;
            }
            const first = data[0];
            const lat = Number(first.lat);
            const lon = Number(first.lon);
            if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('Koordinat tidak valid');
            await applyManualLocation(lat, lon);
        } catch (err) {
            setLocationStatus('Pencarian lokasi gagal. Coba lagi.', 'error');
        } finally {
            if (el.btnLocationSearch) el.btnLocationSearch.disabled = false;
        }
    }

    if (el.btnLocationSearch) {
        el.btnLocationSearch.addEventListener('click', searchAndApplyLocation);
    }
    if (el.locationQuery) {
        el.locationQuery.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); searchAndApplyLocation(); }
        });
    }

    function locationError(error) {
        const messages = {
            1: 'Izin lokasi ditolak. Aktifkan izin lokasi pada browser, lalu tekan Perbarui.',
            2: 'Lokasi tidak tersedia saat ini. Coba lagi di area terbuka.',
            3: 'Pencarian lokasi melebihi batas waktu. Tekan Perbarui untuk mencoba lagi.',
        };
        setLocationStatus(messages[error && error.code] || 'Lokasi tidak dapat diambil.', 'error');
        if (el.mapPlaceholderText) el.mapPlaceholderText.textContent = 'Peta belum dapat ditampilkan.';
        watchId = null;
    }

    function startLocation() {
        if (!navigator.geolocation) {
            setLocationStatus('Browser ini tidak mendukung layanan lokasi.', 'error');
            return;
        }

        setLocationStatus('Mencari lokasi Anda…', 'loading');
        if (el.mapPlaceholderText) el.mapPlaceholderText.textContent = 'Mencari lokasi…';
        lastGeocode = { lat: null, lon: null, at: 0, ok: false };
        bestFix = null;
        geocodeForce = true;

        if (watchId !== null) {
            navigator.geolocation.clearWatch(watchId);
            watchId = null;
        }

        watchId = navigator.geolocation.watchPosition(
            (position) => applyPosition(position.coords),
            locationError,
            { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
        );
    }

    if (el.btnLocation) {
        el.btnLocation.addEventListener('click', startLocation);
    }

    el.map.addEventListener('load', () => {
        if (el.map.src) el.mapFrame.classList.add('is-live');
    });

    /* ------------------------------------------------------------ Kompas */
    let compassStarted = false;
    let compassAttached = false;
    let compassTimer = null;
    let lastHeading = null;

    function cardinal(degrees) {
        const directions = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
        return directions[Math.round(((degrees % 360) + 360) % 360 / 45) % 8];
    }

    function screenAngle() {
        try {
            if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
                return window.screen.orientation.angle;
            }
            if (typeof window.orientation === 'number') {
                const angle = window.orientation;
                return ((angle % 360) + 360) % 360;
            }
        } catch (e) { /* ignore */ }
        return 0;
    }

    let lastScreenAngle = screenAngle();

    function tiltCompensatedHeading(alpha, beta, gamma) {
        const toRad = (deg) => (deg * Math.PI) / 180;
        const a = toRad(alpha);
        const b = toRad(beta);
        const g = toRad(gamma);
        const cA = Math.cos(a), sA = Math.sin(a);
        const cB = Math.cos(b), sB = Math.sin(b);
        const cG = Math.cos(g), sG = Math.sin(g);
        const vx = -cA * sG - sA * sB * cG;
        const vy = -sA * sG + cA * sB * cG;
        // Kasus degenerate (perangkat datar): gunakan rumus sederhana.
        if (Math.abs(vx) < 1e-12 && Math.abs(vy) < 1e-12) {
            return (360 - alpha + 360) % 360;
        }
        let heading = Math.atan2(vx, vy);
        if (heading < 0) heading += 2 * Math.PI;
        return heading * (180 / Math.PI);
    }

    function renderHeading(heading) {
        heading = ((heading % 360) + 360) % 360;
        lastHeading = heading;

        // Batalkan timer "sensor tidak tersedia" setelah pembacaan pertama.
        if (compassTimer) {
            clearTimeout(compassTimer);
            compassTimer = null;
        }

        if (el.compassDial) el.compassDial.style.transform = `rotate(${-heading}deg)`;
        if (el.compassDeg) el.compassDeg.textContent = `${Math.round(heading)}°`;
        if (el.compassDir) el.compassDir.textContent = cardinal(heading);
        if (el.compassStatus) el.compassStatus.textContent = 'Kompas mengikuti arah perangkat Anda.';
        if (el.btnCompass) el.btnCompass.classList.add('hidden');
    }

    function onOrientation(event) {
        let baseHeading = null;

        // iOS Safari menyediakan heading kompas langsung (sudah dikompensasi kemiringan).
        if (typeof event.webkitCompassHeading === 'number' && !Number.isNaN(event.webkitCompassHeading)
            && event.webkitCompassHeading >= 0) {
            baseHeading = event.webkitCompassHeading;
        } else if (typeof event.alpha === 'number' && !Number.isNaN(event.alpha)
            && (event.type === 'deviceorientationabsolute' || event.absolute === true)) {
            // Gunakan perhitungan kompas yang dikompensasi kemiringan bila beta/gamma tersedia.
            if (typeof event.beta === 'number' && !Number.isNaN(event.beta)
                && typeof event.gamma === 'number' && !Number.isNaN(event.gamma)) {
                baseHeading = tiltCompensatedHeading(event.alpha, event.beta, event.gamma);
            } else {
                baseHeading = 360 - event.alpha;
            }
        }

        if (baseHeading === null) return;

        const angle = screenAngle();
        lastScreenAngle = angle;
        renderHeading(baseHeading + angle);
    }

    function handleScreenOrientationChange() {
        setTimeout(() => {
            const newAngle = screenAngle();
            const delta = newAngle - lastScreenAngle;
            lastScreenAngle = newAngle;
            if (lastHeading !== null && delta % 360 !== 0) {
                renderHeading(lastHeading + delta);
            }
        }, 50);
    }

    function compassUnavailable() {
        if (lastHeading !== null) return;
        if (el.compassStatus) {
            el.compassStatus.textContent = 'Sensor kompas tidak tersedia di perangkat ini. Buka di ponsel untuk memakainya.';
        }
    }

    function attachCompass() {
        if (compassAttached) return;
        compassAttached = true;
        window.addEventListener('deviceorientationabsolute', onOrientation, true);
        window.addEventListener('deviceorientation', onOrientation, true);
        window.addEventListener('orientationchange', handleScreenOrientationChange);
        if (window.screen && window.screen.orientation) {
            window.screen.orientation.addEventListener('change', handleScreenOrientationChange);
        }

        if (compassTimer) clearTimeout(compassTimer);
        compassTimer = setTimeout(compassUnavailable, 2500);
    }

    function startCompass() {
        if (compassStarted) return;
        compassStarted = true;

        const DeviceOrientation = window.DeviceOrientationEvent;
        if (!DeviceOrientation) {
            compassUnavailable();
            return;
        }

        if (typeof DeviceOrientation.requestPermission === 'function') {
            if (el.btnCompass) el.btnCompass.classList.remove('hidden');
            if (el.compassStatus) el.compassStatus.textContent = 'Ketuk Aktifkan Kompas untuk memberi izin sensor.';
            return;
        }

        attachCompass();
    }

    if (el.btnCompass) {
        el.btnCompass.addEventListener('click', () => {
            const DeviceOrientation = window.DeviceOrientationEvent;

            if (!DeviceOrientation || typeof DeviceOrientation.requestPermission !== 'function') {
                attachCompass();
                el.btnCompass.classList.add('hidden');
                if (el.compassStatus) el.compassStatus.textContent = 'Mengaktifkan kompas…';
                return;
            }

            DeviceOrientation.requestPermission()
                .then((state) => {
                    if (state === 'granted') {
                        attachCompass();
                        el.btnCompass.classList.add('hidden');
                        if (el.compassStatus) el.compassStatus.textContent = 'Mengaktifkan kompas…';
                    } else if (el.compassStatus) {
                        el.compassStatus.textContent = 'Izin kompas ditolak. Aktifkan akses gerak & orientasi di pengaturan browser.';
                    }
                })
                .catch(() => {
                    if (el.compassStatus) el.compassStatus.textContent = 'Kompas tidak dapat diaktifkan di halaman ini.';
                });
        });
    }

    /* -------------------------------------------- Cuaca & suasana latar */
    const PHASE_LABELS = { pagi: 'Pagi', siang: 'Siang', sore: 'Sore', malam: 'Malam' };
    const WEATHER_CLASSES = ['cerah', 'berawan', 'mendung', 'kabut', 'gerimis', 'hujan', 'badai', 'salju'];
    const WEATHER_TEXT = {
        0: 'Cerah',
        1: 'Cerah berawan',
        2: 'Berawan',
        3: 'Mendung',
        45: 'Kabut',
        48: 'Kabut berembun',
        51: 'Gerimis ringan',
        53: 'Gerimis',
        55: 'Gerimis lebat',
        56: 'Gerimis beku',
        57: 'Gerimis beku lebat',
        61: 'Hujan ringan',
        63: 'Hujan sedang',
        65: 'Hujan lebat',
        66: 'Hujan beku',
        67: 'Hujan beku lebat',
        71: 'Salju ringan',
        73: 'Salju sedang',
        75: 'Salju lebat',
        77: 'Butir salju',
        80: 'Hujan lokal ringan',
        81: 'Hujan lokal sedang',
        82: 'Hujan lokal lebat',
        85: 'Hujan salju ringan',
        86: 'Hujan salju lebat',
        95: 'Badai petir',
        96: 'Badai petir & hujan es',
        99: 'Badai petir & hujan es lebat',
    };

    const WEATHER_ICONS = {
        sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>',
        moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"></path></svg>',
        partly: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="8" r="3"></circle><path d="M8 2v1.5M2 8h1.5M3.8 3.8l1 1M12.2 3.8l-1 1"></path><path d="M17 19H8a4 4 0 1 1 0-8 5 5 0 0 1 9.7 1.3A3.4 3.4 0 0 1 17 19z"></path></svg>',
        cloud: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 19H7a5 5 0 1 1 0-10 6 6 0 0 1 11.6 1.6A4.2 4.2 0 0 1 17.5 19z"></path></svg>',
        rain: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 15H7a5 5 0 1 1 0-10 6 6 0 0 1 11.6 1.6A4.2 4.2 0 0 1 17.5 15z"></path><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"></path></svg>',
        drizzle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 15H7a5 5 0 1 1 0-10 6 6 0 0 1 11.6 1.6A4.2 4.2 0 0 1 17.5 15z"></path><path d="M8 19h.01M12 21h.01M16 19h.01"></path></svg>',
        thunder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18.5 15H8a5 5 0 1 1 0-10 6 6 0 0 1 11.6 1.6A4.2 4.2 0 0 1 18.5 15z"></path><path d="M12 17l-2 3h3l-1 3"></path></svg>',
        snow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17.5 15H7a5 5 0 1 1 0-10 6 6 0 0 1 11.6 1.6A4.2 4.2 0 0 1 17.5 15z"></path><path d="M8 19v2M7 20h2M15 19v2M14 20h2"></path></svg>',
        fog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 8h9M7 12h13M4 16h11M8 20h9"></path></svg>',
    };

    function phaseForHour(hour) {
        if (hour >= 5 && hour < 10) return 'pagi';
        if (hour >= 10 && hour < 15) return 'siang';
        if (hour >= 15 && hour < 18) return 'sore';
        return 'malam';
    }

    let currentPhase = phaseForHour(new Date().getHours());
    let currentWeather = '';

    function applySky(phase, weather) {
        currentPhase = phase;
        if (weather !== undefined) currentWeather = weather;

        const root = document.documentElement;
        ['pagi', 'siang', 'sore', 'malam'].forEach((key) => root.classList.remove(`sky-${key}`));
        root.classList.add(`sky-${phase}`);

        WEATHER_CLASSES.forEach((key) => root.classList.remove(`cuaca-${key}`));
        if (currentWeather) root.classList.add(`cuaca-${currentWeather}`);

        if (el.weatherPhase) el.weatherPhase.textContent = PHASE_LABELS[phase] || '—';
    }

    applySky(currentPhase);

    function weatherGroupFromBmkg(desc, code, rain, cloudCover) {
        const d = String(desc || '').toLowerCase();
        if (d.includes('petir') || d.includes('badai') || d.includes('thunder')) return 'badai';
        if (d.includes('salju') || d.includes('snow')) return 'salju';
        if (d.includes('kabut') || d.includes('fog') || d.includes('asap')) return 'kabut';
        if (d.includes('hujan')) {
            if (d.includes('lebat') || d.includes('deras') || Number(rain) >= 10) return 'hujan';
            if (d.includes('ringan') && Number(rain) < 2) return 'gerimis';
            return 'hujan';
        }
        if (d.includes('gerimis') || d.includes('drizzle')) return 'gerimis';
        // Berawan / mendung berdasarkan tutupan awan
        const cc = Number(cloudCover);
        if (d.includes('mendung') || d.includes('tebal')) return 'mendung';
        if (Number.isFinite(cc)) {
            if (cc >= 85) return 'mendung';
            if (cc >= 40) return 'berawan';
            if (cc < 40 && d.includes('cerah')) return 'cerah';
        }
        if (d.includes('berawan') || d.includes('cloud')) return 'berawan';
        if (d.includes('cerah') || code === 0 || code === 1) return 'cerah';
        return 'berawan';
    }

    function weatherIconKey(group, isDay) {
        if (group === 'cerah') return isDay ? 'sun' : 'moon';
        if (group === 'berawan') return isDay ? 'partly' : 'cloud';
        if (group === 'mendung') return 'cloud';
        if (group === 'kabut') return 'fog';
        if (group === 'gerimis') return 'drizzle';
        if (group === 'hujan') return 'rain';
        if (group === 'badai') return 'thunder';
        if (group === 'salju') return 'snow';
        return 'cloud';
    }

    let weatherAt = 0;
    let weatherPoint = { lat: null, lon: null };
    let weatherPending = false;
    let weatherOffset = null;

    function phaseFromOffset(offsetSeconds) {
        if (offsetSeconds === null || !Number.isFinite(offsetSeconds)) {
            return phaseForHour(new Date().getHours());
        }
        const now = new Date();
        const minutes = now.getUTCHours() * 60 + now.getUTCMinutes() + Math.round(offsetSeconds / 60);
        const hour = Math.floor((((minutes % 1440) + 1440) % 1440) / 60);
        return phaseForHour(hour);
    }

    function renderWeather(payload) {
        const w = (payload && payload.weather) || {};
        const loc = (payload && payload.location) || {};
        const lat = Number(loc.lat);
        const lon = Number(loc.lon);
        const desc = String(w.weather_desc || '');
        const code = Number(w.weather_code);
        const group = weatherGroupFromBmkg(desc, Number.isFinite(code) ? code : 0, w.rain, w.cloud_cover);
        const isDay = w.is_day !== false && w.is_day !== 0 && w.is_day !== '0';

        const localHour = (w.datetime_local && String(w.datetime_local).length >= 13)
            ? parseInt(String(w.datetime_local).slice(11, 13), 10)
            : new Date().getHours();
        const phase = phaseForHour(Number.isFinite(localHour) ? localHour : new Date().getHours());
        weatherOffset = null;
        applySky(phase, group);

        if (el.weatherTemp) {
            const temp = Number(w.temp);
            el.weatherTemp.textContent = Number.isFinite(temp) ? `${Math.round(temp)}°` : '—';
        }
        if (el.weatherDesc) el.weatherDesc.textContent = desc || 'Cuaca setempat';
        if (el.weatherFeels) {
            const feels = Number(w.apparent_temp);
            el.weatherFeels.textContent = Number.isFinite(feels) ? `Terasa ${Math.round(feels)}°C` : 'Terasa —';
        }
        if (el.weatherHumidity) {
            const humidity = Number(w.humidity);
            el.weatherHumidity.textContent = Number.isFinite(humidity) ? `${Math.round(humidity)}%` : '—';
        }
        if (el.weatherWind) {
            const wind = Number(w.wind_speed);
            el.weatherWind.textContent = Number.isFinite(wind) ? `${Math.round(wind)} km/jam` : '—';
        }
        if (el.weatherRain) {
            const rain = Number(w.rain);
            el.weatherRain.textContent = Number.isFinite(rain) ? `${rain.toFixed(1)} mm` : '—';
        }
        if (el.weatherIcon) el.weatherIcon.innerHTML = WEATHER_ICONS[weatherIconKey(group, isDay)];

        /* Strip jam & cuaca di panel beranda */
        if (el.homeStripWeather) {
            const temp = Number(w.temp);
            el.homeStripWeather.textContent = Number.isFinite(temp)
                ? `${Math.round(temp)}°C · ${desc || 'Cuaca setempat'}`
                : (desc || 'Cuaca setempat');
        }
        if (el.homeStripWeatherMeta) {
            const feels = Number(w.apparent_temp);
            const src = payload && payload.source ? payload.source : 'BMKG';
            el.homeStripWeatherMeta.textContent = Number.isFinite(feels)
                ? `Terasa ${Math.round(feels)}°C · Sumber ${src}`
                : `Sumber ${src}`;
        }
        if (el.homeStripWeatherIcon) {
            el.homeStripWeatherIcon.innerHTML = WEATHER_ICONS[weatherIconKey(group, isDay)];
        }
        if (el.weatherStatus) {
            const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
            const src = payload && payload.source ? payload.source : 'BMKG';
            el.weatherStatus.textContent = `Cuaca setempat (${src}) • diperbarui ${time}`;
        }
        // Simpan link BMKG jika elemen ada
        if (el.weatherBmkg) {
            if (payload && payload.bmkg_url) {
                el.weatherBmkg.href = payload.bmkg_url;
                el.weatherBmkg.classList.remove('hidden');
            }
        }
    }

    async function fetchWeather(lat, lon) {
        if (!el.weatherTemp || weatherPending) return;

        const recent = weatherAt && Date.now() - weatherAt < 600000;
        const moved = weatherPoint.lat === null
            || distanceMeters(weatherPoint.lat, weatherPoint.lon, lat, lon) > 2000;
        if (recent && !moved) return;

        weatherPending = true;
        if (el.weatherStatus) el.weatherStatus.textContent = 'Memperbarui cuaca setempat…';

        try {
            const url = `/api/weather.php?lat=${encodeURIComponent(lat.toFixed(4))}&lon=${encodeURIComponent(lon.toFixed(4))}`;
            const res = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'include' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const data = await res.json();
            if (!data || data.ok === false) throw new Error((data && data.error) || 'Gagal');

            renderWeather(data);
            weatherAt = Date.now();
            weatherPoint = { lat, lon };
        } catch (err) {
            if (el.weatherStatus) el.weatherStatus.textContent = 'Cuaca belum dapat diambil. Periksa koneksi lalu tekan Perbarui.';
            if (el.homeStripWeatherMeta) el.homeStripWeatherMeta.textContent = 'Sumber BMKG • belum tersedia';
        } finally {
            weatherPending = false;
        }
    }

    /* Sesuaikan suasana saat pergantian waktu (mis. pagi menjadi siang). */
    setInterval(() => {
        const next = phaseFromOffset(weatherOffset);
        if (next !== currentPhase) applySky(next);
    }, 60000);

    setInterval(() => {
        if (weatherPoint.lat === null) return;
        fetchWeather(weatherPoint.lat, weatherPoint.lon);
    }, 600000);

    /* --------------------------------- Aktifkan saat halaman Beranda tampil */
    const home = document.getElementById('page-home');
    let liveStarted = false;

    function activateLive() {
        if (!home || !home.classList.contains('active') || liveStarted) return;
        liveStarted = true;
        startLocation();
        startCompass();
    }

    if (home) {
        new MutationObserver(activateLive).observe(home, { attributes: true, attributeFilter: ['class'] });
        activateLive();
    }
})(window);
