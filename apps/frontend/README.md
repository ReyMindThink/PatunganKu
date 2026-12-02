# PatunganKu

Split bill dari struk sampai lunas. Frontend React + TypeScript + Vite.

```bash
pnpm install
pnpm dev      # http://localhost:5173
pnpm build
```

## Struktur

```
public/assets/
  brand/      logo & tombol koin (+)
  auth/       struk, barcode, garis, ikon input, motif lingkaran latar
  images/     foto struk contoh
src/
  main.tsx, App.tsx, App.css      entry + shell mobile/desktop + routing
  styles/     base (token warna, reset), motion (transisi), buttons (tombol global)
  types/  data/  utils/           tipe, mock data, helper (format rupiah, label)
  components/
    ui/       Avatar, Field, Icon, ProofCard, RoundButton, SearchBox, TaskBadge
    groups/   GroupList, GroupRow
    layout/   AppHeader, Sidebar, DesktopWelcome, Page, PageHeader
  features/   satu folder per fitur: auth, groups, transactions, chat, payments, profile
```

Setiap komponen/halaman punya file `.css` dengan nama sama di sebelahnya.
Impor memakai alias `@/` (= `src/`).
