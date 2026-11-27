// Release preflight: typecheck, lint, unit tests, build and the bundle secret scan, in order.
// Every step runs even if an earlier one fails (except the bundle check, which needs a build),
// then a PASS/FAIL table is printed. Exit code 1 if anything failed.
// Usage: npm run preflight            (add --db to also run the pgTAP suite against the local stack)
import { spawnSync } from 'node:child_process'

const steps = [
  { name: 'typecheck', cmd: 'npm', args: ['run', '-s', 'typecheck'] },
  { name: 'lint', cmd: 'npm', args: ['run', '-s', 'lint'] },
  { name: 'unit tests', cmd: 'npx', args: ['vitest', 'run'] },
  { name: 'build', cmd: 'npm', args: ['run', '-s', 'build'] },
  { name: 'bundle check', cmd: 'node', args: ['scripts/check-bundle.mjs'], needs: 'build' },
]
if (process.argv.includes('--db')) steps.push({ name: 'db tests (pgTAP)', cmd: 'npx', args: ['supabase', 'test', 'db'] })

const results = []
for (const step of steps) {
  const dep = step.needs && results.find((r) => r.name === step.needs)
  if (dep && dep.status !== 'PASS') {
    results.push({ name: step.name, status: 'SKIP', seconds: 0, note: `needs ${step.needs}` })
    continue
  }
  console.log(`\n=== ${step.name}: ${step.cmd} ${step.args.join(' ')}`)
  const t0 = Date.now()
  const r = spawnSync(step.cmd, step.args, { stdio: 'inherit', env: process.env })
  const seconds = Math.round((Date.now() - t0) / 100) / 10
  const status = r.status === 0 ? 'PASS' : 'FAIL'
  results.push({ name: step.name, status, seconds, note: r.error ? r.error.message : r.status === 0 ? '' : `exit ${r.status ?? r.signal}` })
}

const w = Math.max(...results.map((r) => r.name.length), 4)
const line = `+-${'-'.repeat(w)}-+------+---------+`
console.log(`\n${line}\n| ${'step'.padEnd(w)} | res  | seconds |\n${line}`)
for (const r of results) console.log(`| ${r.name.padEnd(w)} | ${r.status} | ${String(r.seconds).padStart(7)} |${r.note ? `  ${r.note}` : ''}`)
console.log(line)
const failed = results.filter((r) => r.status !== 'PASS')
console.log(failed.length ? `PREFLIGHT FAIL: ${failed.map((r) => r.name).join(', ')}` : 'PREFLIGHT PASS')
process.exit(failed.length ? 1 : 0)
