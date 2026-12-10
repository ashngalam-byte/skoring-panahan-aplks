/**
 * Pengelola Halaman Backup & Pemulihan Data
 */
(function (global) {
    'use strict';

    let parsedBackup = null;
    let dom = {};

    function cacheDom() {
        dom = {
            fileInput: document.getElementById('backup-file-input'),
            previewBox: document.getElementById('backup-preview-box'),
            restoreMode: document.getElementById('backup-restore-mode'),
            restoreBtn: document.getElementById('btn-restore-backup'),
        };
    }

    const MODE_HELP = {
        merge: '<strong>Gabungkan (Merge):</strong> data dari file ditambahkan ke data yang sudah ada. Atlet dengan nama yang sama tidak digandakan, tetapi sesi latihan dari file tetap ditambahkan. Data saat ini tidak dihapus. Hindari memulihkan file yang sama dua kali agar riwayat tidak berganda.',
        replace: '<strong>Ganti Semua (Replace):</strong> seluruh atlet, sesi latihan, dan skor yang ada saat ini <strong>dihapus</strong>, lalu diganti dengan isi file. Pengaturan skor dari file juga dipulihkan. Tindakan ini tidak dapat dibatalkan.',
    };

    function updateModeHelp() {
        const help = document.getElementById('backup-mode-help');
        if (!help || !dom.restoreMode) return;

        const mode = dom.restoreMode.value === 'replace' ? 'replace' : 'merge';
        help.innerHTML = MODE_HELP[mode];
        help.classList.toggle('is-danger', mode === 'replace');
    }

    function handleFileSelect() {
        const file = dom.fileInput.files && dom.fileInput.files[0];
        parsedBackup = null;
        dom.restoreBtn.disabled = true;
        dom.previewBox.classList.add('hidden');
        dom.previewBox.textContent = '';

        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            try {
                const json = JSON.parse(String(reader.result || '{}'));
                const data = json.data || {};
                if (!Array.isArray(data.athletes) || !Array.isArray(data.training_sessions)) {
                    throw new Error('Struktur file backup tidak valid.');
                }
                parsedBackup = json;
                dom.previewBox.innerHTML = `
                    File siap dipulihkan: <strong>${global.AppUtils.escapeHtml(file.name)}</strong><br>
                    Berisi <strong>${data.athletes.length}</strong> data atlet dan <strong>${data.training_sessions.length}</strong> sesi latihan
                    ${json.exported_at ? `(Diekspor: ${global.AppUtils.escapeHtml(json.exported_at)})` : ''}.
                `;
                dom.previewBox.classList.remove('hidden');
                dom.restoreBtn.disabled = false;
            } catch (err) {
                global.AppUtils.showToast(err.message || 'File JSON backup tidak valid.', 'error');
                dom.fileInput.value = '';
            }
        };
        reader.readAsText(file);
    }

    async function handleRestore() {
        if (!parsedBackup) return;
        const mode = dom.restoreMode.value;

        const ok = await global.AppUtils.confirmDialog({
            title: mode === 'replace' ? 'Ganti Seluruh Data?' : 'Pulihkan & Gabungkan Data?',
            message: mode === 'replace'
                ? 'Mode Replace akan menghapus seluruh data atlet, riwayat, dan skor saat ini, lalu menggantinya dengan isi file backup. Pengaturan skor juga ditimpa. Tindakan ini tidak dapat dibatalkan. Lanjutkan?'
                : 'Data dari file backup akan ditambahkan ke data saat ini. Atlet dengan nama yang sama tidak digandakan, tetapi sesi latihan dari file tetap ditambahkan. Lanjutkan?',
            confirmText: 'Ya, Pulihkan',
            danger: mode === 'replace',
        });
        if (!ok) return;

        try {
            dom.restoreBtn.disabled = true;
            const res = await global.ArcheryApi.restoreBackup({
                mode,
                backup: parsedBackup,
            });
            global.AppUtils.showToast(res.message || 'Data berhasil dipulihkan.', 'success', 4200);
            dom.fileInput.value = '';
            dom.previewBox.classList.add('hidden');
            parsedBackup = null;

            if (global.AthletesPage) await global.AthletesPage.reload();
            if (global.HistoryPage) await global.HistoryPage.reload();
            if (global.StatsPage) await global.StatsPage.reload();
            if (global.SettingsPage) await global.SettingsPage.reload();
        } catch (err) {
            global.AppUtils.showToast(err.message || 'Gagal memulihkan backup.', 'error', 4200);
            dom.restoreBtn.disabled = false;
        }
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = () => {
                script.remove();
                reject(new Error('Gagal memuat pembuat PDF. Periksa internet lalu coba lagi.'));
            };
            document.head.appendChild(script);
        });
    }

    // Dimuat saat tombol ditekan agar halaman pertama tidak menunggu CDN.
    async function ensurePdfLibrary() {
        if (!window.jspdf) {
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
        }
        if (!window.jspdf.jsPDF.API.autoTable) {
            await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
        }
    }

    async function handleDownloadPDF() {
        try {
            global.AppUtils.showToast('Mengunduh data dan membuat PDF...', 'info', 2000);

            // Fetch data dari API
            const response = await global.ArcheryApi.rawFetch('api/backup.php?format=json');
            const result = await response.json();

            if (!result.ok || !result.backup) {
                throw new Error('Gagal mengambil data backup.');
            }

            const backup = result.backup;
            const data = backup.data || {};

            await ensurePdfLibrary();

            // Inisialisasi jsPDF - LANDSCAPE untuk muat dalam 1 halaman
            const { jsPDF } = window.jspdf;
            const doc = new jsPDF('l', 'mm', 'a4');  // 'l' = landscape

            const pageWidth = doc.internal.pageSize.getWidth();
            const pageHeight = doc.internal.pageSize.getHeight();
            const margin = 10;
            let yPos = margin;

            // Header - compact
            doc.setFontSize(14);
            doc.setFont('helvetica', 'bold');
            doc.text('ArrowScore - Data Cadangan', margin, yPos);

            doc.setFontSize(8);
            doc.setFont('helvetica', 'normal');
            doc.text(`Diekspor: ${new Date().toLocaleDateString('id-ID')}`, pageWidth - margin, yPos, { align: 'right' });

            yPos += 8;

            // Ringkasan - inline
            doc.setFontSize(9);
            doc.setFont('helvetica', 'bold');
            doc.text(`Ringkasan:`, margin, yPos);
            doc.setFont('helvetica', 'normal');
            doc.text(`${data.athletes?.length || 0} Atlet | ${data.training_sessions?.length || 0} Sesi Latihan`, margin + 25, yPos);

            yPos += 8;

            // Tabel Atlet - compact
            if (data.athletes && data.athletes.length > 0) {
                doc.setFontSize(11);
                doc.setFont('helvetica', 'bold');
                doc.text('Daftar Atlet', margin, yPos);
                yPos += 5;

                const athleteRows = data.athletes.map((athlete, idx) => [
                    idx + 1,
                    athlete.name || '-',
                    athlete.club || '-',
                    athlete.bow_type || 'Recurve',
                    athlete.phone || '-'
                ]);

                doc.autoTable({
                    startY: yPos,
                    head: [['No', 'Nama Atlet', 'Klub', 'Jenis Busur', 'Telepon']],
                    body: athleteRows,
                    theme: 'grid',
                    styles: {
                        fontSize: 7,
                        cellPadding: 2,
                        overflow: 'linebreak',
                        cellWidth: 'wrap'
                    },
                    headStyles: {
                        fillColor: [41, 128, 185],
                        textColor: 255,
                        fontStyle: 'bold',
                        halign: 'center',
                        fontSize: 7
                    },
                    margin: { left: margin, right: margin },
                    columnStyles: {
                        0: { cellWidth: 8, halign: 'center' },
                        1: { cellWidth: 35, halign: 'left' },
                        2: { cellWidth: 30, halign: 'left' },
                        3: { cellWidth: 22, halign: 'center' },
                        4: { cellWidth: 25, halign: 'center' }
                    },
                    alternateRowStyles: {
                        fillColor: [245, 245, 245]
                    }
                });

                yPos = doc.lastAutoTable.finalY + 6;
            }

            // Tabel Sesi Latihan dengan detail skor - ALL IN ONE
            if (data.training_sessions && data.training_sessions.length > 0) {
                // Tambahkan gambar target panah di kanan (jika ada ruang)
                const targetX = pageWidth - margin - 40; // 40mm dari kanan
                const targetY = yPos;

                // Gambar target panah sederhana menggunakan circles
                doc.setFillColor(41, 128, 185); // Biru
                doc.circle(targetX + 20, targetY + 20, 18, 'F');
                doc.setFillColor(255, 255, 255); // Putih
                doc.circle(targetX + 20, targetY + 20, 14, 'F');
                doc.setFillColor(255, 0, 0); // Merah
                doc.circle(targetX + 20, targetY + 20, 10, 'F');
                doc.setFillColor(255, 255, 0); // Kuning
                doc.circle(targetX + 20, targetY + 20, 6, 'F');

                // Arrow pointing to center
                doc.setDrawColor(139, 69, 19);
                doc.setLineWidth(1);
                doc.line(targetX + 5, targetY + 5, targetX + 18, targetY + 18);
                // Arrow head
                doc.setFillColor(139, 69, 19);
                doc.triangle(targetX + 18, targetY + 18, targetX + 15, targetY + 16, targetX + 16, targetY + 15, 'F');

                doc.setFontSize(11);
                doc.setFont('helvetica', 'bold');
                doc.text('Riwayat Sesi Latihan & Skor Panah', margin, yPos + 5);
                yPos += 10;

                // Build rows dengan detail skor
                const sessionRows = [];

                data.training_sessions.forEach((session, idx) => {
                    // Info Pelatih & Ringkasan - format dengan titik sejajar
                    const infoLeft = [
                        `Nama Atlet`,
                        `Pelatih`
                    ];
                    const infoLeftVal = [
                        `: ${session.athlete_name || '-'}`,
                        `: ${session.coach_name || '-'}`
                    ];
                    const infoRight = [
                        `Tanggal`,
                        `Jarak / Panah`
                    ];
                    const infoRightVal = [
                        `: ${session.session_date || '-'}`,
                        `: ${session.distance || '18m'} (${session.filled_arrows || 0}/72 panah, X: ${session.x_count || 0})`
                    ];

                    // Header row - info sesi dengan format rapi
                    sessionRows.push([
                        {
                            content: `${infoLeft[0].padEnd(15)}${infoLeftVal[0].padEnd(25)}${infoRight[0].padEnd(15)}${infoRightVal[0]}\n${infoLeft[1].padEnd(15)}${infoLeftVal[1].padEnd(25)}${infoRight[1].padEnd(15)}${infoRightVal[1]}`,
                            colSpan: 11,
                            styles: {
                                fillColor: [52, 73, 94],
                                textColor: 255,
                                fontStyle: 'normal',
                                fontSize: 7,
                                halign: 'left',
                                cellPadding: 3,
                                font: 'courier'
                            }
                        }
                    ]);

                    // Tabel skor panah untuk sesi ini
                    if (session.arrows && Array.isArray(session.arrows)) {
                        // Header row 1: RAMBAHAN + Archer 1-6 (2 rows high) + JUMLAH
                        sessionRows.push([
                            {
                                content: 'RAMBAHAN',
                                rowSpan: 2,
                                styles: { fillColor: [220, 230, 240], fontStyle: 'bold', fontSize: 10, valign: 'middle', cellPadding: 3.5, overflow: 'visible', minCellWidth: 30 }
                            },
                            {
                                content: 'Archer 1',
                                rowSpan: 2,
                                styles: { fillColor: [220, 230, 240], fontStyle: 'bold', fontSize: 10, valign: 'middle', cellPadding: 3.5, overflow: 'visible', minCellWidth: 20 }
                            },
                            {
                                content: 'Archer 2',
                                rowSpan: 2,
                                styles: { fillColor: [220, 230, 240], fontStyle: 'bold', fontSize: 10, valign: 'middle', cellPadding: 3.5, overflow: 'visible', minCellWidth: 20 }
                            },
                            {
                                content: 'Archer 3',
                                rowSpan: 2,
                                styles: { fillColor: [220, 230, 240], fontStyle: 'bold', fontSize: 10, valign: 'middle', cellPadding: 3.5, overflow: 'visible', minCellWidth: 20 }
                            },
                            {
                                content: 'Archer 4',
                                rowSpan: 2,
                                styles: { fillColor: [220, 230, 240], fontStyle: 'bold', fontSize: 10, valign: 'middle', cellPadding: 3.5, overflow: 'visible', minCellWidth: 20 }
                            },
                            {
                                content: 'Archer 5',
                                rowSpan: 2,
                                styles: { fillColor: [220, 230, 240], fontStyle: 'bold', fontSize: 10, valign: 'middle', cellPadding: 3.5, overflow: 'visible', minCellWidth: 20 }
                            },
                            {
                                content: 'Archer 6',
                                rowSpan: 2,
                                styles: { fillColor: [220, 230, 240], fontStyle: 'bold', fontSize: 10, valign: 'middle', cellPadding: 3.5, overflow: 'visible', minCellWidth: 20 }
                            },
                            {
                                content: 'JUMLAH',
                                colSpan: 4,
                                styles: { fillColor: [200, 220, 230], fontStyle: 'bold', fontSize: 10, halign: 'center', cellPadding: 3.5, overflow: 'visible' }
                            }
                        ]);

                        // Header row 2: Sub-kolom JUMLAH (1 Rmb | 2 Rmb | 4 Rmb | Total)
                        sessionRows.push([
                            { content: '1 Rmb', styles: { fillColor: [255, 243, 205], fontStyle: 'bold', fontSize: 9, halign: 'center', overflow: 'visible', minCellWidth: 18 } },
                            { content: '2 Rmb', styles: { fillColor: [220, 237, 193], fontStyle: 'bold', fontSize: 9, halign: 'center', overflow: 'visible', minCellWidth: 18 } },
                            { content: '4 Rmb', styles: { fillColor: [179, 229, 252], fontStyle: 'bold', fontSize: 9, halign: 'center', overflow: 'visible', minCellWidth: 18 } },
                            { content: 'Total', styles: { fillColor: [255, 200, 200], fontStyle: 'bold', fontSize: 9, halign: 'center', overflow: 'visible', minCellWidth: 18 } },
                        ]);

                        // Data skor - 12 rambahan
                        for (let r = 0; r < 12; r++) {
                            const rambahan = session.arrows[r] || [];
                            const row = [
                                { content: `${r + 1}`, styles: { fillColor: [245, 245, 245], fontStyle: 'bold', fontSize: 10 } }
                            ];

                            // 6 arrow
                            for (let a = 0; a < 6; a++) {
                                row.push({
                                    content: (rambahan[a] || '-').toString(),
                                    styles: { fontSize: 10 }
                                });
                            }

                            // Total 1 rambahan (kolom 1 Rmb)
                            const rambahanTotal = session.rambahan_totals?.[r];
                            row.push({
                                content: rambahanTotal?.total !== undefined && rambahanTotal?.total !== null ? rambahanTotal.total.toString() : '-',
                                styles: { fillColor: [255, 243, 205], fontStyle: 'bold', fontSize: 10 }
                            });

                            // Subtotal 2 rambahan (kolom 2 Rmb)
                            if (r % 2 === 1) {
                                const sub2Index = Math.floor(r / 2);
                                const sub2 = session.subtotals_2?.[sub2Index] || '-';
                                row.push({
                                    content: sub2.toString(),
                                    styles: { fillColor: [220, 237, 193], fontStyle: 'bold', fontSize: 10 }
                                });
                            } else {
                                row.push({ content: '', styles: { fillColor: [220, 237, 193] } });
                            }

                            // Subtotal 4 rambahan (kolom 4 Rmb)
                            if (r % 4 === 3) {
                                const sub4Index = Math.floor(r / 4);
                                const sub4 = session.subtotals_4?.[sub4Index] || '-';
                                row.push({
                                    content: sub4.toString(),
                                    styles: { fillColor: [179, 229, 252], fontStyle: 'bold', fontSize: 10 }
                                });
                            } else {
                                row.push({ content: '', styles: { fillColor: [179, 229, 252] } });
                            }

                            // Total keseluruhan (muncul di setiap row untuk consistency, atau kosong)
                            if (r === 11) {
                                row.push({
                                    content: (session.total_score || 0).toString(),
                                    styles: { fillColor: [255, 200, 200], fontStyle: 'bold', fontSize: 10 }
                                });
                            } else {
                                row.push({ content: '', styles: { fillColor: [255, 200, 200] } });
                            }

                            sessionRows.push(row);
                        }

                            // Footer row - total skor
                        sessionRows.push([
                            {
                                content: `TOTAL SCORE (12 Rambahan / 72 Anak Panah)`,
                                colSpan: 7,
                                styles: {
                                    fillColor: [100, 149, 237],
                                    textColor: 255,
                                    fontStyle: 'bold',
                                    fontSize: 8,
                                    halign: 'left',
                                    cellPadding: 3
                                }
                            },
                            {
                                content: (session.total_score || 0).toString(),
                                styles: { fillColor: [100, 149, 237], textColor: 255, fontStyle: 'bold', fontSize: 10 }
                            },
                            {
                                content: (session.total_score || 0).toString(),
                                styles: { fillColor: [100, 149, 237], textColor: 255, fontStyle: 'bold', fontSize: 10 }
                            },
                            {
                                content: (session.total_score || 0).toString(),
                                styles: { fillColor: [100, 149, 237], textColor: 255, fontStyle: 'bold', fontSize: 10 }
                            },
                            {
                                content: (session.total_score || 0).toString(),
                                styles: { fillColor: [100, 149, 237], textColor: 255, fontStyle: 'bold', fontSize: 10 }
                            }
                        ]);

                            // Kelompok 2 & 4 Rambahan summary
                        const kel2 = session.subtotals_2 || [];
                        const kel4 = session.subtotals_4 || [];

                        let kel2Text = 'Kelompok 2 Rambahan: ';
                        for (let i = 0; i < kel2.length; i++) {
                            kel2Text += `R${i*2+1}-${i*2+2}: ${kel2[i] || 0}${i < kel2.length - 1 ? ' | ' : ''}`;
                        }

                        let kel4Text = 'Kelompok 4 Rambahan: ';
                        for (let i = 0; i < kel4.length; i++) {
                            kel4Text += `R${i*4+1}-${i*4+4}: ${kel4[i] || 0}${i < kel4.length - 1 ? ' | ' : ''}`;
                        }

                        sessionRows.push([
                            {
                                content: kel2Text,
                                colSpan: 11,
                                styles: {
                                    fillColor: [245, 245, 245],
                                    fontSize: 7,
                                    halign: 'left',
                                    cellPadding: 2
                                }
                            }
                        ]);

                        sessionRows.push([
                            {
                                content: kel4Text,
                                colSpan: 11,
                                styles: {
                                    fillColor: [245, 245, 245],
                                    fontSize: 7,
                                    halign: 'left',
                                    cellPadding: 2
                                }
                            }
                        ]);
                    }
                });

                doc.autoTable({
                    startY: yPos,
                    body: sessionRows,
                    theme: 'grid',
                    styles: {
                        fontSize: 10,
                        cellPadding: 3.5,
                        halign: 'center',
                        valign: 'middle',
                        lineWidth: 0.3,
                        lineColor: [150, 150, 150],
                        overflow: 'visible',
                        minCellWidth: 20,
                        minCellHeight: 8
                    },
                    margin: { left: margin, right: margin },
                    columnStyles: {
                        0: { cellWidth: 30 },  // RAMBAHAN
                        1: { cellWidth: 20 },  // Archer 1
                        2: { cellWidth: 20 },  // Archer 2
                        3: { cellWidth: 20 },  // Archer 3
                        4: { cellWidth: 20 },  // Archer 4
                        5: { cellWidth: 20 },  // Archer 5
                        6: { cellWidth: 20 },  // Archer 6
                        7: { cellWidth: 18 },  // 1 Rmb
                        8: { cellWidth: 18 },  // 2 Rmb
                        9: { cellWidth: 18 },  // 4 Rmb
                        10: { cellWidth: 18 }  // Total
                    }
                });
            }

            // Footer
            doc.setFontSize(7);
            doc.setFont('helvetica', 'normal');
            doc.setTextColor(128);
            doc.text(
                `ArrowScore Backup - 1 Halaman | Generated: ${new Date().toLocaleString('id-ID')}`,
                pageWidth / 2,
                pageHeight - 5,
                { align: 'center' }
            );

            // Simpan PDF
            const filename = `ArrowScore_Backup_${new Date().toISOString().split('T')[0]}.pdf`;
            doc.save(filename);

            global.AppUtils.showToast('PDF berhasil diunduh!', 'success', 2500);

        } catch (err) {
            console.error('Error generating PDF:', err);
            global.AppUtils.showToast(err.message || 'Gagal membuat PDF.', 'error', 3500);
        }
    }

    function bindEvents() {
        document.getElementById('btn-download-json-backup').addEventListener('click', () => {
            window.location.href = global.ArcheryApi.resolveUrl('api/backup.php?format=json&download=1');
        });
        document.getElementById('btn-download-sql-backup').addEventListener('click', () => {
            window.location.href = global.ArcheryApi.resolveUrl('api/backup.php?format=sql');
        });
        document.getElementById('btn-download-pdf-backup').addEventListener('click', handleDownloadPDF);
        dom.fileInput.addEventListener('change', handleFileSelect);
        dom.restoreBtn.addEventListener('click', handleRestore);
        dom.restoreMode.addEventListener('change', updateModeHelp);
        updateModeHelp();
    }

    function init() {
        cacheDom();
        bindEvents();
    }

    global.BackupPage = { init };
})(window);
