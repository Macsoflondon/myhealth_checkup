// Whether a site's robots.txt lets this reader open a path (RFC 9309): the
// group that names us, otherwise the "*" group; the longest matching rule wins,
// and Allow wins a tie. _shared/scrape/robots.ts answers "allowed" when the
// file cannot be read and never looks for our own name, so it is not used here.

interface Group {
  agents: string[];
  rules: Array<{ allow: boolean; path: string }>;
}

function groupsOf(text: string): Group[] {
  const groups: Group[] = [];
  let open = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = /^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i.exec(raw.replace(/#.*$/, ""));
    if (!line) continue;
    const key = line[1]!.toLowerCase();
    const value = line[2]!;
    if (key === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)!.agents.push(value.toLowerCase());
      open = true;
    } else if (key === "allow" || key === "disallow") {
      open = false;
      if (value)
        groups.at(-1)?.rules.push({ allow: key === "allow", path: value });
    }
  }
  return groups;
}

function covers(rule: string, path: string): boolean {
  const anchored = rule.endsWith("$");
  const body = (anchored ? rule.slice(0, -1) : rule)
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*+/g, ".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`).test(path);
}

export function robotsAllow(
  text: string,
  agent: string,
  path: string,
): boolean {
  const groups = groupsOf(text);
  const own = groups.filter((group) =>
    group.agents.includes(agent.toLowerCase()),
  );
  const rules = (
    own.length > 0 ? own : groups.filter((g) => g.agents.includes("*"))
  )
    .flatMap((group) => group.rules)
    .filter((rule) => covers(rule.path, path))
    .sort(
      (a, b) =>
        b.path.length - a.path.length || Number(b.allow) - Number(a.allow),
    );
  return rules[0]?.allow ?? true;
}
