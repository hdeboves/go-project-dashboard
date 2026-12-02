export interface TaskOwnerComparable {
  owner?: string | null;
  ownerUserId?: string | null;
}

export interface CurrentUserIdentity {
  id: string;
  name: string;
  email: string;
}

function normalizeToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Returns true if a retroplanning task belongs to the currently logged-in user,
 * matching either exact `ownerUserId` or flexible name / first-name / email matching on `owner`.
 */
export function isTaskAssignedToUser(
  task: TaskOwnerComparable,
  user: CurrentUserIdentity | null | undefined
): boolean {
  if (!user) return false;

  if (task.ownerUserId && task.ownerUserId === user.id) {
    return true;
  }

  const rawOwner = (task.owner ?? "").trim();
  if (!rawOwner) return false;

  const ownerNorm = normalizeToken(rawOwner);
  const fullNameNorm = normalizeToken(user.name || "");
  const emailNorm = normalizeToken(user.email || "");
  const emailLocal = emailNorm.split("@")[0] ?? "";

  if (fullNameNorm && (ownerNorm === fullNameNorm || ownerNorm.includes(fullNameNorm))) {
    return true;
  }

  if (emailNorm && (ownerNorm === emailNorm || ownerNorm.includes(emailNorm))) {
    return true;
  }

  // Split owner field into individual words/tokens (handles "Paul / Hugo", "Paul S.", etc.)
  const ownerWords = ownerNorm.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const userNameParts = fullNameNorm
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
  const firstName = userNameParts[0] ?? "";
  const lastName = userNameParts.length > 1 ? userNameParts[userNameParts.length - 1] : "";

  if (firstName && ownerWords.includes(firstName)) {
    return true;
  }

  if (lastName && lastName.length >= 3 && ownerWords.includes(lastName)) {
    return true;
  }

  if (emailLocal && emailLocal.length >= 3 && ownerNorm === emailLocal) {
    return true;
  }

  return false;
}
