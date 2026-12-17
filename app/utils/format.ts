export function formatRelativeDate(isoDate: string | null): string {
  if (!isoDate) return "Never";
  const target = new Date(isoDate);
  const now = new Date();

  // Strip hours for day comparison
  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((targetDay - today) / (24 * 60 * 60 * 1000));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays === -1) return "Yesterday";
  if (diffDays > 1 && diffDays <= 7) return `In ${diffDays} days`;
  if (diffDays > 7) return target.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (diffDays < -1 && diffDays >= -7) return `${Math.abs(diffDays)} days ago`;
  return target.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function getOrdinalSuffix(day: number): string {
  if (day >= 11 && day <= 13) {
    return "th";
  }
  switch (day % 10) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
    default:
      return "th";
  }
}

export function formatDateWithOrdinal(date: Date): string {
  const weekday = date.toLocaleDateString("en-US", { weekday: "long" });
  const day = date.getDate();
  const month = date.toLocaleDateString("en-US", { month: "long" });
  return `${weekday} ${day}${getOrdinalSuffix(day)} ${month}`;
}

export function formatNextDueLabel(isoDate: string | null, now: Date = new Date()): string {
  if (!isoDate) return "No due date scheduled";
  const target = new Date(isoDate);
  if (isNaN(target.getTime())) return "No due date scheduled";

  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((targetDay - today) / (24 * 60 * 60 * 1000));

  const formattedDate = formatDateWithOrdinal(target);

  if (diffDays === 0) return `Due today, ${formattedDate}`;
  if (diffDays === 1) return `Due tomorrow, ${formattedDate}`;
  if (diffDays > 1) return `Due in ${diffDays} days, ${formattedDate}`;
  if (diffDays === -1) return `Overdue by 1 day, ${formattedDate}`;
  return `Overdue by ${Math.abs(diffDays)} days, ${formattedDate}`;
}

export function formatLastBoughtLabel(isoDate: string | null, now: Date = new Date()): string {
  if (!isoDate) return "Never bought";
  const target = new Date(isoDate);
  if (isNaN(target.getTime())) return "Never bought";

  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const diffDays = Math.round((today - targetDay) / (24 * 60 * 60 * 1000));

  const formattedDate = formatDateWithOrdinal(target);

  if (diffDays === 0) return `Bought today, ${formattedDate}`;
  if (diffDays === 1) return `Bought yesterday, ${formattedDate}`;
  if (diffDays > 1) return `Bought ${diffDays} days ago, ${formattedDate}`;
  return `Bought ${formattedDate}`;
}

export function formatFrequencyLabel(item: {
  frequencyDays?: number;
  frequencyLabel?: string;
  autoFrequency?: boolean;
}): string {
  if (!item.frequencyDays || item.frequencyDays <= 0) {
    return "No recurring frequency";
  }
  const label = item.frequencyLabel || `Every ${item.frequencyDays} days`;
  const prefix = item.autoFrequency ? "Needed" : "Repeats";
  if (label.toLowerCase().startsWith("repeats")) {
    return label.replace(/^repeats/i, prefix);
  }
  if (label.toLowerCase().startsWith("needed")) {
    return label.replace(/^needed/i, prefix);
  }
  return `${prefix} ${label.toLowerCase()}`;
}

export function formatTimeRemaining(expiresAt: string, now: Date = new Date()): string {
  const targetMs = Date.parse(expiresAt);
  if (Number.isNaN(targetMs)) return "less than a minute";

  const diffMs = targetMs - now.getTime();
  if (diffMs < 60_000) {
    return "less than a minute";
  }

  if (diffMs < 3_600_000) {
    const minutes = Math.max(1, Math.round(diffMs / 60_000));
    if (minutes === 60) return "1 hour";
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  }

  if (diffMs < 86_400_000) {
    const hours = Math.max(1, Math.round(diffMs / 3_600_000));
    if (hours === 24) return "1 day";
    return `${hours} ${hours === 1 ? "hour" : "hours"}`;
  }

  const days = Math.max(1, Math.round(diffMs / 86_400_000));
  return `${days} ${days === 1 ? "day" : "days"}`;
}

export function formatQuotaResetDate(now: Date = new Date()): string {
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const monthName = nextMonth.toLocaleDateString("en-GB", {
    month: "long",
    timeZone: "UTC",
  });
  return `1${getOrdinalSuffix(1)} ${monthName}`;
}
