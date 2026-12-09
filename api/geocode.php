<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';

/**
 * Reverse geocoding lokasi latihan.
 *
 * Prioritas:
 * 1) Google Geocoding API (nama tempat persis seperti di Google Maps) bila kunci tersedia.
 *    Kunci dibaca dari env ARCHERY_GOOGLE_MAPS_KEY / GOOGLE_MAPS_API_KEY
 *    atau config/maps.local.php: return ['api_key' => '...'];
 * 2) Nominatim/OpenStreetMap sebagai cadangan agar fitur tetap berjalan tanpa kunci.
 *
 * Hasil diberi cache per grid ±11 m agar label stabil dan tidak membanjiri penyedia.
 */

requireMethod(['GET']);

$lat = isset($_GET['lat']) ? (float) $_GET['lat'] : null;
$lon = isset($_GET['lon']) ? (float) $_GET['lon'] : null;

if ($lat === null || $lon === null) {
    jsonError('Parameter lat dan lon wajib diisi.', 422);
}
if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
    jsonError('Koordinat tidak valid.', 422);
}

function googleMapsKey(): string
{
    $key = trim((string) (getenv('ARCHERY_GOOGLE_MAPS_KEY') ?: getenv('GOOGLE_MAPS_API_KEY') ?: ''));
    if ($key !== '') {
        return $key;
    }
    $file = dirname(__DIR__) . '/config/maps.local.php';
    if (is_file($file)) {
        $cfg = require $file;
        if (is_array($cfg) && !empty($cfg['api_key'])) {
            return trim((string) $cfg['api_key']);
        }
    }
    return '';
}

function httpJson(string $url, int $timeout = 10): ?array
{
    $ch = curl_init($url);
    if ($ch === false) {
        return null;
    }
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => 6,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_HTTPHEADER => [
            'Accept: application/json',
            'Accept-Language: id-ID,id;q=0.9,en;q=0.6',
            'User-Agent: ArrowScore/1.0 (aplikasi skoring panahan lokal)',
        ],
    ]);
    $raw = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($raw === false || $code < 200 || $code >= 300) {
        return null;
    }
    $decoded = json_decode((string) $raw, true);
    return is_array($decoded) ? $decoded : null;
}

function uniqueParts(array $parts): array
{
    $clean = [];
    foreach ($parts as $part) {
        $part = trim((string) $part);
        if ($part !== '' && !in_array($part, $clean, true)) {
            $clean[] = $part;
        }
    }
    return $clean;
}

function trimCountry(string $address): string
{
    return trim((string) preg_replace('/,\s*Indonesia\s*$/iu', '', $address));
}

function googleReverse(float $lat, float $lon, string $key): ?array
{
    $url = 'https://maps.googleapis.com/maps/api/geocode/json?' . http_build_query([
        'latlng' => sprintf('%.7F,%.7F', $lat, $lon),
        'key' => $key,
        'language' => 'id',
        'region' => 'id',
    ]);
    $data = httpJson($url);
    if (!is_array($data) || ($data['status'] ?? '') !== 'OK' || empty($data['results'][0])) {
        return null;
    }

    $result = $data['results'][0];
    $comp = [];
    foreach (($result['address_components'] ?? []) as $component) {
        foreach (($component['types'] ?? []) as $type) {
            if (!isset($comp[$type])) {
                $comp[$type] = (string) ($component['long_name'] ?? '');
            }
        }
    }

    $street = trim(implode(' ', array_filter([
        $comp['route'] ?? ($comp['premise'] ?? ($comp['point_of_interest'] ?? '')),
        $comp['street_number'] ?? '',
    ])));
    $area = $comp['sublocality_level_1'] ?? ($comp['sublocality'] ?? ($comp['neighborhood'] ?? ''));
    $district = $comp['administrative_area_level_3'] ?? ($comp['administrative_area_level_4'] ?? '');
    $regency = $comp['administrative_area_level_2'] ?? ($comp['locality'] ?? '');
    $state = $comp['administrative_area_level_1'] ?? '';
    $postcode = $comp['postal_code'] ?? '';

    $label = implode(', ', uniqueParts([$street, $area ?: $district, $area ? $district : '']));
    if ($label === '') {
        $label = trimCountry((string) ($result['formatted_address'] ?? ''));
    }
    $region = implode(', ', uniqueParts([$regency, $state]));
    if ($postcode !== '') {
        $region = trim($region . ' ' . $postcode);
    }

    return [
        'source' => 'Google Maps',
        'label' => $label,
        'region' => $region,
        'full' => trimCountry((string) ($result['formatted_address'] ?? $label)),
    ];
}

function osmReverse(float $lat, float $lon): ?array
{
    $streetUrl = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2'
        . '&lat=' . rawurlencode(sprintf('%.7F', $lat))
        . '&lon=' . rawurlencode(sprintf('%.7F', $lon))
        . '&zoom=18&addressdetails=1&accept-language=id';
    $streetData = httpJson($streetUrl);
    if (!is_array($streetData)) {
        return null;
    }

    // Kecamatan (district) diambil dari zoom lebih rendah; nama saja, kode pos tetap dari zoom 18.
    usleep(1100000);
    $districtUrl = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2'
        . '&lat=' . rawurlencode(sprintf('%.7F', $lat))
        . '&lon=' . rawurlencode(sprintf('%.7F', $lon))
        . '&zoom=12&addressdetails=1&accept-language=id';
    $districtData = httpJson($districtUrl);

    $a = is_array($streetData['address'] ?? null) ? $streetData['address'] : [];
    $road = [($a['road'] ?? ($a['residential'] ?? ($a['pedestrian'] ?? ($a['footway'] ?? ($a['path'] ?? ''))))), $a['house_number'] ?? ''];
    $street = trim(implode(' No. ', array_filter($road)));
    $area = $a['village'] ?? ($a['suburb'] ?? ($a['neighbourhood'] ?? ($a['hamlet'] ?? ($a['quarter'] ?? ''))));
    $district = $a['city_district'] ?? ($a['district'] ?? '');
    if ($district === '' && is_array($districtData['address'] ?? null)) {
        $da = $districtData['address'];
        $district = $da['town'] ?? ($da['city'] ?? ($da['municipality'] ?? ($da['county'] ?? '')));
    }
    $regency = $a['city'] ?? ($a['town'] ?? ($a['municipality'] ?? ($a['county'] ?? '')));
    $state = $a['state'] ?? '';
    $postcode = $a['postcode'] ?? '';

    $label = implode(', ', uniqueParts([$street, $area, $district]));
    if ($label === '') {
        $label = trimCountry((string) ($streetData['display_name'] ?? ''));
    }
    $region = implode(', ', uniqueParts([$regency, $state]));
    if ($postcode !== '') {
        $region = trim($region . ' ' . $postcode);
    }
    $full = trimCountry((string) ($streetData['display_name'] ?? $label));
    if ($full === '') {
        return null;
    }

    return [
        'source' => 'OpenStreetMap',
        'label' => $label,
        'region' => $region,
        'full' => $full,
    ];
}

$key = googleMapsKey();
$cacheDir = dirname(__DIR__) . '/storage/cache/geocode';
$cacheFile = $cacheDir . '/' . ($key !== '' ? 'g' : 'o')
    . '-' . number_format($lat, 4, '.', '') . '_' . number_format($lon, 4, '.', '') . '.json';

$forceRefresh = !empty($_GET['refresh']);

if (!$forceRefresh && is_file($cacheFile) && (time() - (int) filemtime($cacheFile)) < 21600) {
    $cached = json_decode((string) file_get_contents($cacheFile), true);
    if (is_array($cached) && !empty($cached['label'])) {
        $cached['cached'] = true;
        jsonResponse(['ok' => true] + $cached);
    }
}

$place = $key !== '' ? googleReverse($lat, $lon, $key) : null;
if ($place === null) {
    $place = osmReverse($lat, $lon);
}
if ($place === null) {
    jsonError('Alamat untuk titik ini tidak dapat diambil.', 502);
}

$payload = [
    'source' => $place['source'],
    'label' => $place['label'],
    'region' => $place['region'],
    'full' => $place['full'],
    'lat' => $lat,
    'lon' => $lon,
];

if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}
if (is_dir($cacheDir)) {
    @file_put_contents($cacheFile, json_encode($payload, JSON_UNESCAPED_UNICODE));
}

jsonResponse(['ok' => true] + $payload);
