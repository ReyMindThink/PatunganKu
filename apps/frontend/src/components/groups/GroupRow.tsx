import Avatar, { groupTone } from "@/components/ui/Avatar";
import TaskBadge from "@/components/ui/TaskBadge";
import type { Group } from "@/types";
import formatRupiah from "@/utils/formatCurrency";
import { roleLabels } from "@/utils/labels";
import "./GroupRow.css";

export default function GroupRow({
  group,
  active,
  onClick,
}: {
  group: Group;
  active?: boolean;
  onClick: () => void;
}) {
  const showTasks = group.pendingTasks > 0;
  const tone = group.balance < 0 ? "negative" : group.balance > 0 ? "positive" : "";

  return (
    <button className={`group-row ${active ? "is-active" : ""}`} onClick={onClick}>
      <Avatar size="md" tone={groupTone(group.id)}>
        {group.name.slice(0, 1)}
      </Avatar>
      <span className="group-copy">
        <span className="group-heading">
          <strong>{group.name}</strong>
          {showTasks ? (
            <TaskBadge count={group.pendingTasks} />
          ) : (
            <b className={`amount-mono ${tone}`}>{formatRupiah(group.balance)}</b>
          )}
        </span>
        <span className="group-members">
          {roleLabels[group.role]} · {group.members}
        </span>
      </span>
    </button>
  );
}
