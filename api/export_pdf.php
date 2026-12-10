<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
require_once dirname(__DIR__) . '/includes/auth_helper.php';
require_once dirname(__DIR__) . '/includes/session_repository.php';

/**
 * Generator PDF 1.4 Murni PHP untuk ARCHERY SCORING.
 * Menghasilkan dokumen A4 dengan struktur tabel utama yang identik:
 * RAMBAHAN | ARROW 1-6 | JUMLAH (12 kotak, 6 kotak rowspan=2, 3 kotak rowspan=4) | TOTAL SCORE | CATATAN & PELATIH.
 */
final class SimpleArcheryPdf
{
    private float $pageW = 595.28; // A4 Portrait points
    private float $pageH = 841.89;
    private string $stream = '';

    private function y(float $top): float
    {
        return $this->pageH - $top;
    }

    private function esc(string $text): string
    {
        // Normalisasi karakter non-ASCII ke representasi aman untuk font Helvetica PDF standar
        $clean = iconv('UTF-8', 'ISO-8859-1//TRANSLIT//IGNORE', $text);
        if ($clean === false) {
            $clean = preg_replace('/[^\x20-\x7E]/', ' ', $text) ?? '';
        }
        return str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $clean);
    }

    // Lebar huruf Helvetica per 1000 unit, A-Z berurutan. Perkiraan rata-rata
    // membuat judul kolom meleset ke kanan lalu tertutup kotak berikutnya.
    private const CAPS_REGULAR = [667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611];
    private const CAPS_BOLD = [722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611];

    private function textWidth(string $text, float $fontSize, bool $bold): float
    {
        $caps = $bold ? self::CAPS_BOLD : self::CAPS_REGULAR;
        $units = 0;
        foreach (str_split($text) as $ch) {
            if ($ch >= 'A' && $ch <= 'Z') {
                $units += $caps[ord($ch) - ord('A')];
            } elseif ($ch === ' ') {
                $units += 278;
            } elseif ($ch === '-' || $ch === ':') {
                $units += 333;
            } else {
                // Angka tepat 556; huruf kecil didekati.
                $units += $bold && !ctype_digit($ch) ? 611 : 556;
            }
        }
        return $units * $fontSize / 1000.0;
    }

    public function setFillRgb(float $r, float $g, float $b): void
    {
        $this->stream .= sprintf("%.3F %.3F %.3F rg\n", $r, $g, $b);
    }

    public function setStrokeRgb(float $r, float $g, float $b): void
    {
        $this->stream .= sprintf("%.3F %.3F %.3F RG\n", $r, $g, $b);
    }

    public function drawRect(float $x, float $top, float $w, float $h, bool $fill = false, bool $stroke = true, float $lineWidth = 0.6): void
    {
        $yBottom = $this->y($top + $h);
        $op = ($fill && $stroke) ? 'B' : ($fill ? 'f' : 'S');
        $this->stream .= sprintf("%.2F w\n%.2F %.2F %.2F %.2F re\n%s\n", $lineWidth, $x, $yBottom, $w, $h, $op);
    }

    public function drawText(string $text, float $x, float $topBaseline, float $size = 10.0, bool $bold = false, float $r = 0.08, float $g = 0.11, float $b = 0.16): void
    {
        $font = $bold ? '/F2' : '/F1';
        $this->setFillRgb($r, $g, $b);
        $this->stream .= sprintf(
            "BT\n%s %.2F Tf\n1 0 0 1 %.2F %.2F Tm\n(%s) Tj\nET\n",
            $font,
            $size,
            $x,
            $this->y($topBaseline),
            $this->esc($text)
        );
    }

    public function drawCenteredText(string $text, float $boxX, float $boxTop, float $boxW, float $boxH, float $size = 10.0, bool $bold = false, float $r = 0.08, float $g = 0.11, float $b = 0.16): void
    {
        $clean = iconv('UTF-8', 'ISO-8859-1//TRANSLIT//IGNORE', $text) ?: $text;
        $tw = $this->textWidth($clean, $size, $bold);
        $tx = $boxX + max(2.0, ($boxW - $tw) / 2.0);
        $baselineTop = $boxTop + ($boxH / 2.0) + ($size * 0.34);
        $this->drawText($text, $tx, $baselineTop, $size, $bold, $r, $g, $b);
    }

    public function wrapText(string $text, float $maxWidth, float $fontSize): array
    {
        $paragraphs = preg_split("/\r\n|\n|\r/", trim($text)) ?: [''];
        $lines = [];
        $maxChars = max(12, (int) floor($maxWidth / ($fontSize * 0.48)));

        foreach ($paragraphs as $para) {
            $para = trim($para);
            if ($para === '') {
                $lines[] = '';
                continue;
            }
            $wrapped = wordwrap($para, $maxChars, "\n", true);
            foreach (explode("\n", $wrapped) as $line) {
                $lines[] = $line;
            }
        }
        return $lines;
    }

    public function output(string $filename): void
    {
        $objects = [];
        $objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
        $objects[2] = "<< /Type /Pages /Kids [3 0 R] /Count 1 >>";
        $objects[3] = sprintf(
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.2F %.2F] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>",
            $this->pageW,
            $this->pageH
        );
        $objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
        $objects[5] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
        $objects[6] = sprintf("<< /Length %d >>\nstream\n%s\nendstream", strlen($this->stream), $this->stream);

        $pdf = "%PDF-1.4\n";
        $offsets = [0];
        foreach ($objects as $num => $body) {
            $offsets[$num] = strlen($pdf);
            $pdf .= $num . " 0 obj\n" . $body . "\nendobj\n";
        }
        $xrefPos = strlen($pdf);
        $pdf .= "xref\n0 " . (count($objects) + 1) . "\n";
        $pdf .= "0000000000 65535 f \n";
        foreach ($objects as $num => $_) {
            $pdf .= sprintf("%010d 00000 n \n", $offsets[$num]);
        }
        $pdf .= "trailer\n<< /Size " . (count($objects) + 1) . " /Root 1 0 R >>\n";
        $pdf .= "startxref\n" . $xrefPos . "\n%%EOF";

        header('Content-Type: application/pdf');
        header('Content-Disposition: attachment; filename="' . $filename . '"');
        header('Content-Length: ' . strlen($pdf));
        header('Cache-Control: no-store');
        echo $pdf;
        exit;
    }
}

$method = requireMethod(['GET', 'POST']);
$pdo = Database::getConnection();
$userId = requireUserId($pdo);
$settings = getAppSettings($pdo, $userId);

try {
    $session = null;
    if ($method === 'GET') {
        $id = (int) ($_GET['id'] ?? 0);
        if ($id <= 0) {
            jsonError('ID sesi latihan wajib disertakan.', 400);
        }
        $session = fetchSessionDetail($pdo, $id, $userId);
        if ($session === null) {
            jsonError('Sesi latihan tidak ditemukan.', 404);
        }
    } else {
        $body = readJsonBody();
        $arrowsInput = isset($body['arrows']) && is_array($body['arrows']) ? $body['arrows'] : [];
        $calc = calculateArcherySession($arrowsInput, $settings);
        if (!$calc['valid']) {
            jsonError('Terdapat input skor yang tidak valid untuk dicetak ke PDF.', 422, $calc['errors']);
        }
        $rawMatrix = [];
        for ($r = 0; $r < 12; $r++) {
            $row = [];
            for ($a = 0; $a < 6; $a++) {
                $row[] = $calc['arrows'][$r][$a]['raw'] ?? '';
            }
            $rawMatrix[] = $row;
        }
        $session = [
            'athlete_name' => trim((string) ($body['athlete_name'] ?? '')) ?: '-',
            'session_date' => trim((string) ($body['session_date'] ?? date('Y-m-d'))),
            'coach_name' => trim((string) ($body['coach_name'] ?? '')) ?: '-',
            'distance' => trim((string) ($body['distance'] ?? ($settings['default_distance'] ?? '18m'))),
            'notes' => trim((string) ($body['notes'] ?? '')),
            'total_score' => $calc['total_score'],
            'filled_arrows' => $calc['filled_arrows'],
            'x_count' => $calc['x_count'],
            'arrows' => $rawMatrix,
            'rambahan_totals' => $calc['rambahan_totals'],
            'subtotals_2' => $calc['subtotals_2'],
            'subtotals_4' => $calc['subtotals_4'],
        ];
    }

    $pdf = new SimpleArcheryPdf();
    $x0 = 36.0;
    $wTotal = 523.28;

    // 1. Header Banner (gelap minimalis + aksen hijau)
    $pdf->setFillRgb(0.067, 0.094, 0.153); // #111827
    $pdf->setStrokeRgb(0.067, 0.094, 0.153);
    $pdf->drawRect($x0, 26, $wTotal, 42, true, false);
    $pdf->setFillRgb(0.086, 0.639, 0.290); // #16a34a
    $pdf->drawRect($x0, 64, $wTotal, 4, true, false);

    $pdf->drawText('ARCHERY SCORING', $x0 + 14, 44, 15, true, 1.0, 1.0, 1.0);
    $pdf->drawText(
        (string) ($settings['club_name'] ?? 'Archery Club Indonesia') . '  |  Lembar Skoring Latihan (12 Rambahan x 6 Panah)',
        $x0 + 14,
        57,
        8.5,
        false,
        0.82,
        0.87,
        0.92
    );

    // Total badge di kanan header
    $pdf->setFillRgb(0.114, 0.306, 0.847); // #1d4ed8 biru
    $pdf->drawRect($x0 + $wTotal - 114, 32, 102, 28, true, false);
    $pdf->drawCenteredText('TOTAL: ' . $session['total_score'], $x0 + $wTotal - 114, 32, 102, 28, 12, true, 1.0, 1.0, 1.0);

    // 2. Info Sesi Latihan
    $metaTop = 76.0;
    $metaH = 44.0;
    $pdf->setFillRgb(0.973, 0.980, 0.988);
    $pdf->setStrokeRgb(0.796, 0.835, 0.882);
    $pdf->drawRect($x0, $metaTop, $wTotal, $metaH, true, true, 0.6);

    $pdf->drawText('Nama Atlet   : ' . ($session['athlete_name'] ?: '-'), $x0 + 10, $metaTop + 16, 9.5, true);
    $pdf->drawText('Pelatih      : ' . (($session['coach_name'] ?? '') !== '' ? $session['coach_name'] : '-'), $x0 + 10, $metaTop + 32, 9.5, false);
    $pdf->drawText('Tanggal      : ' . ($session['session_date'] ?: '-'), $x0 + 275, $metaTop + 16, 9.5, true);
    $pdf->drawText('Jarak / Panah: ' . (($session['distance'] ?? '-') ?: '-') . '  (' . $session['filled_arrows'] . '/72 panah, X: ' . $session['x_count'] . ')', $x0 + 275, $metaTop + 32, 9.5, false);

    // 3. Tabel Skoring Utama (10 Kolom Terpadu: RAMBAHAN | ARROW 1-6 | JUMLAH 1, 2, 4)
    $tTop = 130.0;
    $wRmb = 62.0;
    $wArr = 45.0;
    $wJ1 = 63.0;
    $wJ2 = 63.0;
    $wJ4 = 64.28; // total = 62 + 270 + 63 + 63 + 64.28 = 522.28? Wait: 62 + 270 + 63 + 63 + 65.28 = 523.28!
    $wJ4 = $wTotal - ($wRmb + ($wArr * 6) + $wJ1 + $wJ2);

    $hHead1 = 20.0;
    $hHead2 = 18.0;
    $hHead = $hHead1 + $hHead2;
    $xArrowsStart = $x0 + $wRmb;
    $xJ1 = $xArrowsStart + ($wArr * 6);
    $xJ2 = $xJ1 + $wJ1;
    $xJ4 = $xJ2 + $wJ2;

    // Header Row (RAMBAHAN & ARROW 1..6 spanning 2 header rows)
    $pdf->setStrokeRgb(0.75, 0.80, 0.85);
    $pdf->setFillRgb(0.086, 0.396, 0.204); // hijau gelap header
    $pdf->drawRect($x0, $tTop, $wRmb, $hHead, true, true, 0.7);
    $pdf->drawCenteredText('RAMBAHAN', $x0, $tTop, $wRmb, $hHead, 8.2, true, 1.0, 1.0, 1.0);

    for ($a = 0; $a < 6; $a++) {
        $ax = $xArrowsStart + ($a * $wArr);
        $pdf->setFillRgb(0.086, 0.396, 0.204);
        $pdf->drawRect($ax, $tTop, $wArr, $hHead, true, true, 0.7);
        $pdf->drawCenteredText('ARROW ' . ($a + 1), $ax, $tTop, $wArr, $hHead, 8.0, true, 1.0, 1.0, 1.0);
    }

    // Header JUMLAH (colspan 3)
    $pdf->setFillRgb(0.078, 0.325, 0.176);
    $pdf->drawRect($xJ1, $tTop, $wJ1 + $wJ2 + $wJ4, $hHead1, true, true, 0.7);
    $pdf->drawCenteredText('JUMLAH', $xJ1, $tTop, $wJ1 + $wJ2 + $wJ4, $hHead1, 8.8, true, 1.0, 1.0, 1.0);

    // Subheader JUMLAH: 1 Rmb | 2 Rmb | 4 Rmb
    $pdf->setFillRgb(0.863, 0.988, 0.906); // hijau muda
    $pdf->drawRect($xJ1, $tTop + $hHead1, $wJ1, $hHead2, true, true, 0.7);
    $pdf->drawCenteredText('1 Rmb', $xJ1, $tTop + $hHead1, $wJ1, $hHead2, 7.8, true, 0.086, 0.396, 0.204);

    $pdf->setFillRgb(0.863, 0.988, 0.906);
    $pdf->drawRect($xJ2, $tTop + $hHead1, $wJ2, $hHead2, true, true, 0.7);
    $pdf->drawCenteredText('2 Rmb', $xJ2, $tTop + $hHead1, $wJ2, $hHead2, 7.8, true, 0.086, 0.396, 0.204);

    $pdf->setFillRgb(0.863, 0.988, 0.906);
    $pdf->drawRect($xJ4, $tTop + $hHead1, $wJ4, $hHead2, true, true, 0.7);
    $pdf->drawCenteredText('4 Rmb', $xJ4, $tTop + $hHead1, $wJ4, $hHead2, 7.8, true, 0.086, 0.396, 0.204);

    // 12 Baris Rambahan
    $bodyTop = $tTop + $hHead;
    $rowH = 26.0;

    for ($r = 0; $r < 12; $r++) {
        $ry = $bodyTop + ($r * $rowH);
        $isEven = ($r % 2 === 1);

        // Kolom RAMBAHAN
        $pdf->setFillRgb($isEven ? 0.965 : 0.985, $isEven ? 0.976 : 0.992, $isEven ? 0.988 : 0.996);
        $pdf->drawRect($x0, $ry, $wRmb, $rowH, true, true, 0.6);
        $pdf->drawCenteredText((string) ($r + 1), $x0, $ry, $wRmb, $rowH, 10.0, true, 0.12, 0.16, 0.22);

        // 6 Kolom ARROW
        for ($a = 0; $a < 6; $a++) {
            $ax = $xArrowsStart + ($a * $wArr);
            $val = (string) ($session['arrows'][$r][$a] ?? '');
            $pdf->setFillRgb(1.0, 1.0, 1.0);
            $pdf->drawRect($ax, $ry, $wArr, $rowH, true, true, 0.6);
            if ($val !== '') {
                $pdf->drawCenteredText($val, $ax, $ry, $wArr, $rowH, 10.5, strtoupper($val) === 'X', 0.08, 0.11, 0.16);
            }
        }

        // Subkolom 1 JUMLAH (12 kotak, 1 baris per kotak)
        $rTotal = $session['rambahan_totals'][$r]['total'] ?? null;
        $pdf->setFillRgb(0.925, 0.992, 0.945); // hijau sangat muda
        $pdf->drawRect($xJ1, $ry, $wJ1, $rowH, true, true, 0.6);
        $pdf->drawCenteredText($rTotal !== null ? (string) $rTotal : '-', $xJ1, $ry, $wJ1, $rowH, 10.0, true, 0.086, 0.396, 0.204);

        // Subkolom 2 JUMLAH (6 kotak, rowspan = 2)
        if ($r % 2 === 0) {
            $g2Idx = intdiv($r, 2);
            $g2Val = $session['subtotals_2'][$g2Idx] ?? null;
            $pdf->setFillRgb(0.863, 0.988, 0.906); // hijau muda
            $pdf->drawRect($xJ2, $ry, $wJ2, $rowH * 2, true, true, 0.7);
            $pdf->drawCenteredText($g2Val !== null ? (string) $g2Val : '-', $xJ2, $ry, $wJ2, $rowH * 2, 11.0, true, 0.078, 0.325, 0.176);
        }

        // Subkolom 3 JUMLAH (3 kotak, rowspan = 4)
        if ($r % 4 === 0) {
            $g4Idx = intdiv($r, 4);
            $g4Val = $session['subtotals_4'][$g4Idx] ?? null;
            $pdf->setFillRgb(0.796, 0.969, 0.855); // hijau muda aksen
            $pdf->drawRect($xJ4, $ry, $wJ4, $rowH * 4, true, true, 0.7);
            $pdf->drawCenteredText($g4Val !== null ? (string) $g4Val : '-', $xJ4, $ry, $wJ4, $rowH * 4, 12.0, true, 0.067, 0.270, 0.145);
        }
    }

    // 4. Baris TOTAL SCORE (terintegrasi di bawah tabel)
    $totTop = $bodyTop + (12 * $rowH); // 168 + 312 = 480
    $totH1 = 28.0;
    $totH2 = 28.0;

    $pdf->setFillRgb(0.859, 0.918, 0.996); // biru muda
    $pdf->drawRect($x0, $totTop, $wRmb + ($wArr * 6), $totH1, true, true, 0.8);
    $pdf->drawText('TOTAL SCORE (12 Rambahan / 72 Anak Panah)', $x0 + 10, $totTop + 18, 10.0, true, 0.118, 0.251, 0.686);

    // Total 12 rambahan (biru tegas)
    $pdf->setFillRgb(0.114, 0.306, 0.847);
    $pdf->drawRect($xJ1, $totTop, $wJ1, $totH1, true, true, 0.8);
    $pdf->drawCenteredText((string) $session['total_score'], $xJ1, $totTop, $wJ1, $totH1, 12.0, true, 1.0, 1.0, 1.0);

    // Total kelompok 2 rambahan & 4 rambahan
    $sum2 = 0;
    foreach ($session['subtotals_2'] as $v) {
        if ($v !== null) {
            $sum2 += (int) $v;
        }
    }
    $sum4 = 0;
    foreach ($session['subtotals_4'] as $v) {
        if ($v !== null) {
            $sum4 += (int) $v;
        }
    }
    $pdf->setFillRgb(0.859, 0.918, 0.996);
    $pdf->drawRect($xJ2, $totTop, $wJ2, $totH1, true, true, 0.8);
    $pdf->drawCenteredText((string) $sum2, $xJ2, $totTop, $wJ2, $totH1, 11.0, true, 0.118, 0.251, 0.686);

    $pdf->setFillRgb(0.859, 0.918, 0.996);
    $pdf->drawRect($xJ4, $totTop, $wJ4, $totH1, true, true, 0.8);
    $pdf->drawCenteredText((string) $sum4, $xJ4, $totTop, $wJ4, $totH1, 11.0, true, 0.118, 0.251, 0.686);

    // Ringkasan rincian kelompok 2 & 4 rambahan di baris bawah footer
    $subRowTop = $totTop + $totH1;
    $pdf->setFillRgb(0.957, 0.973, 0.996);
    $pdf->drawRect($x0, $subRowTop, $wTotal, $totH2, true, true, 0.7);
    $parts2 = [];
    $labels2 = ['R1-2', 'R3-4', 'R5-6', 'R7-8', 'R9-10', 'R11-12'];
    for ($i = 0; $i < 6; $i++) {
        $v = $session['subtotals_2'][$i] ?? null;
        $parts2[] = $labels2[$i] . ': ' . ($v !== null ? $v : '-');
    }
    $parts4 = [];
    $labels4 = ['R1-4', 'R5-8', 'R9-12'];
    for ($i = 0; $i < 3; $i++) {
        $v = $session['subtotals_4'][$i] ?? null;
        $parts4[] = $labels4[$i] . ': ' . ($v !== null ? $v : '-');
    }
    $pdf->drawText('Kelompok 2 Rmb: ' . implode('  |  ', $parts2), $x0 + 8, $subRowTop + 11.5, 8.0, false, 0.18, 0.24, 0.33);
    $pdf->drawText('Kelompok 4 Rmb: ' . implode('   |   ', $parts4), $x0 + 8, $subRowTop + 23.0, 8.0, true, 0.118, 0.251, 0.686);

    // 5. CATATAN & PELATIH di bawah tabel
    $notesTop = $subRowTop + $totH2 + 14.0;
    $notesH = 128.0;
    $pdf->setFillRgb(1.0, 1.0, 1.0);
    $pdf->setStrokeRgb(0.796, 0.835, 0.882);
    $pdf->drawRect($x0, $notesTop, $wTotal, $notesH, true, true, 0.7);

    $pdf->setFillRgb(0.945, 0.961, 0.976);
    $pdf->drawRect($x0, $notesTop, $wTotal, 22, true, true, 0.7);
    $pdf->drawText('CATATAN LATIHAN', $x0 + 10, $notesTop + 14.5, 9.0, true, 0.10, 0.15, 0.22);

    $noteText = trim((string) ($session['notes'] ?? ''));
    if ($noteText === '') {
        $noteText = '(Tidak ada catatan latihan)';
    }
    $lines = $pdf->wrapText($noteText, $wTotal - 20, 9.5);
    $maxLines = 6;
    for ($i = 0; $i < min(count($lines), $maxLines); $i++) {
        $pdf->drawText($lines[$i], $x0 + 10, $notesTop + 38 + ($i * 15), 9.5, false, 0.20, 0.25, 0.32);
    }

    // Kotak PELATIH
    $coachTop = $notesTop + $notesH + 12.0;
    $coachH = 68.0;
    $pdf->setFillRgb(1.0, 1.0, 1.0);
    $pdf->drawRect($x0, $coachTop, $wTotal, $coachH, true, true, 0.7);
    $pdf->setFillRgb(0.945, 0.961, 0.976);
    $pdf->drawRect($x0, $coachTop, $wTotal, 22, true, true, 0.7);
    $pdf->drawText('PELATIH & RINGKASAN SESI', $x0 + 10, $coachTop + 14.5, 9.0, true, 0.10, 0.15, 0.22);

    $avgArrow = $session['filled_arrows'] > 0
        ? number_format($session['total_score'] / $session['filled_arrows'], 2)
        : '0.00';

    $pdf->drawText('Pelatih Pendamping : ' . (($session['coach_name'] ?? '') !== '' ? $session['coach_name'] : '-'), $x0 + 10, $coachTop + 40, 9.5, true);
    $pdf->drawText('Atlet              : ' . ($session['athlete_name'] ?: '-'), $x0 + 10, $coachTop + 56, 9.0, false);
    $pdf->drawText('Panah Terisi / X   : ' . $session['filled_arrows'] . ' / 72  (X: ' . $session['x_count'] . ')', $x0 + 280, $coachTop + 40, 9.0, false);
    $pdf->drawText('Rata-rata / Panah  : ' . $avgArrow, $x0 + 280, $coachTop + 56, 9.0, true, 0.086, 0.396, 0.204);

    // Footer halaman
    $pdf->drawText('Dicetak dari ARCHERY SCORING pada ' . date('d/m/Y H:i'), $x0, 818, 8.0, false, 0.45, 0.50, 0.58);

    $safeName = preg_replace('/[^A-Za-z0-9_-]+/', '_', (string) $session['athlete_name']) ?: 'Atlet';
    $safeDate = preg_replace('/[^0-9-]+/', '', (string) $session['session_date']) ?: date('Y-m-d');
    $pdf->output('Archery_Scoring_' . $safeName . '_' . $safeDate . '.pdf');
} catch (Throwable $e) {
    jsonError('Gagal membuat PDF: ' . $e->getMessage(), 500);
}
