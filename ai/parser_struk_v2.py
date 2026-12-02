"""
PatunganKu - Parser item dan total dari hasil OCR (v2 = v1 + nama_toko; field lain identik dengan v1; nama_toko BELUM diuji bersih).

Masukan : daftar kotak teks OCR [{"t": teks, "box": [[x,y]*4], "conf": float}, ...]
Keluaran: {"items": [{"nama", "qty", "harga"}], "total": int|None, "ringkasan": {...}, "peringatan": [...]}

Alur:
  1. kelompokkan kotak teks menjadi baris visual (berdasarkan koordinat y),
  2. di tiap baris, pisahkan teks kiri (nama) dan angka uang di kanan,
  3. baris berkata kunci (subtotal, pajak, total, tunai, ...) bukan item,
  4. total = angka di baris "total" (atau terdekat); cocokkan dengan jumlah item.
Angka uang memakai format ribuan Indonesia; koma/titik 3 digit = ribuan, 1-2 digit di ujung = desimal (dibuang).
"""
import re
import difflib

KW_BUKAN_ITEM = [
    "subtotal", "total", "pajak", "tax", "pb1", "ppn", "service", "layanan", "diskon", "discount",
    "voucher", "rounding", "pembulatan", "tunai", "cash", "change", "kembali", "kembalian", "bayar",
    "payment", "qris", "debit", "kredit", "credit", "ongkir", "pengiriman", "paid", "items", "item:",
    "before", "tip", "nominal",
]
RE_ANGKA = re.compile(r"(?<![\w])-?\s?(?:rp\.?\s?)?\d[\d.,\s]*\d(?![\w])|(?<![\w])-?(?:rp\.?\s?)?\d(?![\w])", re.I)


def ke_rupiah(s):
    """'35,455' -> 35455 ; '7. 000' -> 7000 ; '88000' -> 88000 ; '110,00' -> 110 ; kembalikan None kalau bukan uang."""
    s = s.lower().replace("rp", "").strip()
    neg = s.startswith("-")
    s = s.lstrip("-").strip()
    s = re.sub(r"\s*([.,])\s*", r"\1", s)
    if not re.fullmatch(r"\d[\d.,]*", s):
        return None
    m = re.fullmatch(r"(\d{1,3}(?:[.,]\d{3})+)(?:[.,]\d{1,2})?", s)
    if m:
        v = int(re.sub(r"[.,]", "", m.group(1)))
    elif re.fullmatch(r"\d+", s):
        v = int(s)
    else:
        return None
    return -v if neg else v


def _geo(r):
    xs = [p[0] for p in r["box"]]
    ys = [p[1] for p in r["box"]]
    return min(xs), max(xs), sum(ys) / 4.0, max(ys) - min(ys)


def kelompok_baris(teks):
    """Kelompokkan kotak teks jadi baris visual. Mengembalikan list baris: [(y, [(x1, x2, t), ...])] terurut y lalu x."""
    kotak = [(_geo(r), r["t"]) for r in teks if r["t"].strip()]
    if not kotak:
        return []
    tinggi = sorted(g[3] for g, _ in kotak)[len(kotak) // 2] or 10
    kotak.sort(key=lambda k: k[0][2])
    baris = []
    for (x1, x2, yc, h), t in kotak:
        for b in baris:
            if abs(b["y"] - yc) <= 0.6 * tinggi:
                b["items"].append((x1, x2, t))
                b["y"] = sum(i[3] for i in b["raw"] + [(0, 0, 0, yc)]) / (len(b["raw"]) + 1) if False else b["y"]
                break
        else:
            baris.append({"y": yc, "items": [(x1, x2, t)], "raw": []})
    for b in baris:
        b["items"].sort(key=lambda i: i[0])
    return [(b["y"], b["items"]) for b in sorted(baris, key=lambda b: b["y"])]


def _fuzzy_ada(teks, kata):
    for tok in re.findall(r"[a-z0-9]+", teks.lower()):
        if tok == kata or (len(kata) > 3 and difflib.SequenceMatcher(None, tok, kata).ratio() >= 0.8):
            return True
    return False


def _kata_kunci(teks):
    low = teks.lower().replace("1", "l") if False else teks.lower()
    pad = re.sub(r"[^a-z0-9]", "", low)
    for kw in KW_BUKAN_ITEM:
        k = re.sub(r"[^a-z0-9]", "", kw)
        if k in pad or _fuzzy_ada(low, k):
            return kw
    return None


def _jenis_total(teks):
    """'total' | 'subtotal' | None (toleran salah baca: tota1, lotal)."""
    pad = re.sub(r"[^a-z0-9]", "", teks.lower())
    if "subtotal" in pad:
        return "subtotal"
    if re.search(r"total(?:qty|item|pesanan\(\d)", pad) or re.search(r"tota[l1i]qty|total\@?ty", pad):
        return None  # jumlah barang, bukan uang
    if re.search(r"itemtotal|itemstotal", pad):
        return None  # kepala kolom "Item | Total"
    if re.search(r"total(?:saving|diskon|discount|hemat|potongan|disc|[pf]o[il]n|point)", pad):
        return None  # total hemat/poin, bukan yang dibayar
    if re.search(r"(?:tota[l1i]|[lt]otal|tot[a4]l)", pad):
        return "total"
    if re.search(r"^(?:paid|paic|dibayar|totalpembayaran)", pad):
        return "total"
    return None


def _pisah_angka(items):
    """Dari satu baris visual: (nama, [angka uang di kanan]). Angka dicari dari potongan teks di kanan nama."""
    nama_bagian, angka = [], []
    for x1, x2, t in items:
        tt = t.strip()
        # satu kotak bisa memuat nama + harga menempel ("... Rp25.000") atau beberapa harga ("Rp6.000Rp3.000")
        cocok = list(re.finditer(r"-?\s?(?:rp\.?\s?)?(?<![\d.,])[1-9]\d{0,2}(?:[.,]\s?\d{3})+(?:[.,]\d{1,2})?(?!\d)|-?\s?rp\.?\s?\d+", tt, re.I))
        if cocok:
            sisa = tt
            dalam_kotak = []
            for m in reversed(cocok):
                v = ke_rupiah(m.group(0))
                if v is not None:
                    dalam_kotak.insert(0, v)
                    sisa = sisa[: m.start()] + sisa[m.end():]
            angka.extend(dalam_kotak)
            if sisa.strip(" :.-"):
                nama_bagian.append(sisa.strip())
        elif re.fullmatch(r"-?\d{4,}", tt) or re.fullmatch(r"-?\d{1,3}", tt) and x1 > 0 and len(items) > 1 and (x1, x2, t) == items[-1]:
            v = ke_rupiah(tt)
            if v is not None:
                angka.append(v)
        else:
            nama_bagian.append(tt)
    return " ".join(nama_bagian).strip(), angka


def _qty(nama):
    m = re.match(r"^\s*(\d{1,2})\s*(?:[xX*×]|\(\w\))\s*(.*)$", nama)
    if m:
        return int(m.group(1)), m.group(2).strip()
    return 1, nama


def _baris_meta(low):
    """Baris tanggal, jam, kasir, nomor struk, poin: angkanya bukan harga item."""
    if re.search(r"\d{1,2}\s?:\s?\d{2}", low):
        return True
    if re.search(r"\b(jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s?\d", low):
        return True
    return bool(re.search(r"pax|printed|point|poin\b|member|cashier|kasir|server|queue|receipt|no\.?\s?struk", low))


def _angka_nama_kosong(nama):
    return len(re.findall(r"[A-Za-z]", nama)) < 3


def _hapus_nomor_urut(nama):
    return re.sub(r"^\s*0*\d{1,3}\s+(?=[A-Za-z])", "", nama).strip()


# ------------------------------------------------------------------ nama toko (tebakan awal "nama transaksi")
RANTAI = [
    # minimarket dan supermarket
    "Indomaret", "Alfamart", "Alfamidi", "Alfa Express", "Lawson", "Circle K", "FamilyMart", "Yomart", "Starmart",
    "Superindo", "Hypermart", "Giant", "Transmart", "Carrefour", "Lotte Mart", "Ranch Market", "Farmers Market",
    "Foodhall", "Hero", "Naga Swalayan", "Luwes", "Borma", "Papaya Fresh", "Toserba", "Mirota Kampus", "Aeon",
    # apotek, kesehatan, kecantikan
    "Guardian", "Watsons", "Kimia Farma", "K24", "Century", "Sociolla", "Miniso", "Daiso", "Sephora",
    # ritel lain
    "Gramedia", "Ace Hardware", "Informa", "Uniqlo", "Erafone", "Matahari", "Ramayana",
    "Pertamina", "Shell", "Vivo", "BP-AKR",
    # restoran cepat saji dan jaringan makanan
    "KFC", "McDonald's", "Burger King", "A&W", "HokBen", "Hoka Hoka Bento", "Pizza Hut", "Domino's", "Texas Chicken",
    "Richeese Factory", "Bakmi GM", "Solaria", "Sushi Tei", "Genki Sushi", "Ichiban Sushi", "Yoshinoya", "Wendy's",
    "Marugame Udon", "Pepper Lunch", "Es Teler 77", "Geprek Bensu", "Sabana", "Kenny Rogers", "Gokana", "Mie Gacoan",
    "Wingstop", "Pecel Lele Lela", "Ayam Penyet Ria", "Warunk Upnormal", "Kebab Turki Baba Rafi", "Quick Chicken",
    "CFC", "Popeyes", "Carl's Jr", "Subway", "Taco Bell", "Hotei", "Ta Wan", "Imperial Kitchen", "Din Tai Fung",
    # kopi, minuman, roti
    "Starbucks", "Janji Jiwa", "Kopi Kenangan", "Fore Coffee", "Tomoro Coffee", "Excelso", "Tous Les Jours",
    "Dunkin", "J.CO", "Chatime", "Gong Cha", "Xing Fu Tang", "Mixue", "Kopi Nako", "Point Coffee", "Maxx Coffee",
    "Holland Bakery", "BreadTalk", "Roti'O", "Breadlife", "Cold Stone", "Es Teh Indonesia", "Boba Tea", "Haus",
]
STOP_ATAS = ("jl", "jalan", "telp", "tel", "tlp", "no", "kec", "kab", "kota", "cashier", "kasir", "date", "tgl", "waktu",
             "queue", "receipt", "struk", "invoice", "delivered", "www", "npwp", "nonpwp", "table", "tbl", "server",
             "pos", "order", "dine", "print", "epson", "rincian", "pesanan", "info", "promo", "transaksi", "terima",
             "selamat", "welcome", "customer", "email", "wa", "hp", "alamat", "kode", "pt", "cv", "restaurant")
PENANDA_DIGITAL = ("rincianpesanan", "pesananselesai", "infopengiriman", "rangkumantransaksi", "detailpengantaran")


def _baris_header(r):
    return len(re.findall(r"[A-Za-z]", r)) >= 3


def nama_toko(teks):
    """Tebakan nama toko dari bagian atas struk. Mengembalikan (nama|None, sumber|None).
    sumber: 'daftar' (cocok nama jaringan toko yang dikenal) | 'baris-atas' (baris atas yang lolos saringan, mungkin salah)."""
    baris = kelompok_baris(teks)
    rows = [" ".join(t for _, _, t in its).strip() for _, its in baris]
    if not rows:
        return None, None
    semua = re.sub(r"[^a-z0-9]", "", " ".join(rows).lower())
    if any(p in semua for p in PENANDA_DIGITAL):
        return None, None  # struk aplikasi: nama toko tidak ada di bagian atas
    teks_atas = " ".join(rows[:12]).lower()
    pad_atas = re.sub(r"[^a-z0-9]", "", teks_atas)
    kata_atas = set(re.findall(r"[a-z0-9]+", teks_atas))
    for nama in RANTAI:
        k = re.sub(r"[^a-z0-9]", "", nama.lower())
        if len(k) >= 6:
            if k in pad_atas:
                return nama, "daftar"
        elif k in kata_atas:   # nama pendek harus cocok sebagai kata utuh ("ace" jangan cocok di "place")
            return nama, "daftar"
    for r in rows[:6]:
        low = r.lower()
        if re.search(r"\d{1,3}[.,]\d{3}", r) or re.search(r"\d{4,}", r) or _baris_meta(low):
            break  # sudah masuk daerah item
        if not _baris_header(r):
            continue
        kata = re.findall(r"[a-z]+", low)
        if kata and kata[0] in STOP_ATAS:
            continue
        if re.search(r"kec|kab|kota|jl\.|jalan|prov|\brt\b|\brw\b|barang|dibeli|ditukar|dikembalikan|terima ?kasih", low):
            continue  # alamat atau teks kaki struk
        huruf = len(re.findall(r"[A-Za-z]", r)); sisa = len(re.sub(r"\s", "", r))
        if sisa == 0 or huruf / sisa < 0.7 or len(r) > 40 or len(r) < 3:
            continue
        return r.strip(), "baris-atas"
    return None, None


def parse(teks):
    baris = kelompok_baris(teks)
    items, total, subtotal, peringatan = [], None, None, []
    rows = []
    for y, its in baris:
        nama, angka = _pisah_angka(its)
        rows.append({"y": y, "nama": nama, "angka": angka, "teks": " ".join(t for _, _, t in its)})

    # batas daerah item: item selalu sebelum baris ringkasan pertama (subtotal / total)
    batas = len(rows)
    for i, r in enumerate(rows):
        if _jenis_total(r["teks"]):
            batas = i
            break

    # total: kumpulkan kandidat dari baris berlabel; tentukan lewat suara (nilai yang paling sering muncul di ringkasan)
    kandidat = []   # (nilai, sama_baris)
    for i, r in enumerate(rows):
        j = _jenis_total(r["teks"])
        if j is None:
            continue
        cand, sama = list(r["angka"]), True
        if not cand:
            sama = False
            for k in (i + 1, i - 1, i + 2):
                if (0 <= k < len(rows) and rows[k]["angka"] and _jenis_total(rows[k]["teks"]) is None
                        and not re.search(r"kembali|change|tunai|cash|bayar|debit", rows[k]["teks"].lower())):
                    cand = rows[k]["angka"]
                    break
        if not cand:
            continue
        v = max(cand)
        if j == "subtotal":
            subtotal = v if subtotal is None else subtotal
        else:
            kandidat.append((v, sama))
    if kandidat:
        semua = [a for r in rows[batas:] for a in r["angka"]]
        total = max(kandidat, key=lambda c: (semua.count(c[0]), c[1]))[0]
        # seri: ambil yang terakhir
        terbaik = max(semua.count(c[0]) for c in kandidat)
        total = [c for c in kandidat if semua.count(c[0]) == terbaik][-1][0]

    # item: hanya di atas baris ringkasan, angka positif, bukan kata kunci / baris meta
    n_diskon = 0
    for idx in range(batas):
        r = rows[idx]
        if not r["angka"]:
            continue
        low = r["teks"].lower()
        if _baris_meta(low) or _kata_kunci(r["nama"]) or _jenis_total(r["teks"]):
            continue
        harga = r["angka"][-1]
        if harga < 0:
            n_diskon += 1   # baris diskon: bukan item
            continue
        nama_baris, qty_dari_nama, kali = r["nama"], None, False
        if _angka_nama_kosong(nama_baris.replace("x", "", 1)):
            prev = rows[idx - 1] if idx > 0 else None
            ok_prev = (prev is not None and not prev["angka"] and re.search(r"[A-Za-z]{3}", prev["nama"])
                       and not _kata_kunci(prev["nama"]) and not _baris_meta(prev["teks"].lower()))
            if not ok_prev or (not re.match(r"^\s*(\d{1,2})\s*[xX*×]", nama_baris) and len(r["angka"]) < 2):
                continue
            mq = re.match(r"^\s*(\d{1,2})\s*[xX*×]", nama_baris)
            nama_baris = prev["nama"]
            if mq:
                qty_dari_nama = int(mq.group(1))
            else:
                # nama berlapis: "nama" / "kode  xN" / "Rp coret Rp harga satuan"
                m2 = re.search(r"\bx\s?(\d{1,3})\b", prev["nama"])
                pp = rows[idx - 2] if idx > 1 else None
                if m2 and pp is not None and not pp["angka"] and re.search(r"[A-Za-z]{3}", pp["nama"]) \
                        and not _kata_kunci(pp["nama"]):
                    nama_baris = pp["nama"]
                    qty_dari_nama = int(m2.group(1))
                    kali = qty_dari_nama > 1
        qty, nama = _qty(_hapus_nomor_urut(nama_baris))
        if qty_dari_nama is not None:
            qty = qty_dari_nama
        if kali:
            harga = harga * qty   # angka di baris itu harga satuan
        items.append({"nama": nama, "qty": qty, "harga": harga})

    # konsistensi dengan subtotal: buang baris tambahan (topping/label) bila jumlah item = subtotal tanpanya
    if subtotal is not None and items and sum(i["harga"] for i in items) != subtotal:
        from itertools import combinations
        total_item = sum(i["harga"] for i in items)
        for n in (1, 2):
            hit = None
            for comb in combinations(range(len(items)), n):
                if total_item - sum(items[c]["harga"] for c in comb) == subtotal and 0 not in comb:
                    hit = comb
                    break
            if hit:
                for c in hit:
                    peringatan.append(f"baris '{items[c]['nama'][:20]}' dibuang agar jumlah item = subtotal")
                items = [it for k, it in enumerate(items) if k not in hit]
                break

    jumlah = sum(i["harga"] for i in items)
    if total is None and subtotal is None:
        peringatan.append("total tidak ditemukan")
    if not items:
        peringatan.append("tidak ada item terbaca")
    ref = total if total is not None else subtotal
    if ref is not None and items and jumlah != ref:
        peringatan.append(f"jumlah item {jumlah} berbeda dari total {ref}")
    nm, sumber_nm = nama_toko(teks)
    return {"items": items, "total": total, "subtotal": subtotal,
            "nama_toko": nm, "nama_toko_sumber": sumber_nm,
            "ringkasan": {"n_item": len(items), "jumlah_item": jumlah, "n_baris_diskon": n_diskon},
            "peringatan": peringatan}


if __name__ == "__main__":
    import json, sys
    d = json.load(open(sys.argv[1]))
    for k, v in d.items():
        h = parse(v["teks"])
        print(k, "| total:", h["total"], "| subtotal:", h["subtotal"], "| item:", h["ringkasan"]["n_item"],
              "| jumlah item:", h["ringkasan"]["jumlah_item"], "|", "; ".join(h["peringatan"]))
