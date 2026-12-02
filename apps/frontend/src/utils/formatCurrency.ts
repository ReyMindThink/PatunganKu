export default function formatRupiah(value: number) {
  return `${value < 0 ? "-" : value > 0 ? "+" : ""}Rp${Math.abs(value).toLocaleString("id-ID")}`;
}
