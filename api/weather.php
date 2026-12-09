<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

$method = requireMethod(['GET']);

$lat = isset($_GET['lat']) ? (float) $_GET['lat'] : null;
$lon = isset($_GET['lon']) ? (float) $_GET['lon'] : null;
$adm4 = isset($_GET['adm4']) ? trim((string) $_GET['adm4']) : '';

if ($lat === null || $lon === null) {
    jsonError('Parameter lat dan lon wajib diisi.', 422);
}
if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
    jsonError('Koordinat tidak valid.', 422);
}

$BMKG_REFERER = 'https://cuaca.bmkg.go.id/';
$BMKG_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

function bmkgFetch(string $url, string $referer, string $ua): ?array
{
    $ch = curl_init($url);
    if ($ch === false) {
        return null;
    }
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_HTTPHEADER => [
            'Accept: application/json, text/plain, */*',
            'Accept-Language: id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
            'Referer: ' . $referer,
            'Origin: https://cuaca.bmkg.go.id',
            'User-Agent: ' . $ua,
        ],
    ]);
    $raw = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($raw === false || $code < 200 || $code >= 300) {
        return null;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : null;
}

// 1) Reverse geocode lat/lon -> wilayah adm4 (BMKG)
if ($adm4 === '') {
    $coordUrl = 'https://cuaca.bmkg.go.id/api/df/v1/adm/coord?lat=' . rawurlencode((string) $lat)
        . '&lon=' . rawurlencode((string) $lon);
    $coord = bmkgFetch($coordUrl, $BMKG_REFERER, $BMKG_UA);
    if (is_array($coord) && !empty($coord['adm4'])) {
        $adm4 = (string) $coord['adm4'];
    } else {
        // Fallback: try Open-Meteo (still provides weather, but labeled as fallback)
        $omUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' . rawurlencode((string) $lat)
            . '&longitude=' . rawurlencode((string) $lon)
            . '&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,is_day'
            . '&timezone=auto';
        $om = bmkgFetch($omUrl, 'https://open-meteo.com/', $BMKG_UA);
        if (is_array($om) && isset($om['current'])) {
            $c = $om['current'];
            $desc = omWeatherDesc((int) ($c['weather_code'] ?? 0));
            jsonResponse([
                'ok' => true,
                'source' => 'Open-Meteo (fallback)',
                'location' => [
                    'adm4' => '',
                    'desa' => '',
                    'kecamatan' => '',
                    'kotkab' => '',
                    'provinsi' => '',
                    'lat' => $lat,
                    'lon' => $lon,
                ],
                'weather' => [
                    'datetime_local' => (string) ($c['time'] ?? ''),
                    'datetime_utc' => (string) ($c['time'] ?? ''),
                    'temp' => $c['temperature_2m'] ?? null,
                    'humidity' => $c['relative_humidity_2m'] ?? null,
                    'apparent_temp' => $c['apparent_temperature'] ?? null,
                    'wind_speed' => $c['wind_speed_10m'] ?? null,
                    'wind_dir' => omWindDir((int) ($c['wind_direction_10m'] ?? 0)),
                    'weather_desc' => $desc,
                    'weather_desc_en' => $desc,
                    'weather_code' => (int) ($c['weather_code'] ?? 0),
                    'rain' => $c['rain'] ?? ($c['precipitation'] ?? 0),
                    'cloud_cover' => $c['cloud_cover'] ?? null,
                    'is_day' => !empty($c['is_day']),
                    'visibility' => null,
                ],
                'bmkg_url' => '',
            ]);
        }
        jsonError('Gagal menentukan wilayah BMKG untuk lokasi ini.', 502);
    }
    $locationMeta = $coord;
} else {
    $locationMeta = ['adm4' => $adm4];
}

// 2) Fetch BMKG forecast for adm4
$forecastUrl = 'https://api.bmkg.go.id/publik/prakiraan-cuaca?adm4=' . rawurlencode($adm4);
$forecast = bmkgFetch($forecastUrl, $BMKG_REFERER, $BMKG_UA);
if (!is_array($forecast) || empty($forecast['data'][0]['cuaca'])) {
    jsonError('Gagal mengambil data cuaca BMKG.', 502);
}

$loc = $forecast['lokasi'] ?? ($locationMeta ?? []);
$cuacaGroups = $forecast['data'][0]['cuaca'] ?? [];
// cuaca is array of arrays (per day). Flatten.
$slots = [];
foreach ($cuacaGroups as $group) {
    if (is_array($group)) {
        foreach ($group as $slot) {
            if (is_array($slot)) {
                $slots[] = $slot;
            }
        }
    }
}
if ($slots === []) {
    jsonError('Data cuaca BMKG kosong.', 502);
}

// Pick slot closest to now (by local_datetime)
$nowTs = time();
$best = null;
$bestDiff = null;
foreach ($slots as $slot) {
    $ld = (string) ($slot['local_datetime'] ?? '');
    $ts = strtotime($ld);
    if ($ts === false) {
        continue;
    }
    $diff = abs($ts - $nowTs);
    if ($bestDiff === null || $diff < $bestDiff) {
        $bestDiff = $diff;
        $best = $slot;
    }
}
if ($best === null) {
    $best = $slots[0];
}

$localDt = (string) ($best['local_datetime'] ?? '');
$hour = (int) date('G', strtotime($localDt) ?: $nowTs);
$isDay = $hour >= 6 && $hour < 18;

$weatherDesc = (string) ($best['weather_desc'] ?? '');
$weatherDescEn = (string) ($best['weather_desc_en'] ?? $weatherDesc);
$rain = $best['tp'] ?? 0;
if (!is_numeric($rain)) {
    $rain = 0;
}

$icon = (string) ($best['image'] ?? '');
if ($icon !== '' && !preg_match('#^https?://#i', $icon)) {
    $icon = 'https://api-apps.bmkg.go.id/' . ltrim($icon, '/');
}

jsonResponse([
    'ok' => true,
    'source' => 'BMKG',
    'location' => [
        'adm4' => (string) ($loc['adm4'] ?? $adm4),
        'desa' => (string) ($loc['desa'] ?? ''),
        'kecamatan' => (string) ($loc['kecamatan'] ?? ''),
        'kotkab' => (string) ($loc['kotkab'] ?? ''),
        'provinsi' => (string) ($loc['provinsi'] ?? ''),
        'lat' => (float) ($loc['lat'] ?? $lat),
        'lon' => (float) ($loc['lon'] ?? $lon),
    ],
    'weather' => [
        'datetime_local' => $localDt,
        'datetime_utc' => (string) ($best['utc_datetime'] ?? $best['datetime'] ?? ''),
        'temp' => $best['t'] ?? null,
        'humidity' => $best['hu'] ?? null,
        'apparent_temp' => null,
        'wind_speed' => $best['ws'] ?? null,
        'wind_dir' => (string) ($best['wd'] ?? ''),
        'wind_dir_to' => (string) ($best['wd_to'] ?? ''),
        'weather_desc' => $weatherDesc,
        'weather_desc_en' => $weatherDescEn,
        'weather_code' => (int) ($best['weather'] ?? 0),
        'rain' => (float) $rain,
        'cloud_cover' => $best['tcc'] ?? null,
        'visibility' => $best['vs_text'] ?? null,
        'is_day' => $isDay,
        'icon' => $icon,
    ],
    'bmkg_url' => 'https://www.bmkg.go.id/cuaca/prakiraan-cuaca.bmkg?AreaID=' . rawurlencode($adm4) . '&Prov=',
]);

function omWeatherDesc(int $code): string
{
    $map = [
        0 => 'Cerah', 1 => 'Cerah Berawan', 2 => 'Berawan', 3 => 'Berawan Tebal',
        45 => 'Kabut', 48 => 'Kabut', 51 => 'Gerimis Ringan', 53 => 'Gerimis',
        55 => 'Gerimis Lebat', 61 => 'Hujan Ringan', 63 => 'Hujan', 65 => 'Hujan Lebat',
        71 => 'Salju Ringan', 73 => 'Salju', 75 => 'Salju Lebat', 80 => 'Hujan Lokal',
        81 => 'Hujan', 82 => 'Hujan Lebat', 95 => 'Badai Petir', 96 => 'Badai Petir',
        99 => 'Badai Petir',
    ];
    return $map[$code] ?? 'Berawan';
}

function omWindDir(int $deg): string
{
    $dirs = ['U', 'TL', 'T', 'TG', 'S', 'BD', 'B', 'BL'];
    $idx = (int) round($deg / 45) % 8;
    return $dirs[$idx] ?? '';
}
