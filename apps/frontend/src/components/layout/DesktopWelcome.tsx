import "./DesktopWelcome.css";

/** Empty state shown in the desktop main pane until a group is selected. */
export default function DesktopWelcome() {
  return (
    <main className="desktop-welcome">
      <div className="desktop-welcome__logo">
        <img src="/assets/brand/logo.svg" alt="" />
      </div>
      <h1>Pilih chat untuk melihat detail patungannya</h1>
      <p>Riwayat struk, pelunasan, saldo, dan tugas grup akan tampil di sini.</p>
    </main>
  );
}
