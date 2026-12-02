import { z } from "zod";
import { STRUK_ITEM, TRANSAKSI } from "../config/constants.js";

const rupiah = (nama) =>
  z
    .number({ error: nama + " wajib diisi" })
    .int(nama + " harus bilangan bulat rupiah")
    .min(0, nama + " tidak boleh negatif")
    .max(TRANSAKSI.NOMINAL_MAKS, nama + " melebihi batas");

// subtotal adalah total baris (qty dikali harga satuan), mengikuti keluaran modul AI. unitPrice
// opsional karena layar edit hanya meminta jumlah, nama, dan total baris.
export const barangStrukSkema = z.object({
  name: z.string({ error: "Nama barang wajib diisi" }).trim().min(1, "Nama barang wajib diisi").max(STRUK_ITEM.NAMA_MAKS, "Nama barang maksimal " + STRUK_ITEM.NAMA_MAKS + " karakter"),
  qty: z
    .number({ error: "Jumlah wajib diisi" })
    .int("Jumlah harus bilangan bulat")
    .min(1, "Jumlah minimal 1")
    .max(STRUK_ITEM.QTY_MAKS, "Jumlah maksimal " + STRUK_ITEM.QTY_MAKS),
  subtotal: rupiah("Total baris"),
  unitPrice: rupiah("Harga satuan").optional(),
});

// Daftar kosong sah: itulah cara penalang menghapus seluruh baris.
export const simpanBarangStrukSchema = z.object({
  merchant: z.string().trim().max(200, "Nama toko maksimal 200 karakter").nullish(),
  items: z.array(barangStrukSkema, { error: "items wajib berupa daftar" }).max(STRUK_ITEM.MAKS_BARIS, "Maksimal " + STRUK_ITEM.MAKS_BARIS + " baris barang"),
});
