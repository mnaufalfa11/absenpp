const ApiService = {
    // --- AUTHENTICATION ---
    async login(email, password) {
        return await _supabase.auth.signInWithPassword({ email, password });
    },

    async loginWithGoogle() {
        return await _supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: 'https://absenppam.muhammad-naufal-fa.workers.dev/'
            }
        });
    },

    async logout() {
        return await _supabase.auth.signOut();
    },

    async getCurrentUser() {
        const { data: { user } } = await _supabase.auth.getUser();
        return user;
    },

    async getKegiatanHariIni(hariAngka) {
        // 1. Tarik SEMUA kegiatan tanpa filter Supabase
        const response = await _supabase.from('kegiatan').select('*').order('urutan', { ascending: true, nullsFirst: false });

        if (response.error) {
            console.error("Supabase Error:", response.error);
            alert("Gagal memuat jadwal dari database: " + response.error.message);
            return response;
        }

        // Cek isi database mentah di Console Browser (Untuk bahan debug)
        console.log("Semua kegiatan mentah dari database:", response.data);

        // 2. Filter menggunakan JavaScript (Lebih aman dari error huruf besar/kecil & NULL)
        const filteredData = response.data.filter(k => {
            // Cek apakah tipenya harian (dijadikan huruf kecil semua agar aman)
            const isHarian = k.tipe_rutinitas && k.tipe_rutinitas.toLowerCase() === 'harian';
            
            // Cek apakah hari_aktif ada isinya dan mengandung angka hari ini
            // Pakai Number() agar aman baik saat Supabase return string ["7"] maupun integer [7]
            const isHariIni = k.hari_aktif && 
                              Array.isArray(k.hari_aktif) && 
                              k.hari_aktif.length > 0 &&
                              k.hari_aktif.some(h => Number(h) === hariAngka);
            
            return isHarian || isHariIni;
        });

        // Kembalikan data yang sudah disaring
        return { data: filteredData, error: null };
    },

    async getSantriByKegiatan(kegiatan) {
        let query = _supabase.from('santri').select('*').eq('status_aktif', true);
        if (kegiatan.jenis_peserta === 'halaqah_spesifik') {
            query = query.eq('halaqah_id', kegiatan.halaqah_id);
        }
        return await query;
    },

    async getSantriSedangPulang() {
        return await _supabase.from('perizinan_pulang')
            .select('santri_id, alasan')
            .eq('status_izin', 'berjalan');
    },

    async saveBatchAbsensi(data) {
        return await _supabase.from('absensi').insert(data);
    },
    
    async getAllSantri() {
        return await _supabase.from('santri')
            .select('id, nama_lengkap, nis, JK, halaqah_id')
            .eq('status_aktif', true)
            .order('nama_lengkap', { ascending: true });
    },

    async getAllKegiatan() {
        return await _supabase.from('kegiatan').select('*').order('urutan');
    },

    async getRiwayatDatesPerKegiatan(kegiatanId) {
        // Ambil tanggal, status, dan info santri(JK) untuk rekap lengkap
        return await _supabase.from('absensi')
            .select('tanggal, status, santri(JK)')
            .eq('kegiatan_id', kegiatanId)
            .order('tanggal', { ascending: false });
    },
    
    async getLaporan(mulai, selesai, kegiatanId) {
        let query = _supabase.from('rekap_absensi_santri').select('*');

        if (mulai) query = query.gte('tanggal', mulai);
        if (selesai) query = query.lte('tanggal', selesai);
        if (kegiatanId) query = query.eq('kegiatan_id', kegiatanId);

        return await query;
    },

async getAbsensiHarian(tanggal) {
        return await _supabase.from('absensi')
            .select(`
                status,
                tanggal,
                santri_id,
                kegiatan_id,
                santri ( nama_lengkap, JK ),
                kegiatan ( nama_kegiatan )
            `)
            .eq('tanggal', tanggal); 
    },

    // ======= FUNGSI SISTEM PELANGGARAN =======

    // Ambil semua jenis pelanggaran (untuk tombol Mukholafah)
    async getJenisPelanggaran() {
        return await _supabase
            .from('jenis_pelanggaran')
            .select('*')
            .order('id', { ascending: true });
    },

    // Simpan satu pelanggaran
    async savePelanggaran(data) {
        return await _supabase.from('pelanggaran').insert(data).select();
    },

    // Simpan banyak pelanggaran sekaligus (dari batch absensi)
    async saveBatchPelanggaran(data) {
        return await _supabase.from('pelanggaran').insert(data);
    },

    // Ambil detail pelanggaran santri tertentu (termasuk yang lunas)
    async getPelanggaranSantriFull(santriId) {
        // Ambil data dari tabel pelanggaran DAN absensi untuk rekonsiliasi
        const [pelRes, absensiRes] = await Promise.all([
            _supabase.from('pelanggaran').select('*, jenis_pelanggaran(nama)').eq('santri_id', santriId).order('waktu_pelanggaran', { ascending: false }),
            _supabase.from('absensi').select('*, kegiatan(nama_kegiatan)').eq('santri_id', santriId).in('status', ['ghoib', 'alpa', 'bolos'])
        ]);

        const violations = pelRes.data || [];
        const attendance = absensiRes.data || [];

        // Gabungkan: Cari data absensi yang BELUM ada di tabel pelanggaran
        // Gunakan absensi_id sebagai kunci unik untuk pengecekan
        const existingAbsensiIds = new Set(violations.filter(v => v.absensi_id).map(v => v.absensi_id));
        
        attendance.forEach(a => {
            if (!existingAbsensiIds.has(a.id)) {
                // Buat objek dummy pelanggaran dari data absensi
                violations.push({
                    id: `temp_${a.id}`, // ID sementara berbasis ID absensi
                    santri_id: santriId,
                    jenis_pelanggaran: { nama: `Ghoib: ${a.kegiatan?.nama_kegiatan || 'Tanpa Nama'}` },
                    poin: 10, // Poin asumsi dasar
                    tanggal: a.tanggal,
                    waktu_pelanggaran: a.waktu_absen,
                    status: 'belum',
                    absensi_id: a.id,
                    catatan: 'Otomatis dari Absensi'
                });
            }
        });

        // Urutkan kembali berdasarkan waktu terbaru
        violations.sort((a, b) => new Date(b.waktu_pelanggaran) - new Date(a.waktu_pelanggaran));

        return { data: violations, error: pelRes.error };
    },

    // Tandai satu pelanggaran sebagai lunas (tanpa pilih jenis tebusan)
    async tebusPelanggaran(pelanggaranId, santriId, poinDitebus, jenisTebusan = 'konfirmasi') {
        let finalPelanggaranId = pelanggaranId;

        // JIKA ID TEMPORARY (berasal dari absensi tapi belum masuk tabel pelanggaran)
        if (String(pelanggaranId).startsWith('temp_')) {
            // Ambil data asli dari ID temp (temp_UUID_ABSENSI)
            const absenId = pelanggaranId.replace('temp_', '');
            
            // 1. Ambil data absensi tersebut
            const { data: absen } = await _supabase.from('absensi').select('*').eq('id', absenId).single();
            
            if (absen) {
                // 2. Buat baris baru di tabel pelanggaran sebagai 'lunas'
                const { data: newV, error: errV } = await _supabase.from('pelanggaran').insert({
                    santri_id: santriId,
                    tanggal: absen.tanggal,
                    poin: 10, // Default ghoib
                    status: 'lunas',
                    waktu_pelanggaran: absen.waktu_absen,
                    absensi_id: absen.id,
                    catatan: 'Otomatis Lunas via Tebusan'
                }).select().single();
                if (errV) return { error: errV };
                finalPelanggaranId = newV.id;
            }
        } else {
            // JIKA ID ASLI: Langsung update status jadi lunas
            const { error: errUpdate } = await _supabase
                .from('pelanggaran')
                .update({ status: 'lunas' })
                .eq('id', pelanggaranId);

            if (errUpdate) return { error: errUpdate };
        }

        // Simpan histori tebusan
        return await _supabase.from('tebusan').insert({
            pelanggaran_id: finalPelanggaranId,
            santri_id: santriId,
            jenis_tebusan: jenisTebusan,
            poin_ditebus: poinDitebus,
            waktu_tebus: new Date().toISOString()
        });
    },

    // Ambil semua santri aktif dengan total poin belum tebus (untuk landing poin)
    async getAllSantriDenganPoin() {
        const [santriRes, pelanggaranRes, absensiRes, jenisRes] = await Promise.all([
            _supabase.from('santri').select('id, nama_lengkap, JK, status_aktif, halaqah_id').order('nama_lengkap'),
            _supabase.from('pelanggaran').select('id, santri_id, poin, status, waktu_pelanggaran, bebas_penggandaan, absensi_id'),
            _supabase.from('absensi').select('id, santri_id, status, kegiatan_id, tanggal').in('status', ['ghoib', 'alpa', 'bolos']),
            _supabase.from('jenis_pelanggaran').select('*')
        ]);

        if (santriRes.error) return santriRes;

        const now = new Date();
        const poinMap = new Map();
        const jenisPelanggaran = jenisRes.data || [];

        // 1. Hitung dari Tabel Pelanggaran (Manual + Otomatis yang sudah masuk)
        (pelanggaranRes.data || []).forEach(p => {
            const status = (p.status || 'belum').toLowerCase();
            if (status !== 'belum') return;

            const waktuKejadian = new Date(p.waktu_pelanggaran);
            const selisihJam = (now - waktuKejadian) / (1000 * 60 * 60);
            const poinBase = Number(p.poin || 0);
            let poinAktual = poinBase;
            if (selisihJam >= 24 && !p.bebas_penggandaan) poinAktual = poinBase * 2;

            const sid = String(p.santri_id);
            poinMap.set(sid, (poinMap.get(sid) || 0) + poinAktual);
        });

        // 2. BACKUP: Hitung dari Tabel Absensi (Antisipasi data Ghoib yang belum masuk tabel pelanggaran)
        // Kita gunakan absensi_id untuk pengecekan unik
        const existingAbsensiIds = new Set((pelanggaranRes.data || []).filter(p => p.absensi_id).map(p => p.absensi_id));

        (absensiRes.data || []).forEach(a => {
            if (!existingAbsensiIds.has(a.id)) {
                const sid = String(a.santri_id);
                const poinGhoib = 10; 
                poinMap.set(sid, (poinMap.get(sid) || 0) + poinGhoib);
            }
        });

        const data = santriRes.data
            .filter(s => s.status_aktif || (poinMap.get(String(s.id)) || 0) > 0)
            .map(s => ({
                ...s,
                poin_aktif: poinMap.get(String(s.id)) || 0
            }));

        return { data, error: null };
    },

    // Ambil semua pelanggaran pada tanggal tertentu (untuk rekap harian)
    async getAllPelanggaranHarian(tanggal) {
        return await _supabase
            .from('pelanggaran')
            .select(`
                *,
                jenis_pelanggaran ( nama ),
                santri ( nama_lengkap, JK, halaqah_id )
            `)
            .eq('tanggal', tanggal)
            .order('waktu_pelanggaran', { ascending: true });
    },

    // Ambil pelanggaran yang belum ditebus (untuk badge notifikasi)
    async getPelanggaranBelumTebus() {
        return await _supabase
            .from('pelanggaran')
            .select(`
                *,
                santri ( nama_lengkap, JK ),
                jenis_pelanggaran ( nama )
            `)
            .eq('status', 'belum');
    },

    // Tandai pelanggaran sebagai lunas + simpan tebusan
    async saveTebusanPelanggaran(pelanggaranId, santriId, jenisTebusanArr, poinDitebus) {
        // 1. Update status pelanggaran jadi lunas
        const { error: errUpdate } = await _supabase
            .from('pelanggaran')
            .update({ status: 'lunas' })
            .eq('id', pelanggaranId);

        if (errUpdate) return { error: errUpdate };

        // 2. Insert semua jenis tebusan yang dipilih
        const tebusanData = jenisTebusanArr.map(jenis => ({
            pelanggaran_id: pelanggaranId,
            santri_id: santriId,
            jenis_tebusan: jenis,
            poin_ditebus: poinDitebus
        }));

        return await _supabase.from('tebusan').insert(tebusanData);
    },

    // --- FUNGSI HAPUS & EDIT ---

    async deleteAbsensiSesi(kegiatanId, tanggal, santriIds) {
        return await _supabase.from('absensi')
            .delete()
            .eq('kegiatan_id', kegiatanId)
            .eq('tanggal', tanggal)
            .in('santri_id', santriIds);
    },

    async deletePelanggaranOtomatis(kegiatanId, tanggal, santriIds) {
        return await _supabase.from('pelanggaran')
            .delete()
            .eq('kegiatan_id', kegiatanId)
            .eq('tanggal', tanggal)
            .in('santri_id', santriIds);
    },

    async deletePelanggaran(pelanggaranId) {
        // Hapus tebusan terkait dulu (antisipasi jika tidak cascade delete)
        await _supabase.from('tebusan').delete().eq('pelanggaran_id', pelanggaranId);
        return await _supabase.from('pelanggaran').delete().eq('id', pelanggaranId);
    },

    async batalkanTebusan(pelanggaranId) {
        const { error } = await _supabase.from('tebusan').delete().eq('pelanggaran_id', pelanggaranId);
        if (error) return { error };
        return await _supabase.from('pelanggaran').update({ status: 'belum' }).eq('id', pelanggaranId);
    }
};

window.ApiService = ApiService;