import Field from "@/components/ui/Field";
import { Page, PageHeader } from "@/components/layout";
import "./GroupFormPage.css";

export default function GroupFormPage({
  mode,
  onBack,
  onSave,
}: {
  mode: "join" | "new";
  onBack: () => void;
  onSave: (name: string) => void;
}) {
  const isJoin = mode === "join";

  return (
    <Page>
      <PageHeader
        title={isJoin ? "Gabung ke grup" : "Buat grup baru"}
        subtitle={isJoin ? "Masukkan kode undangan grup" : "Mulai catatan patungan bersama"}
        backLabel="Kembali"
        onBack={onBack}
      />

      <section className="group-form-wrap">
        <form
          className="group-form-card"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            onSave(isJoin ? "Trip Bandung" : String(data.get("group-name") || "Grup Baru"));
          }}
        >
          <span className="form-kicker">{isJoin ? "Kode undangan" : "Grup baru"}</span>
          <h1>{isJoin ? "Gabung ke grup" : "Buat grup"}</h1>
          <Field
            icon="users"
            label={isJoin ? "Kode grup" : "Nama grup"}
            name={isJoin ? "group-code" : "group-name"}
            placeholder={isJoin ? "Misal: 783243" : "Misal: Trip Jawa Bali"}
          />
          <button className="primary-button">{isJoin ? "Gabung ke grup" : "Buat grup"}</button>
        </form>
      </section>
    </Page>
  );
}
