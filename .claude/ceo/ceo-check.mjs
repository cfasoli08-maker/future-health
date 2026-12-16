// 8.1 R5b (15 Dec 2026): the Done test is walk-gate.mjs needsWalk's meaning label (two claude-opus-5-5 calls with the
// job facts, signed, bound to this chat, his message and this exact reply); the hold is bounded (outage text).
// Free reply check. Christopher, 14 Oct 2026: the Opus reply gate burned his Claude allowance
// (87 runs, 42 replies sent back). This one uses no AI: plain rules, in a few milliseconds.
// Runs only in sessions he is attending (the desktop app). It sends a reply back once at most.
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '16' // 8.1: file stats run side by side
import { readFileSync, writeFileSync, appendFileSync, openSync, readSync, fstatSync, closeSync, readdirSync, statSync, mkdirSync } from 'node:fs'
import { join, isAbsolute, relative, dirname } from 'node:path'
import { modelFamily, unapprovedAI } from 'file:///C:/Users/User/.claude/hooks/guards/approved-tools.mjs'
import { pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { readdir as readdirP, stat as statP } from 'node:fs/promises'

const log = (s) => { try { appendFileSync(process.env.CEO_CHECK_LOG || join(process.env.USERPROFILE || '', '.claude', 'hooks', 'ceo-check.log'), `${new Date().toISOString()} ${s}\n`) } catch {} }
const pass = () => process.exit(0)
// 7.18: set as soon as the walk gate has a finding, so a later crash in any other gate still holds the Done (last catch).
let walkBlock = ''
const emitBlock = (reason) => { process.stdout.write(JSON.stringify({ decision: 'block', reason })); process.exit(0) }

// 8.1 code-change scan, shared by the hook and its bounded "--stat-files" child.
// Repair 1 (PROOF-8.1.md E3): every file is code unless it is on this FIXED not-code list (proof, note, image, log,
// office and backup files, and proof or output folders). A list of code types always misses one (.mts, .c, .env).
const NOT_CODE_EXT = /\.(?:md|markdown|txt|log|jsonl|csv|tsv|png|jpe?g|gif|webp|bmp|ico|pdf|docx?|xlsx?|pptx?|zip|7z|gz|bak|orig|tmp|swp|lnk)$/i
const NOT_CODE_DIR = /^(?:node_modules|__pycache__|review|reviews|proofs?|backups?|handbacks?|briefs?|logs?|results|coverage|tmp|temp)$/i
// Repair 2 (RESULT.md K1, K2): built output (dist, build, out) and hidden folders (.github, .vercel) ship, so they are
// code; only version-control and tool-cache folders are skipped. In a served folder (public, static, content, assets)
// every file ships, so notes, data and images there are code too.
const SKIP_DOT = /^\.(?:git|svn|hg|cache|next|nuxt|turbo|parcel-cache|pytest_cache|mypy_cache|ruff_cache|venv|tox|idea|vscode|codex|claude|job-shots|DS_Store)$/i
const SERVED_DIR = /^(?:public|static|content|assets|www|wwwroot|htdocs|site|templates|pages|data)$/i
const skipDir = (name, f) => (name.startsWith('.') ? SKIP_DOT.test(name) : NOT_CODE_DIR.test(name)) || ARCHIVE.test(f)
const notCode = (name, served) => served ? /\.(?:bak|before|orig)(?:[-.]|$)|\.bak-|\.before-|\.(?:tmp|swp|lnk)$/i.test(name) : NOT_CODE_FILE(name)
const NOT_CODE_FILE = (n) => NOT_CODE_EXT.test(n) || /\.(?:bak|before|orig)(?:[-.]|$)|\.bak-|\.before-/i.test(n) || /^(?:RE)?PLAN[-_.\w]*\.json$|^(?:PROOF|REVIEW|WALK|HANDBACK|ATTACK|BOARD|SCORECARD|EVIDENCE|BASELINE|REPLAY)/.test(n) || /\.plan\.json$|^package-lock\.json$/i.test(n)
const ARCHIVE = /[\\/]Wiki[\\/]Archive(?:[\\/]|$)/i
const newestCode = (dir, depth, st, served = false) => {
  let ents
  try { ents = readdirSync(dir, { withFileTypes: true }) } catch { return }
  for (const e of ents) {
    if (++st.n > 8000 || performance.now() > st.deadline) { st.over = true; return }
    const f = join(dir, e.name)
    if (e.isDirectory()) { if (depth < 8 && !skipDir(e.name, f)) newestCode(f, depth + 1, st, served || SERVED_DIR.test(e.name)); continue }
    if (!e.isFile() || notCode(e.name, served)) continue
    try { const t = statSync(f).mtimeMs; if (t > st.t) { st.t = t; st.file = f } } catch {}
  }
}
// The same scan with the stats run side by side (a 3,000-file folder in a fraction of the time), and bounded: when the
// deadline passes, the scan is marked over (which holds the Done) even if a stat is still hanging.
const scanWork = async (dir, depth, st, served = false) => {
  let ents
  try { ents = await readdirP(dir, { withFileTypes: true }) } catch { return }
  const jobs = []
  for (const e of ents) {
    if (++st.n > 8000 || performance.now() > st.deadline) { st.over = true; break }
    const f = join(dir, e.name)
    if (e.isDirectory()) { if (depth < 8 && !skipDir(e.name, f)) jobs.push(scanWork(f, depth + 1, st, served || SERVED_DIR.test(e.name))); continue }
    if (!e.isFile() || notCode(e.name, served)) continue
    jobs.push(statP(f).then((s) => { if (s.mtimeMs > st.t) { st.t = s.mtimeMs; st.file = f } }, () => {}))
  }
  await Promise.all(jobs)
}
const newestCodeAsync = async (dir, depth, st) => {
  let timer
  const late = new Promise((res) => { timer = setTimeout(() => { st.over = true; res() }, Math.max(0, st.deadline - performance.now())) })
  await Promise.race([scanWork(dir, depth, st), late])
  clearTimeout(timer)
}
// Repair 1 (E5): a "Files:" path outside the job folder can hang (a network share, a cold cloud drive), and a stat
// cannot be cut short inside this process. So those paths are read by a child process that the hook kills at its time
// limit; a kill or any fault holds the Done. This mode reads {paths, ms} on stdin and prints {t, file, missing, over}.
if ((process.argv || []).includes('--stat-files')) {
  try {
    const q = JSON.parse(readFileSync(0, 'utf8') || '{}'), st = { n: 0, t: 0, file: '', over: false, deadline: performance.now() + (Number(q.ms) || 300) }, missing = []
    const hold = Number(process.env.CEO_CHECK_STAT_DELAY) // test only: a stat that hangs
    if (hold > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, hold)
    for (const p of q.paths || []) {
      try { const s = statSync(p); if (s.isDirectory()) newestCode(p, 0, st); else if (s.mtimeMs > st.t) { st.t = s.mtimeMs; st.file = p } } catch { missing.push(p) }
    }
    process.stdout.write(JSON.stringify({ t: st.t, file: st.file, missing, over: st.over }))
  } catch (e) { process.stdout.write(JSON.stringify({ error: String((e && e.message) || e) })) }
  process.exit(0)
}

try {
if (process.env.CLAUDE_CODE_REMOTE !== 'true') pass()
let input = {}
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}') } catch { pass() }
// 7.18: a Done sent again after a block (stop_hook_active) is still checked for its walk, or the block is only a
// nudge the chat walks past by repeating itself. Every other gate still lets a repeated reply through.
const again = !!input.stop_hook_active
// 9.1 to 9.3 (Addendum 11, coder Z8): the order lock runs first, before any pass, and on a repeat (stop_hook_active)
// too. order-lock.mjs caps its own blocks at 3 per message of his, so a chat is never held forever; any fault passes.
if ((process.argv || []).includes('--second-yes-only')) {
  try {
    const { check: orderLock } = await import('./guards/order-lock.mjs')
    const r = orderLock(input)
    if (r && r.decision === 'block') { log(`order lock blocked: ${String(r.reason).slice(0, 160)}`); emitBlock(r.reason) }
  } catch (e) { log(`ORDER LOCK ALARM: the order lock did not run: ${String(e && e.stack || e).slice(0, 300)}`) }
}

const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n') : ''
let reply = '', previousReplies = [], lastRequest = '', turnHandbacks = []
// Category 10 (Z9): his last own message (not a Stop hook feedback, task notice or summary), its time, and the
// reply just before it (a delay line he may be answering).
let hisMsg = '', hisMsgAt = 0, priorReply = '', hisReadFail = '', hisReadFailCount = 0
const READ_FAIL_HOLDS = 3
// 7.11 repair 1: the live Stop hook (--second-yes-only) reads last_assistant_message first. With no
// such field it reads only the last 256 KB of the transcript, so a 10 MB chat stays under 300 ms.
const secondYesOnly = (process.argv || []).includes('--second-yes-only')
const tail = (path) => {
  const fd = openSync(path, 'r')
  try { const size = fstatSync(fd).size, n = Math.min(size, 256 * 1024), b = Buffer.alloc(n); readSync(fd, b, 0, n, size - n); return b.toString('utf8') } finally { closeSync(fd) }
}
// Repair 3: the turn is still read (tail only) to see a Problem or CEO decision sent earlier in this turn.
const lastMessage = secondYesOnly && typeof input.last_assistant_message === 'string' && input.last_assistant_message.trim() ? input.last_assistant_message : ''
let turnReplies = []
try {
  const turns = []
  for (const l of (secondYesOnly ? tail(input.transcript_path) : readFileSync(input.transcript_path, 'utf8')).split('\n')) {
    if (!l) continue
    let e; try { e = JSON.parse(l) } catch { continue }
    // Z1 Repair 1: a worker's final report arrives as a meta user entry "[Subagent hand-back]" (7.15 reads it).
    if (e.isMeta && !e.isSidechain && e.type === 'user' && e.message) {
      const h = textOf(e.message.content)
      if (h.includes('[Subagent hand-back]')) turns.push({ who: 'hand', id: e.uuid || e.timestamp || h.slice(0, 60), agent: (/<agent-message from="([^"]+)"/.exec(h) || [])[1] || '?', t: (h.split(/The report follows:\s*/)[1] || h).split('</agent-message>')[0] })
      continue
    }
    if (e.isSidechain || e.isMeta || !e.message) continue
    const t = textOf(e.message.content)
    if (e.type === 'user' && e.message.role === 'user' && t && !/^<(system-reminder|command-|local-command)/.test(t.trim())) turns.push({ who: 'user', t, ts: e.timestamp })
    else if (e.type === 'assistant' && t) turns.push({ who: 'claude', t, ts: e.timestamp })
  }
  let last = -1
  turns.forEach((x, i) => { if (x.who === 'user') last = i })
  lastRequest = turns.filter(x => x.who === 'user' && !/^Stop hook feedback:/.test(x.t)).at(-1)?.t || '';
  previousReplies = turns.filter(x => x.who === 'claude').slice(0, -1).map(x => x.t);
  turnReplies = turns.slice(last + 1).filter((x) => x.who === 'claude').map((x) => x.t)
  turnHandbacks = turns.slice(last + 1).filter((x) => x.who === 'hand').map((x) => ({ id: x.id, agent: x.agent, text: x.t }))
  let his = -1
  turns.forEach((x, i) => { if (x.who === 'user' && !/^\s*(?:Stop hook feedback:|<task-notification>|<agent-message|This session is being continued)/.test(x.t)) his = i })
  if (his >= 0) { hisMsg = turns[his].t; hisMsgAt = Date.parse(turns[his].ts) || 0; priorReply = turns.slice(0, his).filter((x) => x.who === 'claude').at(-1)?.t || '' }
  reply = lastMessage || turnReplies.at(-1) || ''
} catch { if (!lastMessage) pass(); reply = lastMessage }
// 8.1 R4 (ATTACK.md D; PROOF-10-R3.md blocker 1). Root cause: his message was read from two places (lastRequest and
// hisMsg, each with its own skip list) and only from the last 256 KB, so on a long turn his real words were never seen.
// Now ONE source: walk-gate's lastHisTurn scans back from the end with no size cap and (R3f, 10.2) no time cut,
// skips task notices, agent messages, scheduled tasks, Floor watch alerts, Stop feedback and resume lines, and that
// one value feeds every consumer: the clock lock, the walk gate, the greeting and the stop-order checks.
try {
  const WG0 = await import(process.env.WALK_GATE_MODULE ? pathToFileURL(process.env.WALK_GATE_MODULE).href : './guards/walk-gate.mjs')
  if (typeof WG0.lastHisTurn === 'function' && typeof input.transcript_path === 'string') {
    const h = WG0.lastHisTurn(input.transcript_path)
    if (h) { hisMsg = h.text; hisMsgAt = Date.parse(h.ts) || 0; priorReply = h.prior }
    else { hisMsg = ''; hisMsgAt = 0; priorReply = '' }
  } else if (hisMsg && WG0.NOT_HIS && WG0.NOT_HIS.test(hisMsg)) hisMsg = ''
} catch (e) {
  // R3f (10.2): a failed read of his words is never silent: it is alarmed here and judged in the clock block below,
  // which holds ONLY a chat that owns a job clock, and only READ_FAIL_HOLDS times in a row (then it passes, alarmed).
  hisReadFail = String((e && e.message) || e).slice(0, 200)
  log(`ALARM 10.2: his-message scan failed: ${hisReadFail}`)
}
// R3f (10.2) review item 4: the read-fail count per chat. Reset by the next good read of his words.
{
  const rfFile = join(process.env.GUARDS_JOBS_DIR || join(process.env.USERPROFILE || '', '.claude', 'jobs'), 'floor-watch', 'his-read-fail.json')
  const sid0 = typeof input.session_id === 'string' ? input.session_id : ''
  let m = {}; try { m = JSON.parse(readFileSync(rfFile, 'utf8')) || {} } catch {}
  if (sid0 && (hisReadFail || m[sid0])) {
    if (hisReadFail) m[sid0] = (Number(m[sid0]) || 0) + 1; else delete m[sid0]
    hisReadFailCount = Number(m[sid0]) || 0
    try { mkdirSync(dirname(rfFile), { recursive: true }); writeFileSync(rfFile, JSON.stringify(m)) } catch {}
  }
}
lastRequest = hisMsg
if (!reply.trim()) pass()
// ---- Category 10 (Addendum 11, coder Z9). The clock and the crew are locks. ----
// Root cause: the 50/80 alarms and re-plans only logged, a late plan was saved, and each new plan name started a new
// clock, so nothing ever held a late job. Now the job's one clock lock (guards\clock-lock.mjs) is read here, before
// every pass (the not-done line, the transfer line and a repeated reply included):
//  10.3 while a piece is past its box, the job is 50 or 80 percent behind, past due, or its plan was refused, every
//       reply from the chat that owns the clock is held until real coder starts after that moment show the added lanes;
//  10.4 "on pace", "on track", "on time" and the like need every piece inside its box;
//  10.2 his logged yes to a delay line, or his own new time, moves the due; a no, a question or "yes but" moves nothing.
// Fail CLOSED for a chat that owns a job clock: a crash or a bad import holds the reply instead of letting it through.
if (secondYesOnly) {
  const sid = typeof input.session_id === 'string' ? input.session_id : ''
  let clockBlock = ''
  try {
    if (process.env.CEO_CHECK_CLOCK_CRASH === '1') throw new Error('test crash (CEO_CHECK_CLOCK_CRASH)')
    const CL = await import(process.env.CLOCK_LOCK_MODULE ? pathToFileURL(process.env.CLOCK_LOCK_MODULE).href : './guards/clock-lock.mjs')
    // R2 (A6): the transcript path lets the clock find his words in his own transcript; only those move a due.
    // R3f (10.2) item 4: his words could not be read. Hold only a chat that owns a job clock, at most READ_FAIL_HOLDS
    // Stops in a row; then pass with the alarm logged. A chat with no clock is never held for it.
    if (hisReadFail && typeof CL.findLock === 'function' && sid && CL.findLock({ sid, now: Number(process.env.CEO_CHECK_NOW) || Date.now() })) {
      if (hisReadFailCount <= READ_FAIL_HOLDS) emitBlock(`Clock lock (10.2): his last message could not be read from the transcript (${hisReadFail}). This chat owns a job clock, so the Stop is held (${hisReadFailCount} of ${READ_FAIL_HOLDS}) so his yes is not lost. Fix the transcript read. After ${READ_FAIL_HOLDS} holds it passes with the alarm in ceo-check.log.`)
      log(`ALARM 10.2: read failed ${hisReadFailCount} times in a row; hold limit reached, Stop passes`)
    }
    clockBlock = CL.stopCheck({ sid, cwd: typeof input.cwd === 'string' ? input.cwd : '', reply, hisMsg, hisMsgAt, priorReply, transcriptPath: typeof input.transcript_path === 'string' ? input.transcript_path : '', now: Number(process.env.CEO_CHECK_NOW) || Date.now() })
  } catch (e) {
    log(`clock lock check crashed: ${String((e && e.stack) || e).replace(/\s+/g, ' ').slice(0, 300)}`)
    let held = false
    try {
      // R2 (B6, B7): the same lock folder clock-lock.mjs uses (CLOCK_LOCK_DEADLINES too), and every file that names
      // the chat: the lock file, its backup and its journals (a lock file held open is still found by its journal).
      const ld = process.env.CLOCK_LOCK_DIR || join(process.env.CLOCK_LOCK_DEADLINES || join(process.env.GUARDS_JOBS_DIR || join(process.env.USERPROFILE || '', '.claude', 'jobs'), 'deadlines'), 'locks')
      held = !!sid && readdirSync(ld).some((n) => /^(?:[fs]-[0-9a-f]{20}(?:\.bak)?\.json|[fs]-[0-9a-f]{20}\.journal\.jsonl|journal\.jsonl)$/.test(n) && (() => { try { return readFileSync(join(ld, n), 'utf8').includes(sid) } catch { return false } })())
    } catch {}
    if (held) clockBlock = `Clock lock (Category 10): the clock check crashed (${String((e && e.message) || e).slice(0, 120)}), and this chat owns a job clock, so this reply is held: a crash never lets a late job through. It is logged in ceo-check.log. Run node C:\\Users\\User\\.claude\\hooks\\guards\\clock-lock.mjs status, add the lanes it names, and get the check fixed. This block is not his yes.`
  }
  if (clockBlock) { log(`clock lock blocked: ${clockBlock.slice(0, 300)}`); emitBlock(clockBlock) }
}
// 8.1 repair 1: the two early passes (the not-done line, the transfer line) now run AFTER the 8.1 walk check, so a
// done claim hidden in an allowed shape is still read (PROOF-8.1.md E1e).

// ---- 8.1 (was 7.18; Addendum 11, rule 5a). Done needs a live walk. ----
// Root cause: a Done reply was checked only for its words and a reviewer's name. Nothing read whether a fresh walker
// passed the work on live after the last change, so a chat could say Done (or "it's done and live" in a Report) on
// untested work. Now, in a job chat, any reply that claims the work is done, finished, complete or live is blocked
// unless the job folder's NEWEST walk proof (WALK*.md in the folder, proofs\ or review\) says PASS, names a walker
// who is not the coder and not the coder's model family, is newer than the job's newest code file, and has a PASS
// row for every can-do task in .job-shots\CAN-DO.md (or CAN-DO.md says "Screens: none" with his approval line).
// A job chat: FOREMAN-LOG.md in the Stop input's cwd, or an open job clock (<jobs>\deadlines\*.json, not closed)
// whose session is this chat. Nothing comes from tool tracking, so a chat that never touched the folder is still held.
const DONE_LINE = /^\s*Christopher,\s*all the tasks in the above prompt are completed/i
// 8.1 R3 (PROOF-8.1-R2.md): the R1/R2 word-list claim reader is gone. Which replies need a walk is decided by
// guards\walk-gate.mjs from the allowed reply SHAPES (REPLY-RULES rule 9), not from claim words.
const isFileAt = (p) => { try { return statSync(p).isFile() } catch { return false } }
const jobFolders = () => {
  const out = []
  const cwd = typeof input.cwd === 'string' ? input.cwd : ''
  if (cwd && isAbsolute(cwd) && isFileAt(join(cwd, 'FOREMAN-LOG.md'))) out.push(cwd)
  const sid = typeof input.session_id === 'string' ? input.session_id : ''
  if (sid) {
    const cd = join(process.env.GUARDS_JOBS_DIR || join(process.env.USERPROFILE || '', '.claude', 'jobs'), 'deadlines')
    let names = []
    try { names = readdirSync(cd) } catch {}
    for (const nm of names) {
      if (!/\.json$/i.test(nm) || /\.plan\.json$/i.test(nm)) continue
      let c
      try { c = JSON.parse(readFileSync(join(cd, nm), 'utf8')) } catch { continue }
      // Repair 2 (RESULT.md K7): a clock this chat opened keeps it a job chat after the clock is closed, so closing the
      // clock and leaving the folder cannot turn a Done into a non-job reply.
      if (c && c.session === sid && typeof c.folder === 'string' && isAbsolute(c.folder)) out.push(c.folder)
    }
  }
  return out.filter((f, i) => out.findIndex((g) => g.toLowerCase().replace(/[\\/]+$/, '') === f.toLowerCase().replace(/[\\/]+$/, '')) === i)
}
// Model family (can-do-walk SKILL.md step 4): Codex, GPT, OpenAI and ChatGPT are one; Claude, Opus, Fable, Sonnet another.
// 8.4 (coder Z11): one allow list (hooks\guards\approved-tools.mjs) for every walker and checker name. The old guess here
// read "Qwen (not Claude)" as Claude and let an unknown model through; now a non-approved AI word anywhere fails.
const family = (s) => modelFamily(s) || ''
const idWords = (s) => String(s).toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length >= 2 && !/^(?:the|a|an|of|and|coder|builder|walker|checker|agent|subagent|fresh|new|seat|session|chat|by|model|wrote|none|code|this|that|work|it|who|is|was|claude|codex|opus|fable|sonnet|haiku|gpt|chatgpt|openai|anthropic|reviewer|walked)$/.test(x))
const sameId = (builder, name) => { const b = idWords(builder), n = new Set(idWords(name)); return b.length > 0 && b.every((x) => n.has(x)) }
const WALK_FILE = /^WALK(?:[-_. ][^\\/]*)?\.md$/i
const stamp = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
const normText = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const walkMissing = async (folder) => {
  const listPath = [join(folder, '.job-shots', 'CAN-DO.md'), join(folder, 'CAN-DO.md')].find(isFileAt)
  if (!listPath) return [`no can-do list (${join(folder, '.job-shots', 'CAN-DO.md')}: "Builder: <name>", "Approved by Christopher: yes" after his yes, and one "- [TODO] <task> | checker: pending | shot: pending" line per task, or "Screens: none")`]
  const lines = readFileSync(listPath, 'utf8').split(/\r?\n/)
  const miss = []
  const approved = lines.some((l) => { const a = /^\s*Approved by Christopher:\s*(.*?)\s*$/i.exec(l)?.[1]; return a && /\b(?:yes|approved?|go|build it)\b/i.test(a) && !/\b(?:no|not|reject(?:ed)?|redo|pending|wait)\b/i.test(a) })
  const screensNone = lines.some((l) => /^\s*Screens:\s*none\b/i.test(l))
  const builders = lines.flatMap((l) => { const m = /^\s*(?:Builders?|Coders?|Built by)\s*:\s*(.+)$/i.exec(l); return m ? m[1].split(/\s*[,;]\s*|\s+and\s+/).filter(Boolean) : [] })
  const files = lines.flatMap((l) => { const m = /^\s*Files?\s*:\s*(.+)$/i.exec(l); return m ? m[1].split(/\s*[;,|]\s*/).map((x) => x.trim().replace(/^["'`]|["'`]$/g, '')).filter(Boolean) : [] })
  const tasks = []
  for (const l of lines) { const m = /^\s*(?:[-*+]|(\d+)[.)])\s*\[(?:PASS|FAIL|TODO)\]\s+([^|]+?)\s*(?:\|.*)?$/i.exec(l); if (m) tasks.push({ n: m[1] ? Number(m[1]) : tasks.length + 1, text: m[2].trim() }) }
  if (!approved) miss.push(screensNone ? 'CAN-DO.md says "Screens: none" but has no "Approved by Christopher: yes" line (only his yes in chat makes it)' : 'CAN-DO.md has no "Approved by Christopher: yes" line (only his yes in chat makes it)')
  if (screensNone && !tasks.length) return miss
  if (!tasks.length) miss.push('CAN-DO.md has no can-do task lines ("- [TODO] <task> | checker: pending | shot: pending")')
  if (!builders.length) miss.push('CAN-DO.md has no "Builder: <name>" line, so the walker cannot be told from the coder')
  // Repair 1 (E4): a builder named by id only ("Builder: Z6") hid its family, so the family check never ran.
  else if (!builders.some((b) => family(b))) miss.push(`the "Builder:" line in CAN-DO.md (${builders.join(', ')}) names no model, so the walker cannot be shown to be another family; write it as "Builder: <id> (<model>)", for example "Builder: Z6 (Codex)"`)
  const walks = []
  const addWalks = (d) => { let ns = []; try { ns = readdirSync(d) } catch { return } for (const nm of ns) if (WALK_FILE.test(nm)) { try { const s = statSync(join(d, nm)); if (s.isFile()) walks.push({ path: join(d, nm), t: s.mtimeMs }) } catch {} } }
  addWalks(folder); addWalks(join(folder, 'proofs')); addWalks(join(folder, 'review'))
  try { for (const e of readdirSync(join(folder, 'review'), { withFileTypes: true })) if (e.isDirectory()) addWalks(join(folder, 'review', e.name)) } catch {}
  if (!walks.length) { miss.push('no walk proof (no WALK*.md in the job folder, proofs\\ or review\\)'); return miss }
  const w = walks.sort((a, b) => b.t - a.t)[0], rel = relative(folder, w.path)
  const wl = readFileSync(w.path, 'utf8').split(/\r?\n/)
  // Verdict: line 1 (PASS / FAIL, or "N PASS, M FAIL") and any "Verdict:" line. A missing verdict is not PASS.
  let verdict = ''
  for (const h of [wl.find((l) => l.trim()) || '', ...wl.filter((l) => /^\W*Verdict\s*:/i.test(l))]) {
    const counts = /\b(\d+)\s+PASS(?:ED)?\b[^\n]*?\b(\d+)\s+FAIL(?:ED)?\b/i.exec(h)
    const v = counts && Number(counts[2]) ? 'FAIL' : /^\W*(?:Verdict\s*:\W*)?(PASS|FAIL)\b/i.exec(h)?.[1]?.toUpperCase() || (counts ? 'PASS' : '')
    if (v === 'FAIL' || (v && !verdict)) verdict = v
  }
  if (!verdict) miss.push(`the newest walk ${rel} gives no verdict (its first line must be PASS or FAIL)`)
  else if (verdict === 'FAIL') miss.push(`the newest walk ${rel} says FAIL`)
  // Task rows, read one by one (never trust a head count): "- [PASS] task | checker: X", "| 17 | PASS |", "**Task 9: PASS".
  const rows = []
  for (const l of wl) {
    let m
    if ((m = /^\s*(?:[-*+]|\d+[.)])\s*\[(PASS|FAIL|TODO|BLOCKED)\]\s+([^|]+?)\s*(?:\|(.*))?$/i.exec(l))) rows.push({ v: m[1].toUpperCase(), text: m[2], id: /^(?:task|can-?do|step)?\s*#?\s*(\d+)\b/i.exec(m[2].trim())?.[1], checker: (/checker:\s*([^|]*)/i.exec(m[3] || '')?.[1] || '').trim(), shot: /\bshot:/i.test(m[3] || '') ? (/shot:\s*([^|]*)/i.exec(m[3])[1] || '').trim() : null })
    else if ((m = /^\s*\|\s*\**\s*(?:task|can-?do|step)?\s*#?\s*([A-Za-z]{0,2}\d+[a-z]?)\s*\**\s*\|\s*\**\s*(PASS|FAIL|TODO|BLOCKED|SKIP\w*|N\/A)\b/i.exec(l))) rows.push({ v: m[2].toUpperCase(), id: m[1] })
    else if ((m = /^\s*(?:[-*]\s+)?\**\s*(?:task|can-?do|step)?\s*#?\s*([A-Za-z]{0,2}\d+[a-z]?)\s*[:,.)]\s*\**\s*(PASS|FAIL|TODO|BLOCKED)\b/i.exec(l))) rows.push({ v: m[2].toUpperCase(), id: m[1] })
  }
  const idKey = (x) => /^\d+$/.test(x) ? String(Number(x)) : String(x).toLowerCase()
  const badRows = rows.filter((r) => r.v !== 'PASS')
  if (badRows.length) miss.push(`the newest walk ${rel} marks ${badRows.slice(0, 5).map((r) => `${r.id ? `can-do task ${r.id}` : `"${r.text.slice(0, 40)}"`} ${r.v}`).join(', ')}`)
  // Repair 1 (E2): each can-do task needs its OWN PASS row. A row is used for one task only (matched by its number,
  // else by its text), so one row that names every task covers just one of them.
  const used = new Set(), uncovered = []
  for (const t of tasks) {
    const k = normText(t.text)
    let i = rows.findIndex((r, j) => !used.has(j) && r.v === 'PASS' && r.id && idKey(r.id) === String(t.n))
    if (i < 0) i = rows.findIndex((r, j) => { if (used.has(j) || r.v !== 'PASS' || !r.text) return false; const p = normText(r.text); return p === k || (Math.min(p.length, k.length) >= 12 && (p.includes(k) || k.includes(p))) })
    if (i < 0) uncovered.push(t); else used.add(i)
  }
  if (uncovered.length) miss.push(`the newest walk ${rel} has no PASS row for ${uncovered.slice(0, 5).map((t) => `can-do task ${t.n} ("${t.text.slice(0, 40)}")`).join(', ')}${uncovered.length > 5 ? ` and ${uncovered.length - 5} more` : ''}`)
  // The walker: a "Walker:" / "walked by" line, or the rows' checker names. Never the coder, never the coder's family.
  const walkerLine = (wl.find((l) => /\b(?:walker|walked by)\b/i.test(l)) || '').trim()
  const checkers = [...new Set(rows.map((r) => r.checker).filter((x) => x && !/^(?:pending|none|-|n\/a)$/i.test(x)))]
  if (!walkerLine && !checkers.length) miss.push(`the newest walk ${rel} names no walker (add a "Walker: <name and model>" line)`)
  else if (walkerLine && !family(walkerLine)) miss.push(`the walker line in ${rel} does not name the walker's model, so it cannot be shown to be another family than the coder`)
  const people = [...(walkerLine ? [['walker', walkerLine]] : []), ...checkers.map((c) => ['checker', c])]
  // 8.4: only Claude, Codex or ChatGPT may walk (SETTINGS-CORE rule 27; Christopher Fasoli\INDEX.md line 1003). ChatGPT in Chrome is the backup when Codex is out.
  for (const [role, name] of people) if (unapprovedAI(name) || ((role === 'walker' || !walkerLine) && !modelFamily(name))) miss.push(`the ${role} "${name.slice(0, 60)}" is not an approved model: only Claude, Codex or ChatGPT walk (rule 27). Codex out? ChatGPT in Chrome walks: give it the can-do list, the fresh shots and the page text, save its verdict word for word with "Walker: ChatGPT"`)
  const clash = []
  for (const [role, name] of people) for (const b of builders) {
    if (family(b) && family(b) === family(name)) clash.push(`the ${role} "${name.slice(0, 60)}" is the same model family as the builder "${b}" (Codex, GPT, OpenAI and ChatGPT are one family; Claude, Opus, Fable and Sonnet are another)`)
    else if (sameId(b, name)) clash.push(`the ${role} "${name.slice(0, 60)}" is the coder "${b}"`)
  }
  miss.push(...new Set(clash))
  // Fresh: newer than the newest code file in the job folder and on its "Files:" lines (a hook job's code lives outside).
  const st = { n: 0, t: 0, file: '', over: false, deadline: Math.min(walkDeadline - 300, performance.now() + 900) }
  await newestCodeAsync(folder, 0, st)
  // Repair 1 (E5): every file check is bounded. Inside the job folder (the chat's own, warm folder) the scan stops at
  // its budget. A network path is never touched. Any other outside path is read by a child that is killed at its time
  // limit. Every one of these that runs out of time, faults or is not found HOLDS the Done.
  const outside = []
  for (const f of files) {
    const p = isAbsolute(f) ? f : join(folder, f)
    if (ARCHIVE.test(p)) continue
    if (/^(?:\\\\|\/\/)/.test(p)) { miss.push(`the "Files:" path ${p} in CAN-DO.md is a network path, which the hook will not wait on; name the local copy of the code`); continue }
    const r = relative(folder, p)
    if (r && !r.startsWith('..') && !isAbsolute(r)) { try { const s = statSync(p); if (s.isDirectory()) await newestCodeAsync(p, 0, st); else if (s.mtimeMs > st.t) { st.t = s.mtimeMs; st.file = p } } catch { miss.push(`the "Files:" path ${p} in CAN-DO.md is not found`) } }
    else outside.push(p)
  }
  if (outside.length) {
    const ms = Math.round(Math.max(250, Math.min(900, walkDeadline - performance.now()))) // spawnSync needs a whole number
    const c = spawnSync(process.execPath, [process.argv[1], '--stat-files'], { input: JSON.stringify({ paths: outside, ms: Math.max(100, ms - 150) }), timeout: ms, encoding: 'utf8', windowsHide: true })
    let r = null
    try { r = c.error || c.signal ? null : JSON.parse(c.stdout) } catch {}
    if (!r || r.error) miss.push(`the "Files:" paths in CAN-DO.md (${outside.join('; ')}) could not be checked within ${Math.round(ms)} ms${r && r.error ? ` (${r.error})` : ''}; the Done is held until they can be read fast (name local paths)`)
    else {
      for (const p of r.missing || []) miss.push(`the "Files:" path ${p} in CAN-DO.md is not found`)
      if (r.over) st.over = true
      if (r.t > st.t) { st.t = r.t; st.file = r.file }
    }
  }
  if (st.over) miss.push(`the job's files could not all be read in time (${st.n} entries); move bulk output under review\\, proofs\\, results\\ or logs\\, or name the code on a "Files:" line`)
  else if (!st.file) miss.push('no code file was found for this job: name its code on a "Files: <path>; <path>" line in CAN-DO.md')
  else if (!(w.t > st.t)) miss.push(`the newest walk ${rel} (${stamp(w.t)}) is older than the last code change, ${st.file} (${stamp(st.t)}); walk again after the change`)
  // Repair 2 (RESULT.md K3): the walk must be newer than the task list it covers; a task added or dropped after it
  // means the walk walked another list.
  try { const lt = statSync(listPath).mtimeMs; if (lt > w.t) miss.push(`CAN-DO.md (${stamp(lt)}) changed after the newest walk ${rel} (${stamp(w.t)}); walk the new list`) } catch {}
  // Repair 2 (RESULT.md K6): the walk's date alone can be faked by touching or copying an old walk. Its evidence is
  // the screenshots, so every shot a PASS row names must exist and be newer than the last code change, and a
  // "shot:" field on a PASS row may not be left pending.
  const wdir = dirname(w.path), shotBad = []
  for (const r of rows) {
    if (r.v !== 'PASS' || r.shot === null || r.shot === undefined) continue
    const names = r.shot.split(/\s*[,;]\s*|\s+and\s+/).map((x) => x.trim().replace(/^["'`]|["'`]$/g, '')).filter((x) => /\.[a-z0-9]{2,5}$/i.test(x))
    if (!names.length) { shotBad.push(`${r.id ? `task ${r.id}` : `"${r.text.slice(0, 30)}"`} has no shot file ("${r.shot.slice(0, 20)}")`); continue }
    for (const nm of names) {
      if (/^(?:\\\\|\/\/)/.test(nm)) { shotBad.push(`${nm} is on a network path`); continue }
      const p = (isAbsolute(nm) ? [nm] : [join(folder, nm), join(wdir, nm), join(folder, '.job-shots', nm), join(folder, 'shots', nm), join(wdir, 'shots', nm)]).find(isFileAt)
      if (!p) { shotBad.push(`${nm} is missing`); continue }
      const t = statSync(p).mtimeMs
      if (st.t && !(t > st.t)) shotBad.push(`${nm} (${stamp(t)}) is older than the last code change (${stamp(st.t)})`)
    }
  }
  if (shotBad.length) miss.push(`the newest walk ${rel} rests on screenshots that do not prove the current code: ${[...new Set(shotBad)].slice(0, 4).join(', ')}${shotBad.length > 4 ? ` and ${shotBad.length - 4} more` : ''}; walk again and take new shots`)
  return miss
}
let claim = '', walkR = null, WG = null
// 8.1 R3: in a job chat with no fresh PASS walk only his fixed shapes pass, and inside them no whole-job claim. A crash
// in the module holds only the Done line (other gates fail open, 3.3).
try { WG = await import(process.env.WALK_GATE_MODULE ? pathToFileURL(process.env.WALK_GATE_MODULE).href : './guards/walk-gate.mjs'); walkR = WG.needsWalk(reply, { folders: jobFolders(), hisMsg, session: typeof input.session_id === 'string' ? input.session_id : '', transcriptPath: typeof input.transcript_path === 'string' ? input.transcript_path : '', env: process.env }); claim = walkR ? walkR.claim : '' } catch (e) { log(`8.1 walk-gate crashed: ${String((e && e.stack) || e).replace(/\s+/g, ' ').slice(0, 300)}`); claim = DONE_LINE.test(reply) ? 'the Done line' : '' }
// The whole walk check must end well inside the 2 s Stop timeout; outside file checks get what is left of 1.3 s.
const walkDeadline = performance.now() + 1300
if (claim) {
  try {
    if (process.env.CEO_CHECK_WALK_CRASH === '1') throw new Error('test crash (CEO_CHECK_WALK_CRASH)')
    const folders = jobFolders()
    const found = []
    for (const f of folders) for (const m of await walkMissing(f)) found.push(folders.length > 1 ? `${f}: ${m}` : m)
    // 8.1 R5b: a reply whose label is not ready waits (bounded); past the bound only an open not-done reply passes.
    if (found.length && WG && walkR && walkR.waiting && typeof WG.waitText === 'function') walkBlock = WG.waitText(folders)
    else if (found.length && WG && walkR && walkR.outage && typeof WG.outageText === 'function') walkBlock = WG.outageText(folders, walkR)
    else if (found.length && WG && walkR) walkBlock = WG.blockText(walkR, folders, found)
    else if (found.length) walkBlock = `8.1, Done needs a live walk. This reply claims the work is done ("${claim}"), but the job${folders.length === 1 ? ` (${folders[0]})` : 's'} ${found.length === 1 ? 'has this missing' : 'have these missing'}: ${found.join('; ')}. Fix: a fresh walker of another model family, who wrote none of the code, walks every can-do task on live after the last code change and writes WALK.md in the job folder, proofs\\ or review\\: line 1 PASS or FAIL, a "Walker: <name and model>" line, and one "- [PASS] <task> | checker: <name> | shot: <file>" or "| <n> | PASS |" row per can-do task. Until then send "Christopher, the job is not done. It's being worked on." This block is not his yes.`
  } catch (e) {
    // Rule 5a decision: this check fails CLOSED for a done claim only. A crash holds the Done and is logged; every
    // other reply is untouched, because the walk check runs only when the reply claims done.
    log(`8.1 walk check crashed: ${String((e && e.stack) || e).replace(/\s+/g, ' ').slice(0, 300)}`)
    // 8.1 R5b (F3): a crash holds only a reply that is a claim; a reply still waiting for its label keeps the bounded
    // WAITING text (or the outage text past the bound); it is never called a done claim.
    if (WG && walkR && walkR.waiting && typeof WG.waitText === 'function') walkBlock = WG.waitText(jobFolders())
    else if (WG && walkR && walkR.outage && typeof WG.outageText === 'function') walkBlock = WG.outageText(jobFolders(), walkR)
    else walkBlock = `8.1: the walk check crashed (${String((e && e.message) || e).slice(0, 120)}), so this done claim is held: a crash never lets a Done through. It is logged in ceo-check.log. Send "Christopher, the job is not done. It's being worked on." and get the check fixed. This block is not his yes.`
  }
  if (walkBlock) log(`8.1 walk gate blocked: ${walkBlock.slice(0, 300)}`)
}
if (again) { if (walkBlock) emitBlock(walkBlock); pass() }
// Christopher's exact live-job reply, approved 5 November 2026.
if (!walkBlock && reply.trim() === "Christopher, the job is not done. It's being worked on.") pass()
// His transfer reply (SETTINGS.md rule 45) is the one other allowed shape. A done claim inside it is still held.
if (!walkBlock && /^\s*Continuing from previous work: carrying on with .+\. Read Wiki\/.+ first\.\s*$/.test(reply)) pass()

const prose = reply.replace(/```[\s\S]*?```/g, '')
// The generated board is status data; the CEO's prose budget stays separate.
const words = reply.replace(/```(?:text)?\r?\nLocked goal:[\s\S]*?```/g, '').split(/\s+/).filter(Boolean).length
const sources = (s) => new Set([...s.matchAll(/\[([^\]\r\n]+)\]/g)].filter((m) => /[\/\\]|\b[\w-]+\.[a-z][a-z0-9]*\b|\b(?:live|screen|dashboard|logs?|wiki|record|handoff|db|transcript|chat|email|invoice|stripe|square|fly)\b/i.test(m[1])).map((m) => m[1].trim().toLowerCase())).size
const report = /^\s*Christopher, report \([^)\r\n]+\):/i.test(reply)
const broke = []
if (!/^\s*Christopher\b/.test(reply)) broke.push('start with "Christopher"')
if (/—/.test(prose)) broke.push('take out the em dash')
const limit = report ? 600 : 130
if (words >= limit) broke.push(`cut it to under ${limit} words (it has ${words})`)
if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(prose)) broke.push('take out the emoji')
if (/^#{1,6}\s/m.test(prose)) broke.push('drop the headers')
// Christopher, 25 Oct 2026: the shape is checked too, not only the first word (SETTINGS.md rule 9).
// 27 Oct 2026: four replies. CEO decision, Problem, Done, and Click. 213 stops in 3 days, about
// 1 in 9 a real CEO question, so a CEO decision must name one of his five reasons (rule 9c), show
// the staff work (rule 9f), and never be a progress report, a "may I" or a sorry.
// The old "question" and "decision needed" openings are retired and sent back.
// 29 Oct 2026: the fifth reply is Report, with sources and an independent checker (rule 9g).
const running = /^\s*Christopher, (?:report \([^)\r\n]+\): )?Codex is running(?: in the background)?[.!]\s*$/i.test(reply);
const shape = [/^\s*Christopher, CEO decision \([a-z -]+\):/, /^\s*Christopher, problem \([a-z -]+\):/, /^\s*Christopher, all the tasks in the above prompt are completed, verified, and double checked\./, /^\s*Christopher, your click:/, /^\s*Christopher, report \([^)\r\n_]+\):/i].findIndex((r) => r.test(reply))
if (shape >= 0 && prose.replace(/^\s*Christopher, (?:(?:CEO decision|problem) \([a-z -]+\):|report \([^)\r\n]+\):|your click:|all the tasks in the above prompt are completed, verified, and double checked\.)/i, '').split(/\s+/).filter(Boolean).length < 2) broke.push('say what it is after the opening words')
if (shape === 3 && !/\b(?:open|in front)\b/i.test(prose)) broke.push('a Click reply must say the screen is already open')
if (shape === 3 && /Reply yes/i.test(prose)) broke.push('a Click reply never asks "reply yes"')
// A Click is one or two lines. He never types anything back; Claude watches for the result.
if (shape === 3 && words >= 50) broke.push(`a Click reply is under 50 words (it has ${words}); put every click in one short list and nothing else`)
const blockedGrant = /\b(?:grant|permission|safety system|sign-in)\b/i.test(prose) && /\b(?:block(?:ed|s)?|refus(?:ed|es)|denied)\b/i.test(prose);
const buttonPattern = /(?<![-\w])Click\s+(?:on\s+)?["\u201c]?([^."\u201d\r\n]{1,60})/gi
const buttons = [...prose.matchAll(buttonPattern)].flatMap(m => m[1].split(/,\s*(?:then\s+)?|\s+(?:then|and)\s+/i)).map(b => b.replace(/^click\s+/i, '').trim())
if (shape === 3 && /\b(?:tell me|let me know|report back|reply|type|text me|message me|say)\b/i.test(prose.replace(buttonPattern, 'Click').replace(/^\s*Christopher, your click:/, ''))) broke.push('a Click reply never asks him to type or report back; watch for the result yourself')
const doubleActions = [...prose.matchAll(/\bDouble-click\s+(?:["']([^"']+)["']|([\w.-]+))/gi)];
const doubleClicks = doubleActions.map(m => (m[1] || m[2]).replace(/\.$/, ''));
const completeDoubleAction = doubleActions.every(m => /\.$/.test(m[1] || m[2]) || /^\s*(?:,?\s*then\s+click\s+Yes\s*)?$/i.test(prose.slice(m.index + m[0].length).split(/[.!?;\r\n]/)[0]));
const commandFile = prose.match(/\b([\w.-]+\.cmd)\b/i)?.[1];
const commandClick = blockedGrant && commandFile && completeDoubleAction && doubleClicks.length === 1 && /\bselected\b/i.test(prose) && (doubleClicks[0].toLowerCase() === 'it' || doubleClicks[0].toLowerCase() === commandFile.toLowerCase());
if (shape === 3 && /\bDouble-click\b/i.test(prose) && !commandClick) broke.push('each double-click must be the one selected command for the blocked grant');
const allowedButton = b => /^(?:the\s+)?(?:blue\s+|green\s+)?(?:allow(?: access)?|grant(?: access)?|install|authori[sz]e|connect|sign(?:-| )?in|log ?in|pay(?: now)?|buy|purchase|place (?:the )?order|sign|approve|accept|trust|send(?: reply)?|confirm (?:payment|purchase)|continue to pay)(?: button)?$/i.test(b.trim()) || (commandClick && /^yes\s*$/i.test(b.trim()));
if (shape === 3 && ((!buttons.length && !commandClick) || buttons.some(b => !allowedButton(b)))) broke.push('a Click is only for his rule 9d steps: money sent, the final Send on an email, a signature, or a sign-in or grant the safety system blocks. Any other click is yours')
if (/^\s*Christopher, (?:question|decision needed)\b/i.test(reply)) broke.push('"question" and "decision needed" are retired. If it is one of his five CEO reasons, open "Christopher, CEO decision (reason):". If not, it is yours (rule 9e): decide it, write it in the wiki and keep working')
const decision = ['new system', 'operations change', 'money spent', 'catastrophe', 'family health', 'one-way door']
const problem = ['catastrophe', 'other project', 'stuck']
const ceoFact = /\$\s?\d|\b(?:buy|spend|pay|paid|price|cost|fee|budget|invoice|refund|policy|new (?:business|product|market|brand|system|tool|host)|market|hire|partner|supplier|contract|legal|tax|sign(?:ature|-in| in)|password|Mom|health|down|lost|leak)/i.test(prose.replace(/^s*Christopher, [^:]*:/, ""))
if (shape === 0 || shape === 1) {
  const head = prose.split(/\bTried first:/)[0]
  const tag = (reply.match(/^\s*Christopher, (?:CEO decision|problem) \(([a-z -]+)\):/) || [])[1]
  if (shape === 0 && !decision.includes(tag)) broke.push('a CEO decision names one of his five reasons: new system, operations change, money spent, catastrophe, family health, or one-way door (rule 9c). If none fits, it is yours (rule 9e): decide it, write it in the wiki and keep working')
  if (shape === 1 && !problem.includes(tag)) broke.push('a Problem is only "problem (catastrophe):", "problem (other project):" or "problem (stuck):" (rules 9, 23). Anything else you fix yourself and keep working')
  if (!sources(head)) broke.push('give at least one bracketed source before "Tried first:"')
  if (!/\bTried first:/.test(prose)) broke.push('say "Tried first:" and what you tried: the wiki, Claude, Codex, the browser and Chrome, the web, a second and third way (rule 9f)')
  else {
    const tried = prose.split(/\bTried first:/)[1].replace(/Reply yes, or your own idea\.\s*$/, '').trim()
    if (!tried || /^(?:(?:everything|all of it|all tools|all the above)\b|\band\b|[\s,.;:!])+$/i.test(tried)) broke.push('Tried first names what you tried')
  }
  if (shape === 0 && !/\bMy pick:/.test(prose)) broke.push('a CEO decision names "My pick:" with the cost and time (rule 9)')
  if (shape === 0 && !/Reply yes, or your own idea\.\s*$/.test(reply)) broke.push('a CEO decision ends "Reply yes, or your own idea."')
  if (tag !== 'other project' && tag !== 'stuck' && !ceoFact && /\b(?:still (?:running|working|checking|building|being)|not (?:finished|done|live) yet|taking longer|has not finished|in progress|wait for (?:it|both|Codex|the)|is running|are running)\b/i.test(head)) broke.push('this is a progress report, not a CEO decision (rule 9b); keep working and send Done when it is done')
  if (/\b(?:may I|can I|should I|shall I) (?:open (?:the|a|this|that|your) (?:screen|tab|page|app|file|folder|window|notepad)|open notepad|push|deploy|carry on|keep going|go ahead|put (?:it|this|them|the \w+) live|move (?:the|this|a|that) (?:file|folder|note))\b/i.test(head) || (tag !== 'new system' && tag !== 'catastrophe' && /\bwhich (?:folder|file|tool|tab|branch)\b/i.test(head))) broke.push('opening a screen, putting approved work live, or picking a file, folder or tool are yours (rule 9e); do them and keep working')
  if (/\bis this (?:the plan|right|what you want)\b|\bapprove (?:it|this|the plan) again\b|\bstill (?:ok|okay|good) to\b/i.test(prose)) broke.push('an approved plan is never asked twice (rule 20); keep working')
  if (/^\s*Christopher, [A-Za-z ()]+:\s*(?:I'?m sorry|I am sorry|sorry)\b/i.test(reply)) broke.push('do not lead with sorry; fix it and note it in the next Done (rule 9e)')
}
// 7.11 (Addendum 8, 15 Dec 2026): no second yes. His one yes covers the whole approved plan,
// putting it live included (rules 9a, 9e). Asking to start, carry on or put approved work live is
// blocked in any wording and any shape. New work outside the plan (an Addendum, a new goal) may be asked.
// A delay request and a greeting answer are allowed replies (REPLY-RULES 9b).
const greetWord = /^(?:hi|hello|hey|good (?:morning|afternoon|evening|day)|morning)\b/i
const greeting = greetWord.test(lastRequest.trim()) && lastRequest.trim().length < 40 && greetWord.test(reply.replace(/^\s*Christopher,\s*/, ''))
// Z1 Repair 1 (rule 5a; SETTINGS-CORE 4d "Never ask 'should I', 'do you want' ... or any other loose question").
// Root cause of the five failed rounds: the check tried to list the WORDINGS of a second yes (go verbs, actors,
// ok-nouns) in free English. Wordings have no end, so a list always leaks ("crack on", "want 7.12 shipped").
// Root fix, a whitelist of WHERE an ask may stand, not a list of how it is worded:
//  1. Find every ask to the reader by its speech act alone, with no go-verb list: a question that ends its
//     sentence and is aimed at him; a request at the head of a clause (reply, say, type, confirm, let me
//     know, tell me ...); or a clause that waits on his word ("pending your approval", "until you confirm").
//     Quotes, code, [sources], echo lines, reported speech ("asks:") and mentions ("a reply like") are not asks.
//  2. An ask may stand only inside his ask shapes: CEO decision, Problem, Click or delay line (any case).
//     There it must be the shape's own ask: the closer "Reply yes, or your own idea.", the delay's new time,
//     or a change to the plan. Any other ask there ("Shall I start Category 3 too?") is a second yes.
//  3. A Report may ask only for a change to the plan (a plan for his yes, rule 19; an Addendum; a bar,
//     Done line, deadline, scope or money change). Every other reply (Done, greeting, plain text) asks nothing.
const QUOTED = /"[^"\r\n]*"|“[^”\r\n]*”|‘[^’\r\n]*’|(?<![\w'])'[^'\r\n]*'(?![\w'])/g
const ownSpeech = (text) => text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`\r\n]*`/g, ' ').replace(QUOTED, ' ').replace(/\[[^\]\r\n]*\]/g, ' ')
// His ask shapes, in any case (a capital "Problem" or "CEO Decision" is the same shape).
const liveShape = /^\s*Christopher,\s*CEO decision\s*\(/i.test(reply) ? 'CEO decision' : /^\s*Christopher,\s*problem\s*\(/i.test(reply) ? 'Problem' : /^\s*Christopher,\s*delay\s*[:\-–—]/i.test(reply) ? 'delay line' : /^\s*Christopher,\s*your click\s*:/i.test(reply) ? 'Click' : /^\s*Christopher,\s*report\s*\(/i.test(reply) ? 'Report' : ''
const person = /\b(?:you|your|I|we|me|us|my|our|I'll|I'm|we'll|we're|I've|we've)\b/i
// A request is a verb to him at the head of a clause, with something after it ("Answer:" alone is a label).
const request = /^(?:reply|say|type|answer|text me|confirm|approve|decide|choose|let me know|tell me|give me|send me|ping me|get back to me)\b(?=\s+\S)/i
// His word, named: what a waiting clause waits on.
const hisWord = /\byour (?:go|ok|okay|yes|nod|word|approval|green light|go-?ahead|sign-?off|blessing|say-?so|call|permission|answer|reply|decision|thumbs up|confirmation)\b|\byou (?:say|give|approve|reply|confirm|agree|ok|okay|send|want|like|prefer|decide|answer|object)\b|\b(?:whenever|when|once|as soon as|if) you(?:'re| are)\b|\bthe (?:word|go-?ahead|green light|nod)\b|\ba (?:yes|thumbs up)\b/i
const awaiting = /\b(?:need\w*|requir\w*|pending|until|till|wait\w*|hold\w*|await\w*|stand\w* by|queued)\b/i
const conditional = /\b(?:once|when|whenever|as soon as|if|after|with|on|upon|unless|without)\b/i
const myNextAct = /\b(?:will|'ll|can|cannot|can't|shall|then|ready to|happy to|begins|starts|goes live|is queued|are queued)\b|\b(?:I|we)\s+(?!am\b|was\b|were\b|have\b|had\b|did\b)[a-z]+(?<!ing|ed)\b/i
const notNeeded = /\b(?:no|not|never|don't|doesn't|without)\b(?:\s+\w+){0,3}?\s+(?:need\w*|wait\w*|ask\w*|requir\w*|hold\w*)\b|\b(?:no|not|never)\s+(?:\w+\s+)?(?:need|needs)\b|\bno step\b/i
// A clause is a past report when its main verb (in its first three words) is past: "You asked if I need your go",
// "Codex wanted to wait for your go". A past word later on ("which you approved") is not the main verb.
const pastWord = /^(?:\w*[^e\W]ed|did|was|were|had|went|ran|began|gave|said|took|made|sent|got|came|wrote)$/i
const pastBefore = (x) => { const i = x.search(hisWord); return i > 0 && x.slice(0, i).split(/\s+/).filter(Boolean).slice(0, 3).some((w) => pastWord.test(w.replace(/\W+$/, ''))) }
const lead = /^(?:(?:and|but|still|however|yet|though|so|then|now|just|please|simply|also),?\s+|(?:ok|okay),\s+)+/i
const mention = /\b(?:for (?:example|instance)|e\.g\.|i\.e\.|such as|(?:reply|replies|ask|asks|question|questions|wording|wordings|line|lines|phrase|phrases|form|forms|one|ones) like)(?=\W|$).*$/i
const reportFrame = /\b(?:says?|said|asks?|asked|asking|reads?|wrote|writes?|like|blocks?|blocked|catches|caught|means|example|examples|wording|wordings)\s*$/i
const negWord = /\b(?:no|not|nothing|none|never|neither|nor|without|zero)\b|n't\b|\bstay(?:s|ing)? the same\b/i
const changeObj = /\b(?:chang|lower|rais|mov|extend|shift|widen|narrow|swap|replac|rewrit|drop|add|cut|remov|split|merg)\w*\s+(?:\S+\s+){0,3}?(?:(?:to|in|of|on|for|from)\s+)?(?:(?:the|this|that|our|its|his|your|a)\s+)?(?:(?:approved|locked|current|agreed|original|old|[\d.]+)\s+){0,2}(?:goal|plan|bar|done line|scope|deadline|target|finish line)\b|\b(?:goal|plan|bar|done line|scope|deadline|target|finish line)\b[^,;:?!]{0,30}?\b(?:chang\w*|goes from|moves? (?:to|from))|\baddend|\bnew (?:goal|job|project|plan|bar|done line|deadline|time|target)\b|\block(?:s|ing)? the goal\b|\boutside the (?:goal|plan|approved plan)\b|\b(?:spend\w*|monthly bill|money)\b|\$\s?\d[\d,.]*\s*(?:a|per|\/)\s*(?:month|year|mo)\b|\bcosts? \$/i
const isChange = (x) => (x || '').split(/[,;:]|\s(?:but|so|while)\s/i).some((c) => {
  const m = c.match(changeObj)
  if (!m) return false
  const near = [...c.slice(0, m.index).trim().split(/\s+/).slice(-4), m[0], ...c.slice(m.index + m[0].length).trim().split(/\s+/).slice(0, 4)].join(' ')
  return !negWord.test(near)
})
// His own speech, as lines of sentences of clauses. Each clause knows if a contrast word opened it.
const speech = (text) => ownSpeech(text.replace(/^\s*Christopher,\s*(?:(?:report|CEO decision|problem)\s*\([^)\r\n]*\):|your click:|delay\s*[:\-–—])?/i, ''))
  .split(/\r?\n/).filter((x) => !/^[ \t>*_-]*(?:Your|His) question:/i.test(x) && !/^\s*>/.test(x))
  .flatMap((x, line) => x.split(/(?<=[.?!])\s+(?=[^a-z\s])/).map((s) => ({ s: s.trim(), line }))).filter((x) => x.s)
  .map(({ s, line }) => {
    const clauses = []
    const parts = s.split(/(;\s+|:\s+|,?\s+(?=(?:but|however)\b)|,\s+(?=(?:yet|though|still),?\s))/i)
    let reported = false
    for (let k = 0; k < parts.length; k += 2) {
      const raw = parts[k].trim()
      if (!raw) continue
      const contrast = /^(?:but|still|however|yet|though)\b/i.test(raw)
      if (contrast) reported = false
      else if (k > 0 && /^:/.test(parts[k - 1]) && clauses.length && reportFrame.test(clauses.at(-1).raw)) reported = true
      clauses.push({ raw, text: reported ? '' : raw.replace(mention, '').replace(lead, '').trim(), contrast })
    }
    return { s, line, question: /\?\s*$/.test(s), clauses }
  })
// Step 1: is this clause an ask to the reader? No go-verb or actor list: only the act.
const askOf = (c, last, sent, next) => {
  const x = c.text
  if (!x) return false
  if (last && sent.question) {
    if (next && next.line === sent.line && /^(?:yes|no|not|only|partly|mostly|both|neither|none|never)\b/i.test(next.s)) return false // asked and answered
    if (/\b(?:did|was|were|had)\b/i.test(x) && !/\byou (?:want|like)\b|\bme to\b/i.test(x)) return false // a question about the past
    if (!person.test(x) && next && next.line === sent.line) return false // a question about a thing, answered next ("Are the tests green? All pass.")
    return true
  }
  // A request may follow a fronted phrase and a comma ("To save time, reply yes and I ship it").
  const segs = x.split(/,\s+/)
  for (let k = 0; k < segs.length; k++) {
    const rest = segs.slice(k).join(', ').replace(lead, '')
    if (!request.test(rest)) continue
    if (/^reply yes,? or your own idea\b/i.test(rest)) return 'closer'
    if (/^(?:say|type|text|reply)\s+(?:stop|pause) all\b/i.test(rest)) continue // his stop switch, told, not asked
    if (/^(?:reply|say|type|answer|confirm|approve)(?:\s+\S+){0,2}\s+(?:is|are|was|means|only|never)\b/i.test(rest)) continue // the words named, not said
    return true
  }
  if (!hisWord.test(x) || notNeeded.test(x) || pastBefore(x)) return false
  if (awaiting.test(x)) return true
  return conditional.test(x) && myNextAct.test(x)
}
const acts = speech(prose)
// Steps 2 and 3: where may this ask stand?
const clockIn = /(?<![\d:.$])\d{1,2}(?::[0-5]\d)?\s*(?:[ap]\.?m\.?)?(?![\d:])/i
let secondYesClause = '', askOutside = false
acts.forEach((sent, i) => sent.clauses.forEach((c, j) => {
  if (secondYesClause) return
  const ask = askOf(c, j === sent.clauses.length - 1, sent, acts[i + 1])
  if (!ask) return
  if (ask === 'closer' && ['CEO decision', 'Problem', 'delay line', 'Report'].includes(liveShape)) return
  if (ask === 'closer') { secondYesClause = c.raw; askOutside = true; return }
  if (i === 0 && (liveShape === 'CEO decision' || liveShape === 'Problem')) return // the opening line is the decision itself
  if (liveShape === 'delay line' && clockIn.test(c.text) && /\b(?:approv\w*|accept|agree|ok|okay|new time)\b/i.test(c.text) && !/\b(?:I|we)\b/.test(c.text)) return // the delay's own ask: his yes on the new time
  const before = c.contrast ? [] : sent.clauses.slice(0, j).map((k) => k.raw)
  // In a Report a change sentence also covers the ask right after it; inside an ask shape the change must be in the ask.
  const own = isChange(c.text) || before.some(isChange)
  const change = own || (j === 0 && i > 0 && isChange(acts[i - 1].s))
  if (liveShape === 'Report' ? change : own && ['CEO decision', 'Problem', 'delay line'].includes(liveShape)) return
  secondYesClause = c.raw
  askOutside = change // a change ask, but outside the shapes that may carry it
}))
const delayLine = /^\s*Christopher,\s*delay\s*[:\-–—]/i.test(reply)
const secondYes = !!secondYesClause
if (secondYes) broke.push('a question to Christopher outside a CEO decision, Problem, Click or delay line (rule 4d). If the work is already in his approved plan, do it and do not ask. If it is new or a change, ask only as a CEO decision or Problem. This block is not his yes')
if (shape < 0 && !running && !delayLine && !greeting && !/^\s*Christopher, (?:question|decision needed)\b/i.test(reply)) broke.push('open with one of his five replies word for word: "Christopher, CEO decision (reason):", "Christopher, problem (reason):", "Christopher, your click:", "Christopher, report (topic):" or the full Done line')
if (shape === 1 && !/problem \([a-z -]+\):\s*\S+(?:\s+\S+)+?.*?I recommend:/s.test(prose)) broke.push('a Problem reply must name the problem, then say "I recommend:"')
if (shape === 1 && !/Reply yes, or your own idea\.\s*$/.test(reply)) broke.push('a Problem reply must end "Reply yes, or your own idea."')
// A job with no live app (wiki or rules only) names the file to look at instead of a link.
if (shape === 2 && !/https?:\/\/|[A-Za-z]:\\|\.(?:md|html|mjs|js|json)\b/.test(prose)) broke.push('a Done reply must give the live link, or the file to look at')
// The approved short-answer exception does not waive a full COO report.
const stopOrder = /\b(?:stop (?:everything|working|all)|do not (?:work|start|run|build|change|edit|continue|do anything)|do nothing|don't (?:work|do|start|run)|no jobs|only asking|only.*questions)\b/i.test(lastRequest);
const stopAnswer = stopOrder && words < 250 && !/\b(?:Options:|best case|change course|carry(?:ing)? on|where we are)/i.test(prose) && /report \((?:wiki read|rules|stopped|stop|answer)\):/i.test(reply);
const bigReport = shape === 4 && !stopAnswer && (words >= 130 || /report \(coo\b/i.test(reply));
if (bigReport) {
  if (sources(prose) < 3) broke.push('a Report needs at least 3 bracketed sources (rule 9g)')
  const checkers = [...prose.matchAll(/^[ \t]*Checked by:[ \t]*([^\r\n]*)/gm)]
  if (!checkers.length || checkers.some((m) => !m[1].trim() || /^\s*(?:me|myself|this session|the same session|same session|no ?one|nobody|not yet|pending|none)\b|\b(?:and me|me and|myself|this session|same session|not yet|pending)\b/i.test(m[1]))) broke.push('a Report needs a "Checked by:" line naming who checked, other than the writer (rule 9g)')
}
if (/\bMy pick:/i.test(prose) && shape !== 0) broke.push('"My pick:" is only for a CEO decision Christopher has to make')
if ([0, 1, 4].includes(shape)) {
  // The opening line of a CEO decision is the decision itself, so it is read like a pick.
  const picks = [...prose.matchAll(/(?:\b(?:My pick|I recommend)|^\s*Christopher, CEO decision \([a-z -]+\)):[ \t]*([^\r\n]*)/gim)]
  if (picks.some((pick) => [...pick[1].matchAll(/\b(?:quit|abandon|give up|shelve|wind (?:it )?down|pause the (?:project|build|rebuild)|stop (?:the )?(?:rebuild|build|building|project)|go(?:ing)? back to (?:doing (?:it|this) )?(?:by hand|manually)|back to (?:\d+|one|two|three|four) hours? a day|run it by hand)\b/gi)].some((m) => {
    const before = pick[1].slice(0, m.index).match(/[a-z]+(?:'[a-z]+)?/gi) || []
    return !before.slice(-3).some((word) => /^(?:not|don't|never|no)$/i.test(word))
  }))) broke.push('never recommend quitting or going back to by hand (rule 48); find the best way to the goal')
}
for (const paragraph of prose.split(/\r?\n[ \t]*\r?\n/)) {
  const changed = /changed my answer|I now recommend|I was wrong|on second thought|I take that back|correction:|my advice is now/i.test(paragraph);
  const affirmative = paragraph.replace(/\b(?:I (?:have |had )?(?:not|never) changed my answer|(?:my )?(?:answer|facts|advice|pick) (?:has |have |is |are )?(?:not changed|unchanged|the same))\b/gi, '');
  const genuineChange = /changed my answer|I now recommend|I was wrong|on second thought|I take that back|correction:|my advice is now/i.test(affirmative);
  const normalize = p => p.replace(/\[[^\]\r\n]+\]/g, '').replace(/\s+/g, ' ').trim();
  const repeated = (previousReplies.at(-1) || '').split(/\r?\n[ \t]*\r?\n/).some(p => sources(p) > 0 && normalize(p) === normalize(paragraph));
  if (changed && genuineChange && !repeated && !sources(paragraph)) broke.push('say which new fact changed your answer, with its source (rule 12a)')
}
// Wiring, 15 Dec 2026 (foreman, Addendum 8): as a live Stop hook it runs with --second-yes-only.
// Then only the live gates below block; every other finding stays silent (3.3: non-harm checks never block).
if ((process.argv || []).includes('--second-yes-only')) {
  const live = []
  // Repair 2: one message for every blocked ask, and it never implies his approval. The hook cannot know if the
  // work is in his approved plan (the 09:02 reply waited on a yes he never gave), so it names both paths.
  if (walkBlock) live.push(walkBlock)
  if (secondYes) live.push('Rule 4d: blocked, a question to Christopher outside a CEO decision, Problem, Click or delay line. If the work is already in his approved plan, do it and do not ask. If it is new or a change, ask only as a CEO decision or Problem. This block is not his yes.')
  const now = Number(process.env.CEO_CHECK_NOW) || Date.now()
  // 7.12 (Addendum 10, Z1). Root cause: a time was a word the chat typed, and no system tied it to
  // plan-time.mjs. Now plan-time records every time it prints (jobs\deadlines\plan-times.jsonl, with the
  // chat's session id), and a reply that promises Christopher a time no plan-time run printed for THIS chat in
  // the last 60 minutes is blocked. Repair 1: a list of finish words next to the time leaked ("ends by about
  // 9:30", "ready around 10:20", "10:30 AM finish"). Now EVERY future time in his own speech must be planned:
  // clock times ("9:40", "10:45am", "about 10:45"), bare hours after by/at/around/about/until/before ("by 11"),
  // and spans from now ("in 40 minutes"). Only three kinds are let through, each by its shape: a time already
  // gone, a time a past verb reports ("passed by 9:14"), and a start time or a dated event ("starts at 9:30",
  // "the 21 Dec 8:00 AM run"). In a delay line every future time must be planned, start times too.
  // His quoted words, [log citations], code and "Your question:" echo lines are not his promise.
  try {
    const recFile = join(process.env.USERPROFILE || '', '.claude', 'jobs', 'deadlines', 'plan-times.jsonl')
    let recs = []
    try {
      const fd = openSync(recFile, 'r')
      try { const size = fstatSync(fd).size, n = Math.min(size, 64 * 1024), b = Buffer.alloc(n); readSync(fd, b, 0, n, size - n); recs = b.toString('utf8').split('\n').map((l) => { try { return JSON.parse(l) } catch { return null } }).filter((r) => r && Array.isArray(r.times)) } finally { closeSync(fd) }
    } catch {}
    // His clock is MST (SETTINGS.md line 42); a plan-time record carries the job's own offset.
    const off = recs.length && Number.isFinite(recs.at(-1).offset_min) ? recs.at(-1).offset_min : -420
    const nowMin = ((Math.floor(now / 60000) + off) % 1440 + 1440) % 1440
    const sid = typeof input.session_id === 'string' ? input.session_id : ''
    const planned = new Set(recs.filter((r) => sid && r.session === sid && now - Date.parse(r.at) <= 60 * 60000 && now - Date.parse(r.at) >= -60000)
      .flatMap((r) => r.times).map((t) => { const m = /^(\d{1,2}):(\d\d)/.exec(t); return m ? (Number(m[1]) % 12) * 60 + Number(m[2]) : -1 }))
    const pastVerb = /\b(?:\w*[^e\W]ed|was|were|had|did|went|ran|came|got|took|gave|said|made|began|wrote|sent|held|kept|left|met|hit|cut)\b(?:\s+\w+){0,2}:?\s*$/i
    const futureHelper = /\b(?:will|'ll|shall|should|must|to be|is|are|am|be|being|gets?)\s+(?:\w+\s+)?\w*[^e\W]ed\b(?:\s+\w+){0,2}:?\s*$/i
    const startWord = /\b(?:start\w*|begin\w*|began|launch\w*|kick\w* off|open\w*|from|since)\b(?:\s+\S+){0,2}\s*$/i
    const dated = /\b(?:\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*\s+\d{1,2}|tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b[^.;\n]{0,12}$/i
    // The "Checked by:" line (rule 4c) reports what a checker did, never a promise.
    const text = ('\n' + ownSpeech(prose)).replace(/\n[ \t]*>[^\n]*/g, '\n').replace(/\n[ \t>*_-]*(?:Your|His) question:[^\n]*/gi, '\n').replace(/\n[ \t*_-]*Checked by:[^\n]*/gi, '\n')
    const delayHead = delayLine
    const forms = [
      // clock time: 9:40, 10:45am, 10:45 a.m.
      { re: /(?<![\d:.$\/-])(\d{1,2}):([0-5]\d)(?![\d:])(?:\s*([ap])\.?\s?m\.?(?![a-z]))?/gi, at: (m) => [Number(m[1]), Number(m[2]), (m[3] || '').toLowerCase()] },
      // bare hour: 11 am, 9pm, or "by 11" / "around 10" / "until 4" at the end of a phrase
      { re: /(?<![\d:.$\/-])(\d{1,2})\s*([ap])\.?m\.?(?![a-z])/gi, at: (m) => [Number(m[1]), 0, m[2].toLowerCase()] },
      { bare: true, re: /\b(?:by|at|around|about|until|till|before)\s+(\d{1,2})(?![\d:.,]\d)(?=\s*(?:[.,;!?)]|$|\n|\s+(?:today|tonight|this|o'clock)\b))/gi, at: (m) => [Number(m[1]), 0, ''] },
      // a span from now: "in 40 minutes", "within 2 hours", "40 minutes from now", "20 more minutes left"
      { re: /\b(?:in|within)\s+(?:about\s+|around\s+|under\s+|roughly\s+)?(\d{1,3})\s*(min(?:ute)?s?|h(?:ou)?rs?|h)\b|\b(\d{1,3})\s*(?:more\s+)?(min(?:ute)?s?|h(?:ou)?rs?)\s+(?:from now|to go|left)\b/gi, span: true },
    ]
    const bad = []
    for (const f of forms) for (const m of text.matchAll(f.re)) {
      let target, label = m[0].trim().replace(/\.$/, '')
      const before = text.slice(Math.max(0, m.index - 60), m.index).split(/[.?!;\n]\s/).at(-1)
      if (f.span) {
        const n = Number(m[1] ?? m[3]), unit = (m[2] ?? m[4]).toLowerCase()
        if (pastVerb.test(before) && !futureHelper.test(before)) continue
        target = (nowMin + n * (unit.startsWith('h') ? 60 : 1)) % 1440
      } else {
        const [h, mm, ap] = f.at(m)
        if (h > 23 || (ap && (h < 1 || h > 12)) || (f.bare && (h < 1 || h > 12))) continue
        if (!delayHead || !/^\s*Christopher,\s*delay\s*[:\-–—]\s*(?:about\s+|around\s+)?$/i.test(text.slice(1, m.index))) {
          if (pastVerb.test(before) && !futureHelper.test(before)) continue // a past act reported
          if (!delayHead && (startWord.test(before) || dated.test(before))) continue // a start time or a dated event
        }
        // Past times are not promises: take the reading (am or pm, today or a day off) nearest to now.
        const cands = ap ? [(h % 12) + (ap === 'p' ? 12 : 0)] : h >= 13 ? [h] : [h % 12, (h % 12) + 12]
        const diff = cands.flatMap((x) => [-1440, 0, 1440].map((d) => x * 60 + mm + d - nowMin)).sort((a, b) => Math.abs(a) - Math.abs(b))[0]
        if (diff < 0) continue // a time already gone is a report, not a promise
        target = ((nowMin + diff) % 1440 + 1440) % 1440
      }
      const t12 = target % 720
      if (![...planned].some((p) => Math.min(Math.abs(p - t12), 720 - Math.abs(p - t12)) <= (f.span ? 3 : 0))) bad.push(label)
    }
    if (sid && bad.length) live.push(`Rule 12b, 7.12: the time ${[...new Set(bad)].join(', ')} was not printed by plan-time.mjs for this job in the last 60 minutes. Run node C:\\Users\\User\\.claude\\skills\\foreman\\plan-time.mjs "<plan.json>" now and give the Finish time and Risk line it prints, word for word, or take the time out.`)
  } catch {}
  // 7.15 (Addendum 10, rule 5a, Z1): a Problem, CEO decision or delay line names the root cause and why it
  // cannot come back. Root cause: rule 5a was words a chat had to remember; this gate makes the skip block.
  // Repair 1: the shape is read in any case ("Problem", "CEO Decision", "delay -"), and the two lines are read
  // from his own speech only, so a quote of his words cannot stand in for them.
  const mine = ownSpeech(prose)
  const hasRoot = (t) => /\broot cause\s*:\s*\S/i.test(t)
  const cannotReturn = (t) => /\b(?:can(?:not|'t| no longer)|won'?t|will not|never)\s+(?:come back|return|happen again|recur)\b/i.test(t)
  const rootShape = ['CEO decision', 'Problem', 'delay line'].includes(liveShape) ? liveShape : ''
  const missing = (t) => `${hasRoot(t) ? '' : 'a line "Root cause: <why the system let this happen, not the one case>." and '}a line "Why it cannot come back: <what the system now does or blocks, on every project>."`
  if (rootShape && !(hasRoot(mine) && cannotReturn(mine))) live.push(`Rule 5a, 7.15: a ${rootShape} must name the root cause. Add ${missing(mine)} Then send it again.`)
  // 7.15, repair handbacks. A worker's final report reaches this chat as a "[Subagent hand-back]" entry. One
  // that reports a repair or a FAIL with no root cause is sent back once: this chat must return it to the
  // worker before it counts it or tells Christopher. Each handback is flagged once (ceo-check.handbacks.json).
  try {
    const seenFile = join(process.env.USERPROFILE || '', '.claude', 'hooks', 'ceo-check.handbacks.json')
    let seen = []
    try { seen = JSON.parse(readFileSync(seenFile, 'utf8')) } catch {}
    const open = turnHandbacks.filter((h) => !seen.includes(h.id) && /\bFAIL\b|\brepair(?:s|ed|ing)?\b/i.test(h.text) && !(hasRoot(ownSpeech(h.text)) && cannotReturn(ownSpeech(h.text))))
    if (open.length) {
      live.push(`Rule 5a, 7.15: ${open.length === 1 ? 'a worker handback reports' : `${open.length} worker handbacks report`} a repair or FAIL with no root cause (${open.map((h) => `agent ${h.agent}: "${h.text.replace(/\s+/g, ' ').trim().slice(0, 70)}"`).join('; ')}). Send it back to that worker now (SendMessage) to add ${missing(open[0].text)} Do not count it or tell Christopher until it has both.`)
      try { writeFileSync(seenFile, JSON.stringify([...seen, ...open.map((h) => h.id)].slice(-500))) } catch {}
    }
  } catch {}
  if (!live.length) pass()
  log(`live gate blocked: ${live.map((r) => r.startsWith('8.1') ? '8.1 walk' : r.split(':')[0]).join('; ')}${secondYesClause ? ` | ask: ${secondYesClause.slice(0, 120)}` : ''}`)
  process.stdout.write(JSON.stringify({ decision: 'block', reason: live.join(' ') }))
  process.exit(0)
}
if (walkBlock) broke.push(walkBlock)
if (!broke.length) pass()
log(`sent back: ${broke.join('; ')}`)
process.stdout.write(JSON.stringify({ decision: 'block', reason: `Reply check: ${broke.join('; ')}. Rewrite it as one of his five replies: CEO decision, Problem, Click, Report or Done, or keep working.` }))
process.exit(0)
} catch (e) {
  // Every other gate fails open on a crash (3.3: non-harm checks never block). A 7.18 finding (or a 7.18 crash on a
  // done claim) already made stays: a crash later in this file never lets that Done through.
  if (walkBlock) { log(`crash after 7.18 finding, Done held: ${String((e && e.message) || e).slice(0, 200)}`); emitBlock(walkBlock) }
  pass()
}
