import { CircleCheck, CircleDashed, CircleDot } from "lucide-react";
import { STATUS_LABEL, type Status } from "@/lib/types";

const LOOK = {
  not_started: { Icon: CircleDashed, color: "text-slate" },
  in_progress: { Icon: CircleDot, color: "text-draperu" },
  completed: { Icon: CircleCheck, color: "text-landplan" },
};

export function StatusIcon({ status, className = "size-4" }: { status: Status; className?: string }) {
  const { Icon, color } = LOOK[status];
  return <Icon aria-hidden className={`${className} shrink-0 ${color}`} />;
}

export function StatusLabel({ status }: { status: Status }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <StatusIcon status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}
