import { Component, type ReactNode } from "react";

/** Mencegah layar putih total: tampilkan pesan dan tombol muat ulang bila ada layar yang crash. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Layar gagal dirender:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main style={{ padding: 24, display: "grid", gap: 12, justifyItems: "start" }}>
        <strong>Terjadi kesalahan pada tampilan ini.</strong>
        <span>Coba muat ulang halaman. Kalau terulang, laporkan ke tim.</span>
        <button type="button" onClick={() => window.location.reload()}>
          Muat ulang
        </button>
      </main>
    );
  }
}
