// Update a milestone in .agents/state.json.
// Usage: node scripts/milestone.mjs <id> <todo|in_progress|done|blocked|needs_human> [commit...] [--blocker "text"] [--fail "error"]
import { readFileSync, writeFileSync } from 'node:fs';
const file = new URL('../.agents/state.json', import.meta.url);
const s = JSON.parse(readFileSync(file, 'utf8'));
const [id, status, ...rest] = process.argv.slice(2);
const m = s.milestones[id];
if (!m) { console.error('unknown milestone ' + id); process.exit(1); }
for (let i = 0; i < rest.length; i++) {
  if (rest[i] === '--blocker') m.blocker = rest[++i];
  else if (rest[i] === '--fail') { m.attempts += 1; m.last_error = rest[++i]; }
  else if (!m.commits.includes(rest[i])) m.commits.push(rest[i]);
}
if (status) m.status = status;
const order = Object.keys(s.milestones);
const next = order.find((k) => ['todo', 'in_progress'].includes(s.milestones[k].status) &&
  s.milestones[k].depends_on.every((d) => s.milestones[d].status === 'done'));
s.current_milestone = next || null;
s.current_epic_id = next ? next.split('.')[0] : null;
s.last_updated_iso = new Date().toISOString();
writeFileSync(file, JSON.stringify(s, null, 2) + '\n');
console.log(`${id} -> ${m.status}; next: ${s.current_milestone}`);
