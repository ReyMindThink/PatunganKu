import GroupList from "@/components/groups/GroupList";
import type { Group } from "@/types";
import AppHeader from "./AppHeader";
import "./Sidebar.css";

export default function Sidebar({
  name,
  groups,
  activeId,
  onSelect,
  onHome,
  onProfile,
  onJoin,
  onNew,
  unread,
  onNotifications,
}: {
  name: string;
  groups: Group[];
  activeId?: number;
  onSelect: (group: Group) => void;
  onHome: () => void;
  onProfile: () => void;
  onJoin: () => void;
  onNew: () => void;
  unread?: number;
  onNotifications?: () => void;
}) {
  return (
    <aside className="desktop-sidebar">
      <AppHeader
        name={name}
        groupCount={groups.length}
        onHome={onHome}
        onProfile={onProfile}
        onJoin={onJoin}
        onNew={onNew}
        unread={unread}
        onNotifications={onNotifications}
      />
      <GroupList groups={groups} activeId={activeId} onSelect={onSelect} />
    </aside>
  );
}
