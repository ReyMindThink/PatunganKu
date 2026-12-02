import "./TaskBadge.css";

export default function TaskBadge({ count }: { count: number }) {
  return (
    <b className="task-badge" aria-label={`${count} tugas menunggu`}>
      {count}
    </b>
  );
}
