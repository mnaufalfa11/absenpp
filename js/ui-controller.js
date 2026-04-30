// Cache jenis pelanggaran agar tidak fetch berulang
let _jenisPelanggaranCache = null;

// ==============================================================
// MAPPING DROPDOWN PER JENIS KEGIATAN
// Kini fokus pada kehadiran fisik saja
// ==============================================================
const DROPDOWN_MAP = {
    umum: [
        { label: 'Hadir', status: 'hadir' },
        { label: 'Sakit',  status: 'sakit' },
        { label: 'Izin',   status: 'izin'  },
        { label: 'Ghoib',  status: 'ghoib' },
    ]
};

const UI = {
    // Helper untuk membersihkan nama dari teks dalam kurung (misal: Izin 1 (Kencing) -> Izin 1)
    cleanName(name) {
        if (!name) return '';
        return name.replace(/\s*\(.*?\)\s*/g, ' ').trim();
    },

    // Helper untuk menghindari error JS jika nama mengandung tanda petik (')
    escapeQuotes(str) {
        if (!str) return '';
        return str.replace(/'/g, "\\'");
    },

    // ==============================================================
    // RENDER PANTAU ABSENSI (Halaman Depan Baru)
    // ==============================================================
    renderPantauList(container, data, selectedDate) {
        container.innerHTML = '';
        
        const items = data || [];
        if (items.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'empty-state';
            empty.style.padding = '1rem';
            empty.textContent = 'Tidak ada jadwal pada hari ini.';
            container.appendChild(empty);
            return;
        }

        items.forEach(item => {
            const row = document.createElement('div');
            row.className = 'pantau-item';
            
            const jamMulai = item.jam_mulai ? item.jam_mulai.substring(0, 5) : '--:--';
            let statusHtml = '';
            const safeNama = this.escapeQuotes(item.nama_kegiatan);
            
            if (item.is_pisah) {
                // Tombol Akhwat
                let btnP = '';
                if (item.sudah_absen_p) {
                    btnP = `<div class="status-btn ok" onclick="app.bukaModalLihatAbsen('${item.id}', '${selectedDate}', 'P', '${safeNama}')">🧕 ✅ <small>${item.waktu_display_p}</small></div>`;
                } else {
                    btnP = `<div class="status-btn wait" onclick="app.bukaModalAbsen('${item.id}', '${selectedDate}', 'P')">🧕 ⏳ Isi Absen</div>`;
                }

                // Tombol Ikhwan
                let btnL = '';
                if (item.sudah_absen_l) {
                    btnL = `<div class="status-btn ok" onclick="app.bukaModalLihatAbsen('${item.id}', '${selectedDate}', 'L', '${safeNama}')">👳 ✅ <small>${item.waktu_display_l}</small></div>`;
                } else {
                    btnL = `<div class="status-btn wait" onclick="app.bukaModalAbsen('${item.id}', '${selectedDate}', 'L')">👳 ⏳ Isi Absen</div>`;
                }

                statusHtml = `<div class="status-flex-row">${btnP} <span class="divider-v">|</span> ${btnL}</div>`;

            } else {
                // Logika menyatu
                if (item.sudah_absen) {
                    statusHtml = `<div class="status-btn ok full" onclick="app.bukaModalLihatAbsen('${item.id}', '${selectedDate}', null, '${safeNama}')">👥 SELESAI ✅ <small>${item.waktu_display}</small></div>`;
                } else {
                    statusHtml = `<div class="status-btn wait full" onclick="app.bukaModalAbsen('${item.id}', '${selectedDate}')">👥 Isi Absen ⏳</div>`;
                }
            }

            row.innerHTML = `
                <div class="pantau-info">
                    <div class="pantau-name">${item.nama_kegiatan}</div>
                </div>
                ${statusHtml}
            `;
            container.appendChild(row);
        });
    },

    // ==============================================================
    // RENDER POIN KEDISIPLINAN
    // ==============================================================
    renderSkorPoinList(container, santriPoinList) {
        container.innerHTML = '';
        
        // Urutkan berdasarkan poin tertinggi
        const sorted = [...santriPoinList].sort((a, b) => b.poin_aktif - a.poin_aktif);

        if (sorted.length === 0) {
            container.innerHTML = '<div class="empty-state">Santri tidak ditemukan.</div>';
            return;
        }

        sorted.forEach(s => {
            const row = document.createElement('div');
            row.className = 'pantau-item'; // Style seragam dengan Pantau
            row.style.cursor = 'pointer';
            
            // Logika Warna: Hijau hanya untuk 0, selain itu Merah
            const poinClass = s.poin_aktif > 0 ? 'poin-bahaya' : 'poin-aman';
            const icon = s.JK === 'P' ? '🧕' : '👳';
            
            row.onclick = () => app.bukaModalDetailPoin(s);

            row.innerHTML = `
                <div class="pantau-info">
                    <div class="pantau-nama">${icon} ${s.nama_lengkap}</div>
                    <div class="pantau-meta">Halaqah ${s.halaqah_id || '-'} • ${s.JK === 'L' ? 'Ikhwan' : 'Akhwat'}</div>
                </div>
                <div class="poin-badge ${poinClass}" style="min-width:65px; text-align:center;">
                    ${s.poin_aktif} <small>Poin</small>
                </div>
            `;
            container.appendChild(row);
        });
    },

    renderListSantriLaporan(container, list) {
        container.innerHTML = '';
        if (list.length === 0) {
            container.innerHTML = '<div class="empty-state">Santri tidak ditemukan.</div>';
            return;
        }

        list.forEach(s => {
            const row = document.createElement('div');
            row.className = 'pantau-item'; // Gaya seragam
            row.style.cursor = 'pointer';
            
            const icon = s.JK === 'P' ? '🧕' : '👳';

            row.innerHTML = `
                <div class="pantau-info">
                    <div class="pantau-nama">${icon} ${s.nama_lengkap}</div>
                    <div class="pantau-meta">Halaqah ${s.halaqah_id || '-'} • ${s.JK === 'L' ? 'Ikhwan' : 'Akhwat'}</div>
                </div>
                <div class="poin-badge" style="background:#f0f5f3; color:var(--primary-color); min-width:75px; text-align:center; border: 1px solid #e0eadd; font-size:0.75rem;">
                    <small style="display:block; font-size:0.6rem; opacity:0.7; margin-bottom:1px;">NIS</small>
                    <b>${s.nis || '-'}</b>
                </div>
            `;
            
            row.onclick = () => {
                document.getElementById('btn-generate-laporan').setAttribute('data-santri-id', s.id); 
                document.getElementById('btn-generate-laporan').setAttribute('data-santri-nama', s.nama_lengkap);
                app.generateLaporan();
            };
            
            container.appendChild(row);
        });
    },

    async renderDetailPoinSantri(container, violations) {
        container.innerHTML = '';

        if (violations.length === 0) {
            container.innerHTML = '<div class="empty-state">Belum ada riwayat pelanggaran.</div>';
            return;
        }

        const now = new Date();

        violations.forEach(v => {
            const isLunas = v.status === 'lunas';
            const waktuKejadian = new Date(v.waktu_pelanggaran);
            const selisihJam = (now - waktuKejadian) / (1000 * 60 * 60);
            
            let poinDisplay = v.poin;
            let isDouble = false;
            if (!isLunas && selisihJam >= 24 && !v.bebas_penggandaan) {
                poinDisplay = v.poin * 2;
                isDouble = true;
            }

            const card = document.createElement('div');
            card.className = `poin-card ${isLunas ? 'poin-card-lunas' : (isDouble ? 'poin-card-merah' : 'poin-card-aktif')}`;
            
            const tglStr = waktuKejadian.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

            card.innerHTML = `
                <div class="poin-card-info">
                    <div class="poin-card-nama">${this.cleanName(v.jenis_pelanggaran?.nama || 'Pelanggaran')}</div>
                    <div class="poin-card-meta">${tglStr} ${v.absensi_id ? '• Dari Absensi' : '• Input Manual'}</div>
                    ${isDouble ? '<div style="color:#c62828; font-size:0.7rem; font-weight:700;">⚠️ POIN GANDA (>24 Jam)</div>' : ''}
                    <div style="margin-top:8px; display:flex; gap:10px;">
                        <span style="color:#c62828; font-size:0.75rem; cursor:pointer; font-weight:700;" onclick="app.hapusPelanggaran('${v.id}')">🗑️ Hapus</span>
                        ${isLunas ? `<span style="color:#ef6c00; font-size:0.75rem; cursor:pointer; font-weight:700;" onclick="app.batalkanTebusan('${v.id}')">↩️ Batal Tebus</span>` : ''}
                    </div>
                </div>
                <div style="text-align: right;">
                    <div class="poin-card-nilai">${poinDisplay}</div>
                    ${!isLunas ? `<button class="btn-tebus" onclick="app.prosesTebusan('${v.id}', ${poinDisplay})">Tebus</button>` : '<span style="color:#2e7d32; font-size:0.8rem; font-weight:700;">LUNAS ✓</span>'}
                </div>
            `;
            container.appendChild(card);
        });
    },

    renderRedemptionOptions(container, poin, gender) {
        container.innerHTML = '';
        
        const isL = gender === 'L';
        const rules = [
            { label: isL ? 'Push Up' : 'Squat Jump', factor: 2, unit: 'x' },
            { label: 'Rotan', factor: 1, unit: 'x' },
            { label: 'Baksos', factor: 4, unit: ' menit' },
            { label: 'Menulis Mufrodat', factor: 0, unit: '' },
            { label: 'Menulis Al-Quran', factor: 0, unit: '' }
        ];

        rules.forEach(r => {
            const btn = document.createElement('div');
            btn.className = 'btn-mukholafah-opsi';
            
            let deskripsi = r.label;
            if (r.factor > 0) {
                deskripsi += ` (${poin * r.factor}${r.unit})`;
            }

            btn.onclick = () => app.konfirmasiTebusan(deskripsi);

            btn.innerHTML = `
                <div class="mukholafah-nama">${deskripsi}</div>
                <div class="mukholafah-poin">Pilih →</div>
            `;
            container.appendChild(btn);
        });
    },

    // ==============================================================
    // RENDER MANAJEMEN KEGIATAN (LEBURAN INFO)
    // ==============================================================
    renderKatalogKegiatan(container, kegiatanList) {
        container.innerHTML = '';
        const list = document.createElement('div');
        list.style.display = 'flex';
        list.style.flexDirection = 'column';
        list.style.gap = '10px';

        const namaHari = ["", "Ahad", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

        kegiatanList.sort((a, b) => (a.urutan || 0) - (b.urutan || 0)).forEach(k => {
            const item = document.createElement('div');
            item.className = 'santri-card';
            item.style.display = 'block';
            item.style.padding = '15px';
            
            const jam = k.jam_mulai ? k.jam_mulai.substring(0, 5) : '--:--';
            const safeNama = this.escapeQuotes(k.nama_kegiatan);

            // Konversi Siklus Hari
            let siklus = "Setiap Hari";
            if (k.tipe_rutinitas === 'mingguan' && k.hari_aktif) {
                const hariArr = Array.isArray(k.hari_aktif) ? k.hari_aktif : JSON.parse(k.hari_aktif);
                siklus = hariArr.map(h => namaHari[Number(h)]).join(', ');
            }

            item.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:10px;">
                    <div>
                        <div style="font-weight:800; color:var(--primary-dark); font-size:1rem;">${k.nama_kegiatan}</div>
                        <div style="font-size:0.75rem; color:var(--text-muted); margin-top:4px; line-height:1.4;">
                            🕒 ${jam} • 👤 ${k.pengajar || 'Tanpa Pengajar'}<br>
                            📅 <span style="color:var(--primary-color); font-weight:700;">${siklus}</span>
                        </div>
                    </div>
                </div>
                <button class="btn-primary" style="width:100%; padding:8px; font-size:0.8rem; background:#f4f7f6; color:var(--primary-color); border:1px solid #ddd; border-radius:8px; cursor:pointer; font-weight:700;" 
                    onclick="app.bukaRiwayatKegiatan('${k.id}', '${safeNama}')">
                    🔍 Cek Riwayat Absensi
                </button>
            `;
            list.appendChild(item);
        });
        container.appendChild(list);
    },

    renderRiwayatPerKegiatan(container, groupedData, kegiatanId, namaKegiatan) {
        container.innerHTML = '';
        const dates = Object.keys(groupedData).sort((a, b) => new Date(b) - new Date(a));

        if (dates.length === 0) {
            container.innerHTML = '<div class="empty-state">Belum ada riwayat absensi untuk kegiatan ini.</div>';
            return;
        }

        dates.forEach(tgl => {
            const item = groupedData[tgl];
            const dateStr = new Date(tgl).toLocaleDateString('id-ID', { weekday:'long', day:'numeric', month:'long' });
            const safeNama = this.escapeQuotes(namaKegiatan);

            // Fungsi helper untuk membuat badge statistik
            const getStatHtml = (data, label, icon) => {
                if (data.total === 0) return `<div style="flex:1; padding:10px; background:#f5f5f5; border-radius:10px; color:#999; font-size:0.75rem; text-align:center;">${icon} ${label}<br>--</div>`;
                
                const hasGhoib = data.ghoib > 0;
                return `
                    <div style="flex:1; padding:10px; background:${hasGhoib ? '#fff5f5' : '#e8f5e9'}; border:1px solid ${hasGhoib ? '#ffcdd2' : '#c8e6c9'}; border-radius:10px; cursor:pointer;"
                         onclick="app.bukaModalLihatAbsen('${kegiatanId}', '${tgl}', '${label === 'Ikhwan' ? 'L' : 'P'}', '${safeNama}')">
                        <div style="font-weight:800; font-size:0.75rem; color:${hasGhoib ? '#c62828' : '#2e7d32'}; margin-bottom:4px;">${icon} ${label}</div>
                        <div style="font-size:0.7rem; color:#444; line-height:1.4;">
                            <b>${data.hadir}</b> H • <b>${data.ghoib}</b> G<br>
                            <b>${data.izin + data.sakit}</b> I/S
                        </div>
                    </div>
                `;
            };

            const row = document.createElement('div');
            row.className = 'santri-card';
            row.style.padding = '15px';
            row.style.marginBottom = '12px';
            row.innerHTML = `
                <div style="font-weight:800; font-size:0.9rem; color:var(--primary-dark); margin-bottom:10px; display:flex; justify-content:space-between;">
                    <span>📅 ${dateStr}</span>
                    <span style="font-size:0.7rem; background:#eee; padding:2px 8px; border-radius:4px; color:#666;">${tgl.substring(0,4)}</span>
                </div>
                <div style="display:flex; gap:10px;">
                    ${getStatHtml(item.L, 'Ikhwan', '👳')}
                    ${getStatHtml(item.P, 'Akhwat', '🧕')}
                </div>
            `;
            container.appendChild(row);
        });
    },

    renderInfoAturanPoin(container, violationTypes) {
        container.innerHTML = '';
        
        let html = `
            <table style="width:100%; border-collapse:collapse; background:white; border-radius:12px; overflow:hidden; box-shadow:0 2px 8px rgba(0,0,0,0.05);">
                <thead style="background:#f1f5f3; color:var(--primary-dark); border-bottom:2px solid #e0eadd;">
                    <tr>
                        <th style="padding:14px 12px; text-align:left; font-size:0.8rem; text-transform:uppercase; letter-spacing:0.5px;">Pelanggaran</th>
                        <th style="padding:14px 12px; text-align:center; font-size:0.8rem; text-transform:uppercase; letter-spacing:0.5px;">Poin</th>
                    </tr>
                </thead>
                <tbody>
        `;

        violationTypes.forEach(v => {
            const isBerat = v.poin >= 100 || v.kategori === 'berat';
            const nama = this.cleanName(v.nama);
            
            html += `
                <tr style="border-bottom:1px solid #eee;">
                    <td style="padding:12px; font-size:0.85rem;">
                        <div style="font-weight:600; color:var(--primary-dark);">${nama}</div>
                        <div style="font-size:0.7rem; color:var(--text-muted);">${v.kategori || 'umum'} ${v.khusus_jk ? '• '+v.khusus_jk : ''}</div>
                    </td>
                    <td style="padding:12px; text-align:center;">
                        <span style="font-weight:800; color:${isBerat ? '#d32f2f' : 'var(--primary-color)'};">${v.poin}</span>
                    </td>
                </tr>
            `;
        });

        html += '</tbody></table>';
        container.innerHTML = html;
    },

    renderAuditAbsensi(container, auditData, tanggal) {
        container.innerHTML = '';
        
        if (auditData.length === 0) {
            container.innerHTML = '<div class="empty-state">Tidak ada jadwal pada tanggal ini.</div>';
            return;
        }

        auditData.forEach(k => {
            const row = document.createElement('div');
            row.className = 'santri-card';
            row.style.borderLeft = '5px solid #ddd';
            
            const jam = k.jam_mulai ? k.jam_mulai.substring(0, 5) : '--:--';
            const safeNama = this.escapeQuotes(k.nama_kegiatan);
            
            let statusHtml = '';
            if (k.is_pisah) {
                const badgeP = k.status_p ? `<span style="color:#2e7d32; cursor:pointer;" onclick="app.bukaModalLihatAbsen('${k.id}', '${tanggal}', 'P', '${safeNama}')">🧕 OK</span>` : '<span style="color:#d32f2f; font-weight:700;">🧕 BELUM</span>';
                const badgeL = k.status_l ? `<span style="color:#2e7d32; cursor:pointer;" onclick="app.bukaModalLihatAbsen('${k.id}', '${tanggal}', 'L', '${safeNama}')">👳 OK</span>` : '<span style="color:#d32f2f; font-weight:700;">👳 BELUM</span>';
                statusHtml = `<div style="display:flex; gap:10px; font-size:0.85rem;">${badgeP} | ${badgeL}</div>`;
                
                if (k.status_p && k.status_l) row.style.borderLeftColor = '#2e7d32';
                else if (k.status_p || k.status_l) row.style.borderLeftColor = '#f9a825';
                else row.style.borderLeftColor = '#d32f2f';
            } else {
                const isOk = k.status_p || k.status_l;
                statusHtml = `<div style="font-size:0.85rem;">${isOk ? `<span style="color:#2e7d32; cursor:pointer;" onclick="app.bukaModalLihatAbsen('${k.id}', '${tanggal}', null, '${k.nama_kegiatan}')">👥 SELESAI</span>` : '<span style="color:#d32f2f; font-weight:700;">👥 BELUM DIISI</span>'}</div>`;
                row.style.borderLeftColor = isOk ? '#2e7d32' : '#d32f2f';
            }

            row.innerHTML = `
                <div style="display:flex; justify-content:space-between; align-items:center; width:100%;">
                    <div class="santri-info">
                        <div class="nama" style="font-size:0.95rem;">${k.nama_kegiatan}</div>
                        <div style="font-size:0.75rem; color:#666;">⏰ ${jam} • ${k.jenis_kegiatan || 'Umum'}</div>
                    </div>
                    <div style="text-align:right;">
                        ${statusHtml}
                    </div>
                </div>
            `;
            container.appendChild(row);
        });
    },

    renderDetailKegiatanAbsen(container, records) {
        if (!records || records.length === 0) {
            container.innerHTML = '<div class="empty-state">Data absensi tidak ditemukan.</div>';
            return;
        }

        let html = `
            <table style="width:100%; border-collapse:collapse; background:white; border-radius:12px; overflow:hidden; box-shadow:0 2px 8px rgba(0,0,0,0.05);">
                <thead style="background:#f1f5f3; color:var(--primary-dark); border-bottom:2px solid #e0eadd;">
                    <tr>
                        <th style="padding:14px 12px; text-align:left; font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px;">Nama Santri</th>
                        <th style="padding:14px 12px; text-align:center; font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px;">Status</th>
                    </tr>
                </thead>
                <tbody>
        `;

        records.sort((a,b) => a.santri.nama_lengkap.localeCompare(b.santri.nama_lengkap)).forEach(r => {
            const icon = r.santri.JK === 'P' ? '🧕' : '👳';
            let statusBadge = `<span style="padding:4px 8px; border-radius:50px; font-size:0.75rem; font-weight:700; background:#eee;">${r.status}</span>`;
            
            if(r.status === 'hadir') statusBadge = `<span style="padding:4px 8px; border-radius:50px; font-size:0.75rem; font-weight:700; background:#e8f5e9; color:#2e7d32;">Hadir</span>`;
            // Cek 'alpa' (data lama) atau 'ghoib' (data baru)
            if(r.status === 'ghoib' || r.status === 'alpa' || r.status === 'bolos') {
                statusBadge = `<span style="padding:4px 8px; border-radius:50px; font-size:0.75rem; font-weight:700; background:#8b0000; color:#ffffff;">Ghoib</span>`;
            }
            if(r.status === 'izin' || r.status === 'sakit') statusBadge = `<span style="padding:4px 8px; border-radius:50px; font-size:0.75rem; font-weight:700; background:#fff3e0; color:#ef6c00;">${r.status}</span>`;

            html += `
                <tr style="border-bottom:1px solid #eee;">
                    <td style="padding:12px; font-size:0.85rem; font-weight:600;">${icon} ${r.santri.nama_lengkap}</td>
                    <td style="padding:12px; text-align:center;">${statusBadge}</td>
                </tr>
            `;
        });

        html += '</tbody></table>';
        container.innerHTML = html;
    },

    renderSantriSelection(container, santriList, onSelect) {
        container.innerHTML = '';
        santriList.forEach(s => {
            const item = document.createElement('div');
            item.className = 'santri-item-compact';
            item.innerHTML = `
                <div class="santri-info-compact">
                    <span class="santri-name-compact">${s.nama_lengkap}</span>
                    <span class="santri-meta-compact">${s.JK === 'L' ? 'Ikhwan' : 'Akhwat'}</span>
                </div>
                <span>+</span>
            `;
            item.onclick = () => onSelect(s);
            container.appendChild(item);
        });
    },

    renderViolationOptions(container, violationTypes, gender, onSelect) {
        container.innerHTML = '';

        // Filter: 
        // 1. Berdasarkan Gender (khusus_jk)
        // 2. Hanya kategori 'manual' atau 'luar' (Input manual di luar absensi)
        const filtered = violationTypes.filter(v => 
            (!v.khusus_jk || v.khusus_jk === gender) &&
            (v.kategori === 'manual' || v.kategori === 'luar')
        );
        filtered.forEach(v => {
            const btn = document.createElement('div');
            btn.className = 'btn-mukholafah-opsi';
            
            const isBerat = v.kategori === 'berat' || v.poin >= 100;
            const namaBersih = this.cleanName(v.nama);

            btn.onclick = () => onSelect(v);

            btn.innerHTML = `
                <div class="mukholafah-nama">
                    ${namaBersih}
                    ${isBerat ? '<br><small style="color:#d32f2f; font-weight:800;">❗ Pelanggaran Berat</small>' : ''}
                </div>
                <div class="mukholafah-poin">${isBerat ? 'Pilih' : v.poin + ' P'}</div>
            `;
            container.appendChild(btn);
        });
    },

    renderMukholafahChecklist(container, violationTypes, selectedIds = []) {
        container.innerHTML = '';

        // Saring: 
        // 1. Jangan munculkan yang mengandung kata 'Ghoib' atau 'Tidak Ikut' (Redundan di sesi absen)
        // 2. Jangan munculkan kategori 'luar' (Khusus input manual)
        const filtered = violationTypes.filter(v => {
            const n = v.nama.toLowerCase();
            const isRedundant = n.includes('ghoib') || n.includes('tidak ikut');
            return !isRedundant && v.kategori !== 'luar';
        });
        if (filtered.length === 0) {
            container.innerHTML = '<div class="empty-state">Tidak ada tambahan pelanggaran untuk kegiatan ini.</div>';
            return;
        }

        filtered.forEach(v => {
            const label = document.createElement('label');
            label.className = 'checklist-item';
            
            const isChecked = selectedIds.includes(v.id);

            label.innerHTML = `
                <input type="checkbox" value="${v.id}" data-poin="${v.poin}" ${isChecked ? 'checked' : ''} onchange="app.toggleViolationSelection(this)">
                <div class="checklist-info">
                    <div class="checklist-nama">${this.cleanName(v.nama)}</div>
                    <div class="checklist-poin">${v.poin} P</div>
                </div>
            `;
            container.appendChild(label);
        });
    },
    async renderListSantriGrouped(santriList, perizinanMap, jenisKegiatan = 'umum', existingAbsenMap = null) {
        const listIkhwan = document.getElementById('list-ikhwan');
        const listAkhwat = document.getElementById('list-akhwat');

        // Ambil wrapper grup untuk kontrol visibilitas
        const wrapIkhwan = listIkhwan.closest('.group-wrapper');
        const wrapAkhwat = listAkhwat.closest('.group-wrapper');

        listIkhwan.innerHTML = '';
        listAkhwat.innerHTML = '';

        const ikhwan = santriList.filter(s => s.JK === 'L');
        const akhwat = santriList.filter(s => s.JK === 'P');

        // Logika tampilan otomatis jika salah satu kosong (karena difilter)
        if (ikhwan.length > 0 && akhwat.length === 0) {
            wrapIkhwan.style.display = 'block';
            wrapIkhwan.querySelector('.group-header').style.display = 'none'; 
            wrapIkhwan.querySelector('.group-content').style.display = 'block'; 
            wrapAkhwat.style.display = 'none';
        } else if (akhwat.length > 0 && ikhwan.length === 0) {
            wrapAkhwat.style.display = 'block';
            wrapAkhwat.querySelector('.group-header').style.display = 'none'; 
            wrapAkhwat.querySelector('.group-content').style.display = 'block'; 
            wrapIkhwan.style.display = 'none';
        } else {
            wrapIkhwan.style.display = 'block';
            wrapIkhwan.querySelector('.group-header').style.display = 'flex';
            wrapIkhwan.querySelector('.group-content').style.display = 'none';
            wrapAkhwat.style.display = 'block';
            wrapAkhwat.querySelector('.group-header').style.display = 'flex';
            wrapAkhwat.querySelector('.group-content').style.display = 'none';
        }

        const opsiDropdown = DROPDOWN_MAP.umum;

        // Fungsi untuk membuat baris Bulk Action
        const createBulkRow = (gender) => {
            const row = document.createElement('div');
            row.className = 'bulk-row';
            let optionsHtml = '<option value="IGNORE">- Set Semua -</option>';
            optionsHtml += '<option value="">❌ Kosongkan Semua</option>';
            opsiDropdown.forEach(opsi => {
                optionsHtml += `<option value="${opsi.status}">${opsi.label}</option>`;
            });

            row.innerHTML = `
                <span>⚡ Isi Semua :</span>
                <select class="bulk-select" onchange="UI.setBulkStatus('${gender}', this.value)">
                    ${optionsHtml}
                </select>
            `;
            return row;
        };

        listIkhwan.appendChild(createBulkRow('L'));
        listAkhwat.appendChild(createBulkRow('P'));

        santriList.forEach(santri => {
            const isPulang = perizinanMap.has(santri.id);
            const existingStatus = existingAbsenMap ? existingAbsenMap.get(santri.id) : null;
            
            const row = document.createElement('div');
            row.className = 'santri-row';

            let opsiHtml = '<option value="">-</option>';
            if (isPulang) {
                opsiHtml = '<option value="pulang" selected>Pulang</option>';
            } else {
                opsiDropdown.forEach(opsi => {
                    const isSelected = existingStatus === opsi.status;
                    opsiHtml += `<option value="${opsi.status}" ${isSelected ? 'selected' : ''}>${opsi.label}</option>`;
                });
            }

            row.innerHTML = `
                <div class="santri-nama">${santri.nama_lengkap}</div>
                <div style="display:flex; gap:8px; align-items:center;">
                    <button class="btn-mukholafah" 
                        id="btn-v-${santri.id}"
                        onclick="app.bukaModalMukholafah('${santri.id}', '${santri.nama_lengkap}')"
                        ${isPulang ? 'disabled' : ''}>⚠️</button>
                    <select class="status-select-minimal" 
                        data-santri-id="${santri.id}"
                        ${isPulang ? 'disabled' : ''}>
                        ${opsiHtml}
                    </select>
                </div>
            `;

            // Tambahkan style color awal & event change
            const sel = row.querySelector('select');
            this.updateSelectStyle(sel);
            sel.addEventListener('change', (e) => {
                this.updateSelectStyle(e.target);
                if (e.target.value === 'ghoib') app.autoSelectGhoib(santri.id);
            });

            if (santri.JK === 'L') {
                listIkhwan.appendChild(row);
            } else {
                listAkhwat.appendChild(row);
            }
        });
    },

    setBulkStatus(gender, statusValue) {
        if (statusValue === 'IGNORE') return;
        const listId = gender === 'L' ? 'list-ikhwan' : 'list-akhwat';
        const container = document.getElementById(listId);
        const selects = container.querySelectorAll('.status-select-minimal:not(:disabled)');
        selects.forEach(sel => {
            sel.value = statusValue;
            this.updateSelectStyle(sel);
            if (statusValue === 'ghoib') {
                const sid = sel.getAttribute('data-santri-id');
                app.autoSelectGhoib(sid);
            }
        });
        container.querySelector('.bulk-select').value = 'IGNORE';
    },

    updateSelectStyle(el) {
        el.classList.remove('status-hadir', 'status-ghoib', 'status-sakit', 'status-izin', 'status-pulang');
        if (!el.value) return;
        el.classList.add('status-' + el.value);
    },

    // ==============================================================
    // RENDER LAPORAN (Rekap Pribadi)
    // ==============================================================
    renderLaporanPribadi(container, records) {
        if (!records || records.length === 0) {
            container.innerHTML = '<div class="empty-state">Tidak ada data absensi untuk santri ini.</div>';
            return;
        }

        let html = `
            <table style="width:100%; border-collapse:collapse; background:white; border-radius:12px; overflow:hidden; box-shadow:0 2px 8px rgba(0,0,0,0.05);">
                <thead style="background:#f1f5f3; color:var(--primary-dark); border-bottom:2px solid #e0eadd;">
                    <tr>
                        <th style="padding:14px 12px; text-align:left; font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px;">Tanggal</th>
                        <th style="padding:14px 12px; text-align:left; font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px;">Kegiatan</th>
                        <th style="padding:14px 12px; text-align:center; font-size:0.85rem; text-transform:uppercase; letter-spacing:0.5px;">Status</th>
                    </tr>
                </thead>
                <tbody>
        `;

        records.sort((a,b) => new Date(b.tanggal) - new Date(a.tanggal)).forEach(r => {
            const tgl = new Date(r.tanggal).toLocaleDateString('id-ID', { day:'numeric', month:'short' });
            let statusBadge = `<span style="padding:4px 8px; border-radius:50px; font-size:0.75rem; font-weight:700; background:#eee;">${r.status}</span>`;
            
            if(r.status === 'hadir') statusBadge = `<span style="padding:4px 8px; border-radius:50px; font-size:0.75rem; font-weight:700; background:#e8f5e9; color:#2e7d32;">Hadir</span>`;
            if(r.status === 'ghoib' || r.status === 'alpa') statusBadge = `<span style="padding:4px 8px; border-radius:50px; font-size:0.75rem; font-weight:700; background:#8b0000; color:#ffffff;">Ghoib</span>`;
            if(r.status === 'izin' || r.status === 'sakit') statusBadge = `<span style="padding:4px 8px; border-radius:50px; font-size:0.75rem; font-weight:700; background:#fff3e0; color:#ef6c00;">${r.status}</span>`;

            html += `
                <tr style="border-bottom:1px solid #eee;">
                    <td style="padding:12px; font-size:0.85rem;">${tgl}</td>
                    <td style="padding:12px; font-size:0.85rem; font-weight:600;">${r.kegiatan?.nama_kegiatan || 'Umum'}</td>
                    <td style="padding:12px; text-align:center;">${statusBadge}</td>
                </tr>
            `;
        });

        html += '</tbody></table>';
        container.innerHTML = html;
    },

    renderAdminList(container, admins) {
        container.innerHTML = '';
        if (!admins || admins.length === 0) {
            container.innerHTML = '<div style="font-size:0.8rem; color:#999; text-align:center;">Tidak ada admin lain yang terdaftar.</div>';
            return;
        }

        admins.forEach(admin => {
            const row = document.createElement('div');
            row.style.display = 'flex';
            row.style.alignItems = 'center';
            row.style.padding = '10px 0';
            row.style.borderBottom = '1px solid #f9f9f9';
            
            const icon = admin.JK === 'P' ? '🧕' : '👳';
            
            row.innerHTML = `
                <span style="font-size: 1.2rem; margin-right: 12px;">${icon}</span>
                <span style="font-size: 0.9rem; font-weight: 600; color: var(--primary-dark);">${admin.nama_lengkap}</span>
            `;
            container.appendChild(row);
        });
    },

    switchView(targetId) {
        document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
        document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
        const target = document.getElementById(targetId);
        if (target) target.classList.add('active');
        const link = document.querySelector(`[data-target="${targetId}"]`);
        if (link) link.classList.add('active');
    }
};