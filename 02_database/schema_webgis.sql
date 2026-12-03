-- Schema Database WebGIS Dinamis Kecelakaan Lalu Lintas Bandar Lampung 2026
CREATE DATABASE IF NOT EXISTS db_webgis_balam CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE db_webgis_balam;

CREATE TABLE IF NOT EXISTS kecelakaan_lalin (
    id INT AUTO_INCREMENT PRIMARY KEY,
    id_kasus VARCHAR(50) NOT NULL UNIQUE,
    id_kejadian VARCHAR(50) DEFAULT NULL,
    tanggal DATE NOT NULL,
    waktu VARCHAR(20) DEFAULT '',
    lokasi_jalan VARCHAR(255) NOT NULL,
    kecamatan VARCHAR(100) NOT NULL,
    kelurahan VARCHAR(100) DEFAULT '-',
    ruas_jalan VARCHAR(255) DEFAULT '',
    titik_patokan VARCHAR(255) DEFAULT '',
    jenis_laka VARCHAR(100) NOT NULL,
    jenis_laka_asli VARCHAR(50) DEFAULT '',
    keparahan ENUM('Meninggal Dunia', 'Luka Berat', 'Luka Ringan', 'Kerugian Materi') NOT NULL DEFAULT 'Kerugian Materi',
    korban_md INT NOT NULL DEFAULT 0,
    korban_luka INT NOT NULL DEFAULT 0,
    meninggal INT NOT NULL DEFAULT 0,
    luka_berat INT NOT NULL DEFAULT 0,
    luka_ringan INT NOT NULL DEFAULT 0,
    kendaraan VARCHAR(255) DEFAULT '-',
    kronologi TEXT,
    penyebab_dominan VARCHAR(255) DEFAULT '-',
    sumber_berita VARCHAR(150) DEFAULT 'Media lokal',
    sumber_url VARCHAR(500) DEFAULT '',
    sumber_sosmed VARCHAR(255) DEFAULT '',
    status_verifikasi VARCHAR(50) DEFAULT 'media',
    akurasi_lokasi VARCHAR(80) DEFAULT 'estimasi patokan',
    kategori VARCHAR(20) DEFAULT 'lalin',
    latitude DECIMAL(10, 7) NOT NULL,
    longitude DECIMAL(11, 7) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
