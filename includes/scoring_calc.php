<?php
declare(strict_types=1);

/**
 * Modul validasi dan perhitungan skor panahan (12 Rambahan x 6 Anak Panah = 72 Panah).
 * Dipisahkan dari tampilan untuk menjamin akurasi dan konsistensi server-side.
 */

const ARCHERY_RAMBAHAN_COUNT = 12;
const ARCHERY_ARROWS_PER_RAMBAHAN = 6;

/**
 * Mengambil pengaturan aplikasi dari database dengan fallback default yang aman.
 *
 * @return array<string, mixed>
 */
function getAppSettings(PDO $pdo, int $userId): array
{
    $defaults = [
        'club_name' => 'Archery Club Indonesia',
        'default_distance' => '18m',
        'min_score' => 0,
        'max_score' => 10,
        'allow_x' => true,
        'x_value' => 10,
        'allow_m' => true,
        'quick_keypad' => 'auto',
        'confirm_reset' => true,
        'auto_save_draft' => true,
    ];

    // app_settings = nilai bawaan bersama; user_settings milik akun menimpanya.
    $rows = $pdo->query('SELECT setting_key, setting_value FROM app_settings')->fetchAll();
    $own = $pdo->prepare('SELECT setting_key, setting_value FROM user_settings WHERE user_id = :uid');
    $own->execute([':uid' => $userId]);

    foreach (array_merge($rows, $own->fetchAll()) as $row) {
        $key = (string) $row['setting_key'];
        $val = (string) $row['setting_value'];
        switch ($key) {
            case 'min_score':
            case 'max_score':
            case 'x_value':
                $defaults[$key] = (int) $val;
                break;
            case 'allow_x':
            case 'allow_m':
            case 'confirm_reset':
            case 'auto_save_draft':
                $defaults[$key] = $val === '1' || strtolower($val) === 'true';
                break;
            case 'club_name':
            case 'default_distance':
            case 'quick_keypad':
                $defaults[$key] = $val;
                break;
        }
    }

    return $defaults;
}

/**
 * Memvalidasi satu nilai anak panah sesuai aturan skor aktif.
 * Nilai kosong dianggap belum diisi (null), nilai '0' dihitung valid sebagai 0.
 *
 * @param mixed $input
 * @param array<string, mixed> $rules
 * @return array{valid: bool, empty: bool, raw: ?string, numeric: ?int, is_x: bool, error: ?string}
 */
function parseArrowInput($input, array $rules): array
{
    if ($input === null) {
        return ['valid' => true, 'empty' => true, 'raw' => null, 'numeric' => null, 'is_x' => false, 'error' => null];
    }

    $trimmed = strtoupper(trim((string) $input));
    if ($trimmed === '') {
        return ['valid' => true, 'empty' => true, 'raw' => null, 'numeric' => null, 'is_x' => false, 'error' => null];
    }

    $allowX = !empty($rules['allow_x']);
    $allowM = !empty($rules['allow_m']);
    $xValue = (int) ($rules['x_value'] ?? 10);
    $minScore = (int) ($rules['min_score'] ?? 0);
    $maxScore = (int) ($rules['max_score'] ?? 10);

    if ($trimmed === 'X') {
        if (!$allowX) {
            return ['valid' => false, 'empty' => false, 'raw' => $trimmed, 'numeric' => null, 'is_x' => false, 'error' => 'Nilai X tidak diizinkan oleh aturan skor saat ini.'];
        }
        return ['valid' => true, 'empty' => false, 'raw' => 'X', 'numeric' => $xValue, 'is_x' => true, 'error' => null];
    }

    if ($trimmed === 'M') {
        if (!$allowM) {
            return ['valid' => false, 'empty' => false, 'raw' => $trimmed, 'numeric' => null, 'is_x' => false, 'error' => 'Nilai M tidak diizinkan oleh aturan skor saat ini.'];
        }
        if ($minScore > 0) {
            return ['valid' => false, 'empty' => false, 'raw' => $trimmed, 'numeric' => null, 'is_x' => false, 'error' => 'Nilai M (0) berada di bawah batas minimum skor.'];
        }
        return ['valid' => true, 'empty' => false, 'raw' => 'M', 'numeric' => 0, 'is_x' => false, 'error' => null];
    }

    if (!preg_match('/^-?\d+$/', $trimmed)) {
        return ['valid' => false, 'empty' => false, 'raw' => $trimmed, 'numeric' => null, 'is_x' => false, 'error' => "Skor '$trimmed' tidak valid."];
    }

    $num = (int) $trimmed;
    if ($num < $minScore || $num > $maxScore) {
        return ['valid' => false, 'empty' => false, 'raw' => $trimmed, 'numeric' => null, 'is_x' => false, 'error' => "Skor $num harus berada di rentang $minScore sampai $maxScore."];
    }

    return ['valid' => true, 'empty' => false, 'raw' => (string) $num, 'numeric' => $num, 'is_x' => false, 'error' => null];
}

/**
 * Menghitung seluruh total rambahan (12), subtotal 2 rambahan (6), subtotal 4 rambahan (3), dan total skor.
 *
 * @param array<int, array<int, mixed>> $matrix 12 baris x 6 kolom
 * @param array<string, mixed> $rules
 * @return array{
 *     valid: bool,
 *     errors: array<int, string>,
 *     arrows: array<int, array<int, array{raw: ?string, numeric: ?int, is_x: bool}>>,
 *     rambahan_totals: array<int, array{rambahan_no: int, total: ?int, filled_count: int, x_count: int}>,
 *     subtotals_2: array<int, ?int>,
 *     subtotals_4: array<int, ?int>,
 *     total_score: int,
 *     filled_arrows: int,
 *     x_count: int
 * }
 */
function calculateArcherySession(array $matrix, array $rules): array
{
    $errors = [];
    $arrows = [];
    $rambahanTotals = [];
    $totalScore = 0;
    $filledArrows = 0;
    $totalX = 0;

    for ($r = 0; $r < ARCHERY_RAMBAHAN_COUNT; $r++) {
        $rowInput = isset($matrix[$r]) && is_array($matrix[$r]) ? array_values($matrix[$r]) : [];
        $rowArrows = [];
        $rowSum = 0;
        $rowFilled = 0;
        $rowX = 0;

        for ($a = 0; $a < ARCHERY_ARROWS_PER_RAMBAHAN; $a++) {
            $cellVal = $rowInput[$a] ?? null;
            $parsed = parseArrowInput($cellVal, $rules);

            if (!$parsed['valid']) {
                $errors[] = sprintf('Rambahan %d Arrow %d: %s', $r + 1, $a + 1, $parsed['error']);
            }

            $rowArrows[] = [
                'raw' => $parsed['raw'],
                'numeric' => $parsed['numeric'],
                'is_x' => $parsed['is_x'],
            ];

            if (!$parsed['empty'] && $parsed['valid'] && $parsed['numeric'] !== null) {
                $rowSum += $parsed['numeric'];
                $rowFilled++;
                if ($parsed['is_x']) {
                    $rowX++;
                }
            }
        }

        $arrows[] = $rowArrows;
        $rambahanTotals[] = [
            'rambahan_no' => $r + 1,
            'total' => $rowFilled > 0 ? $rowSum : null,
            'filled_count' => $rowFilled,
            'x_count' => $rowX,
        ];

        $totalScore += $rowSum;
        $filledArrows += $rowFilled;
        $totalX += $rowX;
    }

    // 6 kelompok masing-masing 2 rambahan: (1-2), (3-4), (5-6), (7-8), (9-10), (11-12)
    $subtotals2 = [];
    for ($i = 0; $i < ARCHERY_RAMBAHAN_COUNT; $i += 2) {
        $t1 = $rambahanTotals[$i]['total'];
        $t2 = $rambahanTotals[$i + 1]['total'];
        if ($t1 === null && $t2 === null) {
            $subtotals2[] = null;
        } else {
            $subtotals2[] = ($t1 ?? 0) + ($t2 ?? 0);
        }
    }

    // 3 kelompok masing-masing 4 rambahan: (1-4), (5-8), (9-12)
    $subtotals4 = [];
    for ($i = 0; $i < ARCHERY_RAMBAHAN_COUNT; $i += 4) {
        $hasValue = false;
        $groupSum = 0;
        for ($j = 0; $j < 4; $j++) {
            $t = $rambahanTotals[$i + $j]['total'];
            if ($t !== null) {
                $hasValue = true;
                $groupSum += $t;
            }
        }
        $subtotals4[] = $hasValue ? $groupSum : null;
    }

    return [
        'valid' => count($errors) === 0,
        'errors' => $errors,
        'arrows' => $arrows,
        'rambahan_totals' => $rambahanTotals,
        'subtotals_2' => $subtotals2,
        'subtotals_4' => $subtotals4,
        'total_score' => $totalScore,
        'filled_arrows' => $filledArrows,
        'x_count' => $totalX,
    ];
}
