/** Secret header values of the REST connections. They stay in this browser (per project) and go to Run only: never into the project, an export or GitHub. */
const keyOf = (projectId: string) => `studio.secrets.${projectId}`;

export function loadSecrets(projectId: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(keyOf(projectId)) ?? "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === "string"));
  } catch {
    return {};
  }
}

export function saveSecret(projectId: string, name: string, value: string): void {
  try {
    const all = loadSecrets(projectId);
    if (value === "") delete all[name];
    else all[name] = value;
    localStorage.setItem(keyOf(projectId), JSON.stringify(all));
  } catch {
    /* private mode or blocked storage: the value just is not remembered */
  }
}

/** The values Run needs: only the keys the project declares, so a stale entry is never sent. */
export function secretEnv(projectId: string, keys: readonly string[]): Record<string, string> {
  const all = loadSecrets(projectId);
  return Object.fromEntries(keys.filter((k) => all[k] !== undefined).map((k) => [k, all[k]]));
}
