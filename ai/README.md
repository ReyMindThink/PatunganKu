# PANDUAN LENGKAP FINAL PROJECT BASIS DATA
## Dataset C | DTETI UGM

---

## URUTAN PENGERJAAN (WAJIB DIIKUTI)

### STEP 1 — Setup Database
1. Buka pgAdmin atau psql
2. Buat database baru (contoh: `final_project`)
3. Jalankan `schema.sql` → membuat semua tabel
4. Jalankan `seed_master.sql` → mengisi data master (branch, category, product)

---

### STEP 2 — Import Data ke Staging

**Opsi A: Pakai Python script (TERMUDAH)**
```bash
pip install psycopg2-binary
# Edit DB_CONFIG di 03_import_staging.py sesuai koneksi kamu
python3 03_import_staging.py
```

**Opsi B: Import manual di pgAdmin**

Untuk CSV:
- Klik kanan tabel `staging_customer_csv` → Import/Export
- Pilih file `customers_C.csv`, format CSV, header ON

Untuk JSON (di psql):
```sql
\set content `cat /path/to/sales_transactions_C.json`
INSERT INTO staging_sales_json(payload)
SELECT jsonb_array_elements(:'content'::jsonb);
```

---

### STEP 3 — Jalankan Pipeline Utama
Jalankan file `01_main_pipeline.sql` di pgAdmin/psql.

File ini secara otomatis akan:
- Membuat Trigger 1 (audit) dan Trigger 2 (update total)
- Membuat Function fn_calc_sales_total
- Membuat Procedure proc_load_customers dan proc_load_sales
- Membuat VIEW vw_sales_summary
- Memanggil CALL proc_load_customers() dan CALL proc_load_sales()
- Menjalankan Query Validasi Q1-Q14

---

### STEP 4 — Bonus OLAP
Jalankan file `04_bonus_olap.sql` di pgAdmin/psql.

File ini akan:
- Membuat tabel dimensi: dim_customer, dim_product, dim_branch, dim_date
- Membuat fact table: fact_sales
- Melakukan ETL dari OLTP ke OLAP
- Menjalankan 5 query OLAP analitik

---

## MASALAH DATA YANG DITANGANI (DATA QUALITY)

| Masalah | Contoh di CSV | Penanganan |
|---------|--------------|------------|
| Spasi di nama | `  Rudi Hartono  ` | TRIM() |
| Typo kota | `Jakrta` | Replace → `Jakarta` |
| Kota kosong | ` ` atau NULL | Default → `Unknown` |
| Tanggal kosong | NULL | Default → `2024-01-01` |
| Duplikat nama customer | `Rudi Hartono` muncul 5x | ON CONFLICT DO NOTHING |
| Transaksi duplikat | external_sales_id sama | ON CONFLICT DO NOTHING |
| Produk tidak valid di JSON | Nama produk tidak ada di master | Di-skip, pesan NOTICE |
| Price sebagai string di JSON | `"price": "50000"` | Cast ke NUMERIC |

---

## PENJELASAN DATABASE OBJECTS

### TRIGGER 1: trg_audit_sales_detail
- Aktif: AFTER INSERT pada sales_detail
- Fungsi: Mencatat setiap insert ke tabel audit_sales_detail
- Tujuan: Audit trail untuk keperluan tracking

### TRIGGER 2: trg_update_total_amount
- Aktif: AFTER INSERT/UPDATE/DELETE pada sales_detail
- Fungsi: Recalculate sales.total_amount secara otomatis
- Tujuan: Menjaga konsistensi total_amount dengan detail transaksi

### FUNCTION: fn_calc_sales_total(sales_id)
- Input: sales_id (BIGINT)
- Output: total amount (NUMERIC)
- Fungsi: Menghitung ulang total dari sales_detail untuk validasi

### PROCEDURE: proc_load_customers()
- Fungsi: Baca staging → cleansing → insert ke customer
- Cleansing: trim nama, fix typo kota, default created_at
- Deduplication: ON CONFLICT (full_name) DO NOTHING

### PROCEDURE: proc_load_sales()
- Fungsi: Baca staging JSON → insert ke sales + sales_detail
- Skip: customer tidak ditemukan, branch tidak ditemukan, produk tidak valid
- Deduplication: ON CONFLICT (external_sales_id) DO NOTHING

### VIEW: vw_sales_summary
- Menggabungkan: sales, customer, branch, sales_detail, product, category
- Berguna untuk: laporan transaksi lengkap dengan semua atribut

---

## STAR SCHEMA OLAP

```
                    dim_date
                        |
dim_customer ---- fact_sales ---- dim_branch
                        |
                   dim_product
```

**Grain**: 1 baris fact_sales = 1 item dalam 1 transaksi (sales_detail)

**Measures di fact_sales**:
- qty: jumlah item terjual
- unit_price: harga satuan
- subtotal: qty × unit_price (additive, bisa di-SUM)

---

## QUERY OLAP YANG DISEDIAKAN

1. **OLAP Q1**: Total omzet per cabang per bulan
2. **OLAP Q2**: Total omzet per kategori + persentase
3. **OLAP Q3**: Top 5 customer berdasarkan total pembelian
4. **OLAP Q4**: Top 10 produk berdasarkan omzet
5. **OLAP Q5**: Perbandingan omzet weekday vs weekend
