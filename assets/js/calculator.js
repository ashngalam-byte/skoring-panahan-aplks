/**
 * Modul Kalkulasi & Validasi Skor Panahan (Murni Logika, Terpisah dari Tampilan)
 * 12 Rambahan x 6 Anak Panah = 72 Panah.
 */
(function (global) {
    'use strict';

    const RAMBAHAN_COUNT = 12;
    const ARROWS_PER_RAMBAHAN = 6;

    function buildEmptyMatrix() {
        return Array.from({ length: RAMBAHAN_COUNT }, () =>
            Array.from({ length: ARROWS_PER_RAMBAHAN }, () => '')
        );
    }

    function parseArrowValue(rawInput, rules) {
        if (rawInput === null || rawInput === undefined) {
            return { valid: true, empty: true, normalized: '', numeric: null, isX: false, error: null };
        }

        const trimmed = String(rawInput).trim().toUpperCase();
        if (trimmed === '') {
            return { valid: true, empty: true, normalized: '', numeric: null, isX: false, error: null };
        }

        const allowX = Boolean(rules && rules.allow_x);
        const allowM = Boolean(rules && rules.allow_m);
        const minScore = Number.isFinite(Number(rules?.min_score)) ? Number(rules.min_score) : 0;
        const maxScore = Number.isFinite(Number(rules?.max_score)) ? Number(rules.max_score) : 10;
        const xValue = Number.isFinite(Number(rules?.x_value)) ? Number(rules.x_value) : 10;

        if (trimmed === 'X') {
            if (!allowX) {
                return {
                    valid: false,
                    empty: false,
                    normalized: trimmed,
                    numeric: null,
                    isX: false,
                    error: 'Input X dinonaktifkan pada pengaturan skor.',
                };
            }
            return { valid: true, empty: false, normalized: 'X', numeric: xValue, isX: true, error: null };
        }

        if (trimmed === 'M') {
            if (!allowM) {
                return {
                    valid: false,
                    empty: false,
                    normalized: trimmed,
                    numeric: null,
                    isX: false,
                    error: 'Input M dinonaktifkan pada pengaturan skor.',
                };
            }
            if (minScore > 0) {
                return {
                    valid: false,
                    empty: false,
                    normalized: trimmed,
                    numeric: null,
                    isX: false,
                    error: 'Skor M (0) berada di bawah batas minimum.',
                };
            }
            return { valid: true, empty: false, normalized: 'M', numeric: 0, isX: false, error: null };
        }

        if (!/^-?\d+$/.test(trimmed)) {
            return {
                valid: false,
                empty: false,
                normalized: trimmed,
                numeric: null,
                isX: false,
                error: `Nilai "${trimmed}" tidak dikenali.`,
            };
        }

        const num = parseInt(trimmed, 10);
        if (num < minScore || num > maxScore) {
            return {
                valid: false,
                empty: false,
                normalized: trimmed,
                numeric: null,
                isX: false,
                error: `Skor harus di antara ${minScore} dan ${maxScore}.`,
            };
        }

        return { valid: true, empty: false, normalized: String(num), numeric: num, isX: false, error: null };
    }

    function calculateSession(matrix, rules) {
        const errors = [];
        const cellResults = [];
        const rambahanTotals = [];
        let totalScore = 0;
        let filledArrows = 0;
        let xCount = 0;

        for (let r = 0; r < RAMBAHAN_COUNT; r++) {
            const row = Array.isArray(matrix && matrix[r]) ? matrix[r] : [];
            const rowRes = [];
            let rowSum = 0;
            let rowFilled = 0;
            let rowX = 0;

            for (let a = 0; a < ARROWS_PER_RAMBAHAN; a++) {
                const parsed = parseArrowValue(row[a] ?? '', rules);
                rowRes.push(parsed);
                if (!parsed.valid) {
                    errors.push(`Rambahan ${r + 1} Arrow ${a + 1}: ${parsed.error}`);
                } else if (!parsed.empty && parsed.numeric !== null) {
                    rowSum += parsed.numeric;
                    rowFilled++;
                    if (parsed.isX) {
                        rowX++;
                    }
                }
            }

            cellResults.push(rowRes);
            rambahanTotals.push({
                rambahan_no: r + 1,
                total: rowFilled > 0 ? rowSum : null,
                filled_count: rowFilled,
                x_count: rowX,
            });

            totalScore += rowSum;
            filledArrows += rowFilled;
            xCount += rowX;
        }

        // 6 kotak subtotal per 2 rambahan: (1-2), (3-4), (5-6), (7-8), (9-10), (11-12)
        const subtotals2 = [];
        for (let i = 0; i < RAMBAHAN_COUNT; i += 2) {
            const t1 = rambahanTotals[i].total;
            const t2 = rambahanTotals[i + 1].total;
            subtotals2.push(t1 === null && t2 === null ? null : (t1 ?? 0) + (t2 ?? 0));
        }

        // 3 kotak subtotal per 4 rambahan: (1-4), (5-8), (9-12)
        const subtotals4 = [];
        for (let i = 0; i < RAMBAHAN_COUNT; i += 4) {
            let hasVal = false;
            let sum4 = 0;
            for (let j = 0; j < 4; j++) {
                const t = rambahanTotals[i + j].total;
                if (t !== null) {
                    hasVal = true;
                    sum4 += t;
                }
            }
            subtotals4.push(hasVal ? sum4 : null);
        }

        const sumGroup2 = subtotals2.reduce((acc, v) => acc + (v ?? 0), 0);
        const sumGroup4 = subtotals4.reduce((acc, v) => acc + (v ?? 0), 0);
        const avgPerArrow = filledArrows > 0 ? totalScore / filledArrows : 0;

        return {
            valid: errors.length === 0,
            errors,
            cellResults,
            rambahanTotals,
            subtotals2,
            subtotals4,
            totalScore,
            sumGroup2,
            sumGroup4,
            filledArrows,
            xCount,
            avgPerArrow,
        };
    }

    function formatRuleLabel(rules) {
        const parts = [];
        if (rules.allow_x) {
            parts.push(`X(${rules.x_value ?? 10})`);
        }
        parts.push(`${rules.max_score ?? 10}–${rules.min_score ?? 0}`);
        if (rules.allow_m) {
            parts.push('M(0)');
        }
        return parts.join(', ');
    }

    global.ArcheryCalculator = {
        RAMBAHAN_COUNT,
        ARROWS_PER_RAMBAHAN,
        buildEmptyMatrix,
        parseArrowValue,
        calculateSession,
        formatRuleLabel,
    };
})(window);
