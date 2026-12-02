import { useState } from "react";
import SearchBox from "@/components/ui/SearchBox";
import type { Group } from "@/types";
import GroupRow from "./GroupRow";
import "./GroupList.css";

/** Searchable list of groups, shared by the mobile home page and the desktop sidebar. */
export default function GroupList({
  groups,
  activeId,
  onSelect,
}: {
  groups: Group[];
  activeId?: number;
  onSelect: (group: Group) => void;
}) {
  const [query, setQuery] = useState("");
  const visibleGroups = groups.filter((group) =>
    group.name.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <>
      <SearchBox value={query} onChange={setQuery} />
      <section className="group-list" aria-label="Daftar grup">
        {visibleGroups.map((group) => (
          <GroupRow
            key={group.id}
            group={group}
            active={group.id === activeId}
            onClick={() => onSelect(group)}
          />
        ))}
        {visibleGroups.length === 0 && <p className="search-empty">Grup tidak ditemukan</p>}
      </section>
    </>
  );
}
