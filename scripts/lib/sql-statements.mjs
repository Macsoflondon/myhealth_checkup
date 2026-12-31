/**
 * Splits SQL into its top-level statements the way PostgreSQL reads it, for
 * the checks that look for a statement in a migration. A regular expression
 * cannot do it: "-- it costs $$" opens no body, and '--' in a string opens no
 * comment, so a pattern that guesses can hide the statement that follows.
 */

/**
 * @param {string} sql
 * @returns {{ text: string, strings: string[], bodies: string[] }[]}
 *   `text` is the statement without comments, on one line, with '' for each
 *   string and dollar-quoted body. `strings` and `bodies` hold what stood
 *   there, in order.
 */
export function sqlStatements(sql) {
  const statements = [];
  let text = "";
  let strings = [];
  let bodies = [];
  const close = () => {
    const line = text.replace(/\s+/g, " ").trim();
    if (line) statements.push({ text: line, strings, bodies });
    text = "";
    strings = [];
    bodies = [];
  };
  let i = 0;
  while (i < sql.length) {
    const rest = sql.slice(i, i + 2);
    if (rest === "--") {
      const end = sql.indexOf("\n", i);
      i = end < 0 ? sql.length : end;
      text += " ";
    } else if (rest === "/*") {
      // Comments nest.
      let depth = 1;
      i += 2;
      while (i < sql.length && depth > 0) {
        const two = sql.slice(i, i + 2);
        if (two === "/*") depth++;
        if (two === "*/") depth--;
        i += two === "/*" || two === "*/" ? 2 : 1;
      }
      text += " ";
    } else if (sql[i] === "'") {
      // E'...' takes a backslash as an escape. A plain string does not.
      const escapes = /(?:^|[^\w$])e$/i.test(text.slice(-2));
      let end = i + 1;
      while (end < sql.length) {
        if (escapes && sql[end] === "\\") end += 2;
        else if (sql[end] !== "'") end++;
        else if (sql[end + 1] === "'") end += 2;
        else break;
      }
      strings.push(sql.slice(i + 1, end).replaceAll("''", "'"));
      text += "''";
      i = end + 1;
    } else if (sql[i] === '"') {
      let end = i + 1;
      while (end < sql.length) {
        if (sql[end] !== '"') end++;
        else if (sql[end + 1] === '"') end += 2;
        else break;
      }
      text += sql.slice(i, end + 1);
      i = end + 1;
    } else {
      const tag =
        sql[i] === "$" && !/[\w$]$/.test(text)
          ? /^\$(?:[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*)?\$/.exec(
              sql.slice(i, i + 80),
            )?.[0]
          : undefined;
      if (tag) {
        const from = i + tag.length;
        const end = sql.indexOf(tag, from);
        const stop = end < 0 ? sql.length : end;
        bodies.push(sql.slice(from, stop));
        text += "''";
        i = stop + tag.length;
      } else if (sql[i] === ";" && !insideAtomic(text)) {
        close();
        i++;
      } else {
        text += sql[i];
        i++;
      }
    }
  }
  close();
  return statements;
}

/** Between "begin atomic" and its "end", a semicolon ends no statement. */
function insideAtomic(text) {
  // A quoted name can hold any words: "begin atomic" is then only a name.
  const bare = text.replace(/"(?:[^"]|"")*"/g, '""');
  const at = bare.search(/\bbegin\s+atomic\b/i);
  if (at < 0) return false;
  const words = bare.slice(at).match(/\b(?:begin|case|end)\b/gi) ?? [];
  let depth = 0;
  for (const word of words) depth += word.toLowerCase() === "end" ? -1 : 1;
  return depth > 0;
}
