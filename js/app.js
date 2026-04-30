// ==============================================================
// APP.JS - LOGIKA UTAMA APLIKASI
// ==============================================================

const app = {
    currentKegiatan: null,
    currentTanggal: null,
    currentPantauTanggal: null, 
    currentSantriTanggal: null, // Tanggal aktif di tab Santri (Harian)
    currentSantriManualPelanggaran: null,
    violationState: new Map(), // Map<santriId, Set<violationId>>
    
    // Cache & State untuk Laporan
    allSantriCache: [],
    santriLookup: new Map(), // Map<id, object> untuk lookup cepat
    allSantriPoin: [],
    filterState: {
        search: '',
        gender: 'all',
        halaqah: 'all',
        range: 'today'
    },
    filterPoinState: {
        search: '',
        gender: 'all',
        halaqah: 'all'
    },
    filterManualState: {
        search: '',
        gender: 'all',
        halaqah: 'all'
    },

    async init() {
        // Cek status login
        const user = await ApiService.getCurrentUser();
        if (!user) {
            this.showLogin();
        } else {
            this.hideLogin();
            this.startApp();
        }
        this.setupAuthListeners();
    },

    showLogin() {
        document.getElementById('view-login').classList.add('active');
        document.querySelector('.bottom-nav').style.display = 'none';
    },

    hideLogin() {
        const loginEl = document.getElementById('view-login');
        loginEl.classList.remove('active');
        loginEl.style.display = 'none'; // Override inline style agar benar-benar hilang
        document.querySelector('.bottom-nav').style.display = 'flex';
    },

    async startApp() {
        this.currentPantauTanggal = this.formatDateISO(new Date());
        this.currentSantriTanggal = this.formatDateISO(new Date());
        this.setupEventListeners();

        this.updateDateDisplay('display-date-main', this.currentPantauTanggal);
        this.updateDateDisplay('display-date-santri', this.currentSantriTanggal);

        const { data: sData } = await ApiService.getAllSantri();
        this.allSantriCache = sData || [];
        this.refreshSantriLookup();

        await this.loadPantauData();
        await this.loadPoinData();
        await this.initLaporanTab();
    },

    setupAuthListeners() {
        const form = document.getElementById('form-login');
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const email = document.getElementById('login-email').value;
            const password = document.getElementById('login-password').value;
            const btn = document.getElementById('btn-submit-login');
            const errEl = document.getElementById('login-error');

            btn.disabled = true; btn.innerText = 'Memverifikasi...';
            errEl.style.display = 'none';

            const { data, error } = await ApiService.login(email, password);

            if (error) {
                errEl.innerText = "Email atau Password salah!";
                errEl.style.display = 'block';
                btn.disabled = false; btn.innerText = 'Masuk Sekarang';
            } else {
                this.hideLogin();
                this.startApp();
            }
        });

        document.getElementById('btn-google-login').addEventListener('click', async () => {
            const { error } = await ApiService.loginWithGoogle();
            if (error) {
                alert("Gagal login: " + error.message);
            }
        });
    },
    updateDateDisplay(elementId, dateISO) {
        const el = document.getElementById(elementId);
        if (!el) return;
        const dateObj = new Date(dateISO);
        el.innerText = dateObj.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    },

    refreshSantriLookup() {
        this.santriLookup.clear();
        this.allSantriCache.forEach(s => this.santriLookup.set(s.id, s));
    },

    setupEventListeners() {
        // Navigasi View
        document.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const target = link.getAttribute('data-target');
                UI.switchView(target);
                if (target === 'view-absen') this.loadPantauData();
                if (target === 'view-santri') this.initLaporanTab();
                if (target === 'view-poin') this.loadPoinData();
            });
        });

        // Event Pantau (Navigasi Tanggal)
        document.getElementById('btn-refresh-pantau').addEventListener('click', () => this.loadPantauData());
        document.getElementById('btn-logout').addEventListener('click', async () => {
            if (confirm("Keluar dari aplikasi?")) {
                await ApiService.logout();
                window.location.reload(); // Refresh untuk kembali ke layar login bersih
            }
        });
        document.getElementById('btn-semua-kegiatan').addEventListener('click', () => this.bukaKatalogKegiatan());
        document.getElementById('btn-tutup-katalog').addEventListener('click', () => {
            document.getElementById('modal-semua-kegiatan').style.display = 'none';
        });
        document.getElementById('btn-prev-date').addEventListener('click', () => this.changePantauDate(-1));
        document.getElementById('btn-next-date').addEventListener('click', () => this.changePantauDate(1));
        document.getElementById('pantau-date-picker').addEventListener('change', (e) => {
            this.currentPantauTanggal = e.target.value;
            this.updateDateDisplay('display-date-main', this.currentPantauTanggal);
            this.loadPantauData();
        });

        document.getElementById('btn-tutup-modal').addEventListener('click', () => {
            document.getElementById('modal-input-absen').style.display = 'none';
        });
        document.getElementById('btn-tutup-modal-lihat').addEventListener('click', () => {
            document.getElementById('modal-lihat-absen').style.display = 'none';
        });
        document.getElementById('btn-simpan-absen').addEventListener('click', () => this.simpanAbsen());

        document.getElementById('btn-ubah-absen-sesi').addEventListener('click', () => this.ubahAbsensiSesi());

        // Event Poin
        document.getElementById('btn-input-pelanggaran').addEventListener('click', () => this.bukaModalInputPelanggaran());
        document.getElementById('btn-tutup-input-pelanggaran').addEventListener('click', () => {
            document.getElementById('modal-input-pelanggaran').style.display = 'none';
        });
        document.getElementById('search-santri-pelanggaran').addEventListener('input', (e) => {
            this.filterManualState.search = e.target.value.toLowerCase();
            this.applyManualSantriFilter();
        });

        document.querySelectorAll('[data-gender-manual]').forEach(chip => {
            chip.addEventListener('click', () => {
                document.querySelectorAll('[data-gender-manual]').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                this.filterManualState.gender = chip.getAttribute('data-gender-manual');
                this.applyManualSantriFilter();
            });
        });

        document.getElementById('btn-tutup-modal-poin').addEventListener('click', () => {
            document.getElementById('modal-detail-poin').style.display = 'none';
        });

        document.getElementById('btn-tutup-riwayat-kegiatan').addEventListener('click', () => {
            document.getElementById('modal-riwayat-kegiatan').style.display = 'none';
        });

        document.getElementById('btn-buka-aturan').addEventListener('click', () => this.loadInfoData('aturan'));
        document.getElementById('btn-tutup-aturan').addEventListener('click', () => {
            document.getElementById('modal-aturan-poin').style.display = 'none';
        });

        document.getElementById('search-poin-santri').addEventListener('input', (e) => {
            this.filterPoinState.search = e.target.value.toLowerCase();
            this.applyPoinFilter();
        });

        document.querySelectorAll('[data-gender-poin]').forEach(chip => {
            chip.addEventListener('click', () => {
                document.querySelectorAll('[data-gender-poin]').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                this.filterPoinState.gender = chip.getAttribute('data-gender-poin');
                this.applyPoinFilter();
            });
        });

        // Event Tab Santri (Laporan)
        document.getElementById('search-santri').addEventListener('input', (e) => {
            this.filterState.search = e.target.value.toLowerCase();
            this.applySantriFilter();
        });

        document.querySelectorAll('#filter-gender .chip').forEach(chip => {
            chip.addEventListener('click', () => {
                document.querySelectorAll('#filter-gender .chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                this.filterState.gender = chip.getAttribute('data-gender');
                this.applySantriFilter();
            });
        });

        document.querySelectorAll('#laporan-periode-chips .chip').forEach(chip => {
            chip.addEventListener('click', () => {
                document.querySelectorAll('#laporan-periode-chips .chip').forEach(c => c.classList.remove('active'));
                chip.classList.add('active');
                const range = chip.getAttribute('data-range');
                this.filterState.range = range;
                document.getElementById('santri-date-nav-box').style.display = (range === 'today') ? 'flex' : 'none';
                document.getElementById('laporan-custom-date').style.display = (range === 'custom') ? 'grid' : 'none';
            });
        });

        document.getElementById('btn-santri-prev').addEventListener('click', () => this.changeSantriDate(-1));
        document.getElementById('btn-santri-next').addEventListener('click', () => this.changeSantriDate(1));
        document.getElementById('santri-date-picker').addEventListener('change', (e) => {
            this.currentSantriTanggal = e.target.value;
            this.updateDateDisplay('display-date-santri', this.currentSantriTanggal);
        });

        document.getElementById('btn-generate-laporan').addEventListener('click', () => this.generateLaporan());
        document.getElementById('btn-kembali-laporan').addEventListener('click', () => {
            document.getElementById('laporan-hasil').style.display = 'none';
            document.getElementById('laporan-filter').style.display = 'block';
        });
    },

    // ==============================================================
    // LOGIKA PANTAU ABSENSI (DYNAMIC)
    // ==============================================================
    changePantauDate(days) {
        const d = new Date(this.currentPantauTanggal);
        d.setDate(d.getDate() + days);
        this.currentPantauTanggal = this.formatDateISO(d);
        this.updateDateDisplay('display-date-main', this.currentPantauTanggal);
        this.loadPantauData();
    },

    async loadPantauData() {
        const container = document.getElementById('pantau-container');
        const datePicker = document.getElementById('pantau-date-picker');
        const displayMain = document.getElementById('display-date-main');
        
        container.innerHTML = '<div class="empty-state">Menganalisis jadwal...</div>';
        
        const selectedDate = this.currentPantauTanggal;
        if (datePicker) datePicker.value = selectedDate;
        
        const dateObj = new Date(selectedDate);
        if (displayMain) {
            displayMain.innerText = dateObj.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
        }

        try {
            const hariAngka = dateObj.getDay() + 1;
            // OPTIMASI: Tidak perlu join santri di sini, kita hanya butuh info siapa yang sudah diabsen
            const [resKegiatan, resAbsen] = await Promise.all([
                ApiService.getKegiatanHariIni(hariAngka),
                _supabase.from('absensi').select('kegiatan_id, santri_id, waktu_absen').eq('tanggal', selectedDate)
            ]);

            if (resKegiatan.error) throw resKegiatan.error;

            const absensiMap = new Map();
            (resAbsen.data || []).forEach(a => {
                const s = this.santriLookup.get(a.santri_id);
                const jk = s ? s.JK : 'L';
                const key = `${a.kegiatan_id}_${jk}`;
                if (!absensiMap.has(key)) absensiMap.set(key, a.waktu_absen);
            });

            const processed = (resKegiatan.data || []).map(k => {
                const isPisah = String(k['pisah/menyatu']) == '0' || String(k['pisah/menyatu']).toLowerCase() === 'pisah';
                if (isPisah) {
                    const waktuL = absensiMap.get(`${k.id}_L`);
                    const waktuP = absensiMap.get(`${k.id}_P`);
                    return {
                        ...k, is_pisah: true, sudah_absen_l: !!waktuL, sudah_absen_p: !!waktuP,
                        waktu_display_l: waktuL ? new Date(waktuL).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.',':') : '',
                        waktu_display_p: waktuP ? new Date(waktuP).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.',':') : ''
                    };
                } else {
                    const waktuL = absensiMap.get(`${k.id}_L`);
                    const waktuP = absensiMap.get(`${k.id}_P`);
                    const waktuAbsen = waktuL || waktuP;
                    return {
                        ...k, is_pisah: false, sudah_absen: !!waktuAbsen,
                        waktu_display: waktuAbsen ? new Date(waktuAbsen).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.',':') : ''
                    };
                }
            });

            UI.renderPantauList(container, processed, selectedDate);
        } catch (err) {
            console.error(err);
            container.innerHTML = '<div class="empty-state">Gagal memuat data. Periksa koneksi internet Anda.</div>';
        }
    },

    async bukaKatalogKegiatan() {
        const modal = document.getElementById('modal-semua-kegiatan');
        const container = document.getElementById('container-katalog-list');
        
        container.innerHTML = '<div class="empty-state">Memuat katalog...</div>';
        modal.style.display = 'block';

        try {
            const { data, error } = await ApiService.getAllKegiatan();
            if (error) throw error;
            UI.renderKatalogKegiatan(container, data);
        } catch (err) {
            container.innerHTML = '<div class="empty-state">Gagal memuat katalog.</div>';
        }
    },

    async loadInfoData(type = 'aturan') {
        const container = document.getElementById('container-aturan-content');
        if (!container) return;
        
        document.getElementById('modal-aturan-poin').style.display = 'block';
        container.innerHTML = '<div class="empty-state">Memuat aturan...</div>';
        
        try {
            const { data, error } = await ApiService.getJenisPelanggaran();
            if (error) throw error;
            UI.renderInfoAturanPoin(container, data);
            
            // Tambahkan catatan hukuman berat di bawah tabel
            const div = document.createElement('div');
            div.style.marginTop = '20px';
            div.style.padding = '15px';
            div.style.background = '#fdf2f2';
            div.style.borderRadius = '12px';
            div.style.border = '1px solid #f8d7da';
            div.innerHTML = `
                <h3 style="font-size:1rem; color:#d32f2f; margin-bottom:10px;">🛡️ Tahapan Hukuman Berat</h3>
                <div style="font-size:0.85rem; line-height:1.6; color:#333;">
                    <strong>Ikhwan:</strong> 1. Botak, 2. SP, 3. Ortu, 4. DO<br>
                    <strong>Akhwat:</strong> 1. Kerudung Warna, 2. SP, 3. Ortu, 4. DO
                </div>
            `;
            container.appendChild(div);
        } catch (err) {
            container.innerHTML = '<div class="empty-state">Gagal memuat informasi.</div>';
        }
    },

    async bukaModalLihatAbsen(kegiatanId, tanggal, gender, namaKegiatan) {
        this.currentViewContext = { kegiatanId, tanggal, gender, namaKegiatan };
        const modal = document.getElementById('modal-lihat-absen');
        const container = document.getElementById('container-detail-absensi-list');
        let sub = new Date(tanggal).toLocaleDateString('id-ID', { day:'numeric', month:'long', year:'numeric' });
        if (gender === 'L') sub += ' • Ikhwan';
        if (gender === 'P') sub += ' • Akhwat';
        document.getElementById('modal-lihat-judul').innerText = namaKegiatan;
        document.getElementById('modal-lihat-sub').innerText = sub;
        container.innerHTML = '<div class="empty-state">Memuat detail...</div>';
        modal.style.display = 'block';
        try {
            // OPTIMASI: Hanya ambil status & santri_id, mapping nama dilakukan di lokal
            let query = _supabase.from('absensi').select('status, santri_id').eq('kegiatan_id', kegiatanId).eq('tanggal', tanggal);
            const { data, error } = await query;
            if (error) throw error;

            // Mapping nama dari cache lokal
            const enrichedData = data.map(d => {
                const s = this.santriLookup.get(d.santri_id);
                return {
                    status: d.status,
                    santri: s || { nama_lengkap: 'Santri Tidak Dikenal', JK: 'L' }
                };
            });

            const filteredData = gender ? enrichedData.filter(d => d.santri && d.santri.JK === gender) : enrichedData;
            UI.renderDetailKegiatanAbsen(container, filteredData);
        } catch (err) {
            container.innerHTML = '<div class="empty-state">Gagal memuat detail.</div>';
        }
    },

    // ==============================================================
    // LOGIKA ABSENSI (INPUT)
    // ==============================================================
    async bukaModalAbsen(kegiatanId, tanggal, genderFilter = null, existingAbsenMap = null) {
        // HANYA Clear jika bukan mode edit
        if (!this.isEditMode) {
            this.violationState.clear();
        }
        
        const modal = document.getElementById('modal-input-absen');
        const loader = '<div class="empty-state">Memuat data santri...</div>';
        document.getElementById('list-ikhwan').innerHTML = loader;
        document.getElementById('list-akhwat').innerHTML = loader;
        modal.style.display = 'block';

        try {
            const { data: keg } = await _supabase.from('kegiatan').select('*').eq('id', kegiatanId).single();
            this.currentKegiatan = keg;
            this.currentTanggal = tanggal;

            let judul = keg.nama_kegiatan;
            if (genderFilter === 'L') judul += ' (Ikhwan)';
            if (genderFilter === 'P') judul += ' (Akhwat)';
            
            document.getElementById('modal-judul-kegiatan').innerText = judul;
            document.getElementById('modal-sub-judul').innerText = new Date(tanggal).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });

            const [{ data: allSantri }, { data: pulang }] = await Promise.all([
                ApiService.getSantriByKegiatan(keg), ApiService.getSantriSedangPulang()
            ]);

            const pulangMap = new Map((pulang || []).map(p => [p.santri_id, p.alasan]));
            let filteredSantri = allSantri || [];
            if (genderFilter) filteredSantri = filteredSantri.filter(s => s.JK === genderFilter);

            await UI.renderListSantriGrouped(filteredSantri, pulangMap, keg.jenis_kegiatan || 'umum', existingAbsenMap);
            
            // JIKA MODE EDIT: Update tombol peringatan (⚠️) agar sesuai data lama
            if (this.isEditMode) {
                this.violationState.forEach((vSet, sid) => {
                    this.updateMukholafahButton(sid);
                });
            }
        } catch (err) {
            alert("Gagal memuat detail kegiatan.");
            modal.style.display = 'none';
        }
    },

    async simpanAbsen() {
        const btn = document.getElementById('btn-simpan-absen');
        const statusSelects = document.querySelectorAll('.status-select-minimal');
        const baris = Array.from(statusSelects).map(sel => {
            const sid = sel.getAttribute('data-santri-id');
            const status = sel.value;
            return status ? { sid, status } : null;
        }).filter(item => item !== null);

        if (baris.length === 0) return alert("Isi absensi minimal satu santri!");
        btn.disabled = true; btn.innerText = 'Menyimpan...';

        try {
            // JIKA DALAM MODE EDIT: Hapus data lama terlebih dahulu
            if (this.isEditMode && this.sidsToCleanup) {
                await ApiService.deletePelanggaranOtomatis(this.currentKegiatan.id, this.currentTanggal, this.sidsToCleanup);
                await ApiService.deleteAbsensiSesi(this.currentKegiatan.id, this.currentTanggal, this.sidsToCleanup);
                this.isEditMode = false;
                this.sidsToCleanup = null;
            }

            // 1. Simpan Absensi Utama
            const dataAbsensi = baris.map(b => ({
                tanggal: this.currentTanggal, kegiatan_id: this.currentKegiatan.id, santri_id: b.sid, status: b.status, waktu_absen: new Date().toISOString()
            }));
            const { data: insertedAbsen, error: errAbsen } = await _supabase.from('absensi').insert(dataAbsensi).select();
            if (errAbsen) throw errAbsen;

            // Map untuk memudahkan ambil ID absensi berdasarkan santri_id
            const absenIdMap = new Map((insertedAbsen || []).map(a => [a.santri_id, a.id]));

            // 2. Persiapkan Pelanggaran
            const { data: allV } = await ApiService.getJenisPelanggaran();
            const dataPelanggaran = [];
            const timestamp = new Date().toISOString();

            baris.forEach(b => {
                const currentAbsenId = absenIdMap.get(b.sid);

                // A. Pelanggaran dari Checklist (⚠️)
                const vSet = this.violationState.get(b.sid);
                if (vSet) {
                    vSet.forEach(vId => {
                        const vType = allV.find(t => String(t.id) === String(vId));
                        dataPelanggaran.push({
                            santri_id: b.sid, jenis_pelanggaran_id: vId, poin: vType ? vType.poin : 0,
                            tanggal: this.currentTanggal, kegiatan_id: this.currentKegiatan.id,
                            waktu_pelanggaran: timestamp, status: 'belum',
                            absensi_id: currentAbsenId
                        });
                    });
                }

                // B. Otomatisasi Ghoib jika status 'ghoib'
                if (b.status === 'ghoib') {
                    const ghoibType = allV.find(v => 
                        v.nama.toLowerCase().includes('ghoib') && 
                        v.jenis_kegiatan === this.currentKegiatan.jenis_kegiatan
                    );
                    if (ghoibType) {
                        dataPelanggaran.push({
                            santri_id: b.sid, jenis_pelanggaran_id: ghoibType.id, poin: ghoibType.poin,
                            tanggal: this.currentTanggal, kegiatan_id: this.currentKegiatan.id,
                            waktu_pelanggaran: timestamp, status: 'belum',
                            absensi_id: currentAbsenId
                        });
                    }
                }
            });

            if (dataPelanggaran.length > 0) {
                const { error: errPel } = await ApiService.saveBatchPelanggaran(dataPelanggaran);
                if (errPel) throw errPel;
            }

            alert("✅ Absensi & Pelanggaran berhasil disimpan!");
            document.getElementById('modal-input-absen').style.display = 'none';
            this.loadPantauData();
        } catch (err) { alert("Gagal: " + err.message); }
        finally { btn.disabled = false; btn.innerText = 'Simpan Absensi'; }
    },

    // --- LOGIKA MUKHOLAFAH GANDA ---
    async bukaModalMukholafah(santriId, nama) {
        this.currentSantriIdMukholafah = santriId;
        document.getElementById('mukholafah-santri-name').innerText = nama;
        const container = document.getElementById('list-opsi-mukholafah');
        container.innerHTML = '<div class="empty-state">Memuat...</div>';
        const modal = document.getElementById('modal-mukholafah');
        modal.classList.add('active');
        
        const { data: allV } = await ApiService.getJenisPelanggaran();
        
        // Ambil info santri untuk tahu JK-nya
        const santri = this.santriLookup.get(santriId);
        const jk = santri ? santri.JK : null;

        // Saring: 
        // 1. Kategori bukan 'luar'
        // 2. Jenis kegiatan cocok atau null
        // 3. Khusus_jk cocok (L/P) atau null (untuk keduanya)
        const filtered = allV.filter(v => 
            v.kategori !== 'luar' &&
            (v.jenis_kegiatan === this.currentKegiatan.jenis_kegiatan || !v.jenis_kegiatan) &&
            (!v.khusus_jk || v.khusus_jk === jk)
        );
        
        const selected = Array.from(this.violationState.get(santriId) || []);
        UI.renderMukholafahChecklist(container, filtered, selected);
    },
    tutupModalMukholafah() {
        document.getElementById('modal-mukholafah').classList.remove('active');
        this.updateMukholafahButton(this.currentSantriIdMukholafah);
    },
    toggleViolationSelection(input) {
        const sid = this.currentSantriIdMukholafah;
        if (!this.violationState.has(sid)) this.violationState.set(sid, new Set());
        const vSet = this.violationState.get(sid);
        if (input.checked) vSet.add(input.value); else vSet.delete(input.value);
    },
    updateMukholafahButton(sid) {
        const btn = document.getElementById(`btn-v-${sid}`);
        if (!btn) return;
        const vSet = this.violationState.get(sid);
        if (vSet && vSet.size > 0) { btn.style.background = '#d32f2f'; btn.style.color = 'white'; btn.innerText = `⚠️ (${vSet.size})`; }
        else { btn.style.background = '#fff8e1'; btn.style.color = '#f9a825'; btn.innerText = '⚠️'; }
    },

    // ==============================================================
    // LOGIKA TAB SANTRI (LAPORAN)
    // ==============================================================
    async initLaporanTab() {
        const dp = document.getElementById('santri-date-picker');
        if (dp) dp.value = this.currentSantriTanggal;
        const { data: santri } = await ApiService.getAllSantri();
        if (!santri) return;
        this.allSantriCache = santri;
        const halaqahs = [...new Set(santri.map(s => s.halaqah_id).filter(h => h))].sort();
        const hContainer = document.getElementById('filter-halaqah');
        if (hContainer.children.length <= 1) {
            halaqahs.forEach(h => {
                const chip = document.createElement('div'); chip.className = 'chip'; chip.textContent = `Halaqah ${h}`; chip.setAttribute('data-halaqah', h);
                chip.onclick = () => { document.querySelectorAll('#filter-halaqah .chip').forEach(c => c.classList.remove('active')); chip.classList.add('active'); this.filterState.halaqah = h; this.applySantriFilter(); };
                hContainer.appendChild(chip);
            });
        }
        document.querySelector('[data-halaqah="all"]').onclick = () => {
            document.querySelectorAll('#filter-halaqah .chip').forEach(c => c.classList.remove('active'));
            document.querySelector('[data-halaqah="all"]').classList.add('active');
            this.filterState.halaqah = 'all'; this.applySantriFilter();
        };
        this.applySantriFilter();
    },

    applySantriFilter() {
        const listContainer = document.getElementById('laporan-list-santri');
        const filtered = this.allSantriCache.filter(s => {
            const matchSearch = s.nama_lengkap.toLowerCase().includes(this.filterState.search);
            const matchGender = this.filterState.gender === 'all' || s.JK === this.filterState.gender;
            const matchHalaqah = this.filterState.halaqah === 'all' || s.halaqah_id === this.filterState.halaqah;
            return matchSearch && matchGender && matchHalaqah;
        });
        
        UI.renderListSantriLaporan(listContainer, filtered);
    },

    changeSantriDate(days) {
        const d = new Date(this.currentSantriTanggal); d.setDate(d.getDate() + days);
        this.currentSantriTanggal = this.formatDateISO(d);
        
        const picker = document.getElementById('santri-date-picker');
        if (picker) picker.value = this.currentSantriTanggal;
        this.updateDateDisplay('display-date-santri', this.currentSantriTanggal);
    },

    async generateLaporan() {
        const sid = document.getElementById('btn-generate-laporan').getAttribute('data-santri-id');
        const sNama = document.getElementById('btn-generate-laporan').getAttribute('data-santri-nama');
        if (!sid) return alert("Pilih santri terlebih dahulu!");
        let tglMulai, tglSelesai; const range = this.filterState.range;
        if (range === 'today') { tglMulai = tglSelesai = this.currentSantriTanggal; }
        else if (range === 'week') { const dates = this.getPondokWeekRange(); tglMulai = dates.start; tglSelesai = dates.end; }
        else { tglMulai = document.getElementById('laporan-mulai').value; tglSelesai = document.getElementById('laporan-selesai').value; if (!tglMulai || !tglSelesai) return alert("Pilih rentang tanggal kustom!"); }
        const container = document.getElementById('tabel-laporan-container');
        document.getElementById('laporan-filter').style.display = 'none'; document.getElementById('laporan-hasil').style.display = 'block';
        document.getElementById('laporan-hasil-sub').innerText = `${sNama} (${tglMulai === tglSelesai ? tglMulai : tglMulai + ' s/d ' + tglSelesai})`;
        container.innerHTML = '<div class="empty-state">Memuat riwayat...</div>';
        try {
            const { data, error } = await _supabase.from('absensi').select('*, kegiatan(nama_kegiatan)').eq('santri_id', sid).gte('tanggal', tglMulai).lte('tanggal', tglSelesai).order('tanggal', { ascending: false });
            if (error) throw error; UI.renderLaporanPribadi(container, data);
        } catch (err) { container.innerHTML = '<div class="empty-state">Gagal memuat laporan.</div>'; }
    },

    getPondokWeekRange() {
        const now = new Date(); const day = now.getDay(); const diffToSat = (day + 1) % 7; 
        const start = new Date(now); start.setDate(now.getDate() - diffToSat);
        const end = new Date(start); end.setDate(start.getDate() + 6);
        return { start: this.formatDateISO(start), end: this.formatDateISO(end) };
    },

    // ==============================================================
    // LOGIKA POIN KEDISIPLINAN
    // ==============================================================
    async loadPoinData() {
        const container = document.getElementById('list-skor-santri');
        container.innerHTML = '<div class="empty-state">Memuat data poin...</div>';
        try {
            const { data, error } = await ApiService.getAllSantriDenganPoin();
            if (error) throw error;
            this.allSantriPoin = data;

            // Inisialisasi Filter Halaqah (Hanya jika belum ada)
            const hContainer = document.getElementById('filter-halaqah-poin');
            if (hContainer && hContainer.children.length <= 1) {
                const halaqahs = [...new Set(data.map(s => s.halaqah_id).filter(h => h))].sort();
                halaqahs.forEach(h => {
                    const chip = document.createElement('div');
                    chip.className = 'chip';
                    chip.textContent = `Halaqah ${h}`;
                    chip.setAttribute('data-halaqah-poin', h);
                    chip.onclick = () => {
                        document.querySelectorAll('#filter-halaqah-poin .chip').forEach(c => c.classList.remove('active'));
                        chip.classList.add('active');
                        this.filterPoinState.halaqah = h;
                        this.applyPoinFilter();
                    };
                    hContainer.appendChild(chip);
                });
                
                // Event untuk "Semua" di halaqah poin
                const allChip = hContainer.querySelector('[data-halaqah-poin="all"]');
                if (allChip) {
                    allChip.onclick = () => {
                        document.querySelectorAll('#filter-halaqah-poin .chip').forEach(c => c.classList.remove('active'));
                        allChip.classList.add('active');
                        this.filterPoinState.halaqah = 'all';
                        this.applyPoinFilter();
                    };
                }
            }

            this.applyPoinFilter();

            const bahayaCount = data.filter(s => s.poin_aktif >= 100).length;
            const badge = document.getElementById('badge-poin-notif');
            if (badge) { 
                if (bahayaCount > 0) { 
                    badge.innerText = bahayaCount; 
                    badge.style.display = 'block'; 
                } else { 
                    badge.style.display = 'none'; 
                } 
            }
        } catch (err) { container.innerHTML = '<div class="empty-state">Gagal memuat data.</div>'; }
    },

    applyPoinFilter() {
        const container = document.getElementById('list-skor-santri');
        const filtered = this.allSantriPoin.filter(s => {
            const matchSearch = s.nama_lengkap.toLowerCase().includes(this.filterPoinState.search);
            const matchGender = this.filterPoinState.gender === 'all' || s.JK === this.filterPoinState.gender;
            const matchHalaqah = this.filterPoinState.halaqah === 'all' || s.halaqah_id === this.filterPoinState.halaqah;
            return matchSearch && matchGender && matchHalaqah;
        });

        if (filtered.length === 0) {
            container.innerHTML = '<div class="empty-state">Santri tidak ditemukan.</div>';
            return;
        }

        UI.renderSkorPoinList(container, filtered);
    },

    async bukaModalDetailPoin(santri) {
        const modal = document.getElementById('modal-detail-poin');
        const container = document.getElementById('container-detail-poin');
        this.currentSantriPoin = santri;
        document.getElementById('modal-nama-santri-poin').innerText = santri.nama_lengkap;
        document.getElementById('modal-jk-santri-poin').innerText = santri.JK === 'P' ? 'Santriwati (Akhwat)' : 'Santri (Ikhwan)';
        container.innerHTML = '<div class="empty-state">Memuat riwayat...</div>';
        modal.style.display = 'block';
        try {
            const { data, error } = await ApiService.getPelanggaranSantriFull(santri.id);
            if (error) throw error; UI.renderDetailPoinSantri(container, data);
        } catch (err) { container.innerHTML = '<div class="empty-state">Gagal memuat riwayat.</div>'; }
    },

    async prosesTebusan(pelanggaranId, poin) {
        this.currentTebusan = { id: pelanggaranId, poin: poin };
        document.getElementById('sheet-sub-title').innerText = `Poin: ${poin}`;
        const container = document.getElementById('list-opsi-tebusan');
        UI.renderRedemptionOptions(container, poin, this.currentSantriPoin.JK);
        const sheet = document.getElementById('sheet-pilihan-tebusan');
        sheet.style.display = 'block'; setTimeout(() => sheet.classList.add('active'), 10);
    },

    tutupSheetTebusan() {
        const sheet = document.getElementById('sheet-pilihan-tebusan');
        sheet.classList.remove('active'); setTimeout(() => sheet.style.display = 'none', 300);
    },

    async konfirmasiTebusan(keterangan) {
        // Pop-up dihapus sesuai permintaan user agar lebih efisien
        try {
            const { error } = await ApiService.tebusPelanggaran(this.currentTebusan.id, this.currentSantriPoin.id, this.currentTebusan.poin, keterangan);
            if (error) throw error;
            
            this.tutupSheetTebusan();
            const { data: newData } = await ApiService.getPelanggaranSantriFull(this.currentSantriPoin.id);
            UI.renderDetailPoinSantri(document.getElementById('container-detail-poin'), newData);
            this.loadPoinData();
        } catch (err) { 
            console.error("Redemption Error:", err);
            alert("Gagal memproses penebusan: " + (err.message || "Masalah koneksi")); 
        }
    },

    // ==============================================================
    // LOGIKA INPUT PELANGGARAN MANUAL
    // ==============================================================
    async bukaModalInputPelanggaran() {
        const modal = document.getElementById('modal-input-pelanggaran');
        document.getElementById('search-santri-pelanggaran').value = '';
        document.getElementById('form-pilih-pelanggaran').style.display = 'none';
        
        // Reset State Filter Manual
        this.filterManualState = { search: '', gender: 'all', halaqah: 'all' };
        document.querySelectorAll('[data-gender-manual]').forEach(c => c.classList.remove('active'));
        document.querySelector('[data-gender-manual="all"]').classList.add('active');

        // Inisialisasi Filter Halaqah Manual (Hanya jika belum ada)
        const hContainer = document.getElementById('filter-halaqah-manual');
        if (hContainer && hContainer.children.length <= 1) {
            const halaqahs = [...new Set(this.allSantriCache.map(s => s.halaqah_id).filter(h => h))].sort();
            halaqahs.forEach(h => {
                const chip = document.createElement('div');
                chip.className = 'chip';
                chip.textContent = `Halaqah ${h}`;
                chip.setAttribute('data-halaqah-manual', h);
                chip.onclick = () => {
                    document.querySelectorAll('#filter-halaqah-manual .chip').forEach(c => c.classList.remove('active'));
                    chip.classList.add('active');
                    this.filterManualState.halaqah = h;
                    this.applyManualSantriFilter();
                };
                hContainer.appendChild(chip);
            });
            
            const allChip = hContainer.querySelector('[data-halaqah-manual="all"]');
            if (allChip) {
                allChip.onclick = () => {
                    document.querySelectorAll('#filter-halaqah-manual .chip').forEach(c => c.classList.remove('active'));
                    allChip.classList.add('active');
                    this.filterManualState.halaqah = 'all';
                    this.applyManualSantriFilter();
                };
            }
        } else if (hContainer) {
            // Reset active chip jika sudah ada
            document.querySelectorAll('#filter-halaqah-manual .chip').forEach(c => c.classList.remove('active'));
            hContainer.querySelector('[data-halaqah-manual="all"]').classList.add('active');
        }

        modal.style.display = 'block';
        this.applyManualSantriFilter();
    },

    applyManualSantriFilter() {
        const listContainer = document.getElementById('list-santri-pelanggaran');
        const filtered = this.allSantriCache.filter(s => {
            const matchSearch = s.nama_lengkap.toLowerCase().includes(this.filterManualState.search);
            const matchGender = this.filterManualState.gender === 'all' || s.JK === this.filterManualState.gender;
            const matchHalaqah = this.filterManualState.halaqah === 'all' || s.halaqah_id === this.filterManualState.halaqah;
            return matchSearch && matchGender && matchHalaqah;
        });

        if (filtered.length === 0) {
            listContainer.innerHTML = '<div class="empty-state">Santri tidak ditemukan.</div>';
            return;
        }

        UI.renderSantriSelection(listContainer, filtered, (s) => this.pilihSantriPelanggaran(s));
    },

    async pilihSantriPelanggaran(santri) {
        this.currentSantriManualPelanggaran = santri;
        
        // Highlight pilihan di list
        const listContainer = document.getElementById('list-santri-pelanggaran');
        Array.from(listContainer.children).forEach(el => {
            if (el.innerText.includes(santri.nama_lengkap)) el.classList.add('active');
            else el.classList.remove('active');
        });

        const form = document.getElementById('form-pilih-pelanggaran');
        form.style.display = 'block';
        
        const container = document.getElementById('list-opsi-pelanggaran');
        container.innerHTML = '<div class="empty-state">Memuat jenis pelanggaran...</div>';
        
        const { data: allV } = await ApiService.getJenisPelanggaran();
        UI.renderViolationOptions(container, allV, santri.JK, (v) => this.simpanPelanggaranManual(v));
    },

    async simpanPelanggaranManual(vType) {
        const s = this.currentSantriManualPelanggaran;
        if (!confirm(`Catat pelanggaran "${vType.nama}" untuk ${s.nama_lengkap}?`)) return;
        
        const timestamp = new Date().toISOString();
        const data = {
            santri_id: s.id,
            jenis_pelanggaran_id: vType.id,
            poin: vType.poin,
            tanggal: this.formatDateISO(new Date()),
            waktu_pelanggaran: timestamp,
            status: 'belum',
            catatan: 'Input Manual'
        };

        try {
            const { error } = await ApiService.savePelanggaran(data);
            if (error) throw error;
            alert("✅ Pelanggaran berhasil dicatat!");
            document.getElementById('modal-input-pelanggaran').style.display = 'none';
            this.loadPoinData();
        } catch (err) {
            alert("Gagal menyimpan: " + err.message);
        }
    },

    autoSelectGhoib(sid) {
        // Otomatisasi ini sudah ditangani saat simpanAbsen
        // Metode ini disediakan jika di masa depan ingin ada feedback visual langsung
    },

    async ubahAbsensiSesi() {
        const { kegiatanId, tanggal, gender, namaKegiatan } = this.currentViewContext;
        const msg = `Masuk ke mode ubah untuk sesi "${namaKegiatan}"? Data yang sudah ada akan ditampilkan kembali untuk direvisi.`;
        if (!confirm(msg)) return;

        try {
            // 1. Ambil data absensi (Tanpa join santri)
            let query = _supabase.from('absensi').select('santri_id, status').eq('kegiatan_id', kegiatanId).eq('tanggal', tanggal);
            const { data: records } = await query;
            
            let filteredRecords = (records || []);
            // Gabungkan dengan info gender dari cache lokal
            filteredRecords = filteredRecords.map(r => {
                const s = this.santriLookup.get(r.santri_id);
                return { ...r, santri: s };
            });

            if (gender) {
                filteredRecords = filteredRecords.filter(r => r.santri && r.santri.JK === gender);
            }
            
            const finalSids = filteredRecords.map(r => r.santri_id);
            const existingAbsenMap = new Map(filteredRecords.map(r => [r.santri_id, r.status]));

            if (finalSids.length > 0) {
                // 2. Hapus data LAMA (absensi & poin otomatis) SEBELUM input baru disimpan
                // Kita simpan flag bahwa ini adalah mode EDIT
                this.isEditMode = true;
                this.sidsToCleanup = finalSids;
            }

            // 3. Tutup modal lihat, buka modal input dengan PRE-FILL
            document.getElementById('modal-lihat-absen').style.display = 'none';
            this.bukaModalAbsen(kegiatanId, tanggal, gender, existingAbsenMap);
        } catch (err) {
            alert("Gagal memproses mode ubah: " + err.message);
        }
    },

    async hapusPelanggaran(id) {
        if (!confirm("Hapus permanen data pelanggaran ini?")) return;
        try {
            const { error } = await ApiService.deletePelanggaran(id);
            if (error) throw error;
            alert("Terhapus!");
            // Refresh detail jika sedang buka modal detail poin
            if (this.currentSantriPoin) this.bukaModalDetailPoin(this.currentSantriPoin);
            this.loadPoinData();
        } catch (err) { alert("Gagal menghapus."); }
    },

    async batalkanTebusan(id) {
        if (!confirm("Batalkan tebusan? Poin akan aktif kembali.")) return;
        try {
            const { error } = await ApiService.batalkanTebusan(id);
            if (error) throw error;
            alert("Tebusan dibatalkan!");
            if (this.currentSantriPoin) this.bukaModalDetailPoin(this.currentSantriPoin);
            this.loadPoinData();
        } catch (err) { alert("Gagal membatalkan."); }
    },

    async bukaRiwayatKegiatan(kegiatanId, namaKegiatan) {
        const modal = document.getElementById('modal-riwayat-kegiatan');
        const container = document.getElementById('container-riwayat-kegiatan-list');
        
        document.getElementById('riwayat-kegiatan-judul').innerText = namaKegiatan;
        document.getElementById('riwayat-kegiatan-sub').innerText = 'Statistik riwayat per tanggal';
        container.innerHTML = '<div class="empty-state">Menganalisis riwayat...</div>';
        modal.style.display = 'block';

        try {
            const { data, error } = await ApiService.getRiwayatDatesPerKegiatan(kegiatanId);
            if (error) throw error;

            // Kelompokkan data per tanggal & hitung statistik
            // Struktur: { '2026-04-29': { L: { hadir: 0, ghoib: 0, ... }, P: { ... } } }
            const grouped = {};
            (data || []).forEach(row => {
                const tgl = row.tanggal;
                const jk = row.santri ? row.santri.JK : 'L';
                const stat = row.status ? row.status.toLowerCase() : 'hadir';

                if (!grouped[tgl]) {
                    grouped[tgl] = { 
                        L: { hadir:0, ghoib:0, izin:0, sakit:0, total:0 }, 
                        P: { hadir:0, ghoib:0, izin:0, sakit:0, total:0 } 
                    };
                }

                if (stat === 'hadir') grouped[tgl][jk].hadir++;
                else if (stat === 'ghoib' || stat === 'alpa') grouped[tgl][jk].ghoib++;
                else if (stat === 'izin') grouped[tgl][jk].izin++;
                else if (stat === 'sakit') grouped[tgl][jk].sakit++;
                
                grouped[tgl][jk].total++;
            });

            UI.renderRiwayatPerKegiatan(container, grouped, kegiatanId, namaKegiatan);
        } catch (err) {
            container.innerHTML = '<div class="empty-state">Gagal memuat riwayat.</div>';
        }
    },

    async loadProfilData() {
        const container = document.getElementById('list-admin-container');
        if (!container) return;
        
        container.innerHTML = '<div class="empty-state">Memuat daftar admin...</div>';
        
        try {
            const { data, error } = await _supabase.from('santri').select('nama_lengkap, JK').eq('is_admin', true).order('nama_lengkap');
            if (error) throw error;
            UI.renderAdminList(container, data);
        } catch (err) {
            container.innerHTML = '<div class="empty-state">Gagal memuat daftar admin.</div>';
        }
    },

    // ==============================================================
    // UTILS
    // ==============================================================
    formatDateISO(date) {
        const d = new Date(date); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        return d.toISOString().split('T')[0];
    }
};

// Start App
document.addEventListener('DOMContentLoaded', () => app.init());
window.app = app;
window.toggleGroup = (id) => {
    const el = document.getElementById(id); const icon = document.getElementById('icon-' + id); const isHidden = el.style.display === 'none';
    el.style.display = isHidden ? 'block' : 'none'; if (icon) icon.innerText = isHidden ? '▲' : '▼';
};
sHidden ? '▲' : '▼';
};
