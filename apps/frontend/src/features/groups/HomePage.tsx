import { AppHeader } from "@/components/layout";
import GroupList from "@/components/groups/GroupList";
import type { Group, PushDirection, Route } from "@/types";
import "./HomePage.css";

/** Mobile home: header + searchable group list. (On desktop the same pieces live in the sidebar.) */
export default function HomePage({
  name,
  groups,
  navigate,
  selectGroup,
  unread,
}: {
  name: string;
  groups: Group[];
  navigate: (route: Route, direction: PushDirection) => void;
  selectGroup: (group: Group) => void;
  unread?: number;
}) {
  return (
    <main className="home-page">
      <AppHeader
        name={name}
        groupCount={groups.length}
        onProfile={() => navigate("profile", "left")}
        onJoin={() => navigate("join", "down")}
        onNew={() => navigate("new", "down")}
        unread={unread}
        onNotifications={() => navigate("notifications", "left")}
      />
      <GroupList groups={groups} onSelect={selectGroup} />
    </main>
  );
}
