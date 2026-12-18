// Section 3 (17 Dec 2026): the Done test is walk-gate.mjs needsWalk, the fixed Done line only. No model call and no
// meaning label run inside this Stop hook.
// Free reply check. Christopher, 14 Oct 2026: the Opus reply gate burned his Claude allowance
// (87 runs, 42 replies sent back). This one uses no AI: plain rules, in a few milliseconds.
// Runs only in sessions he is attending (the desktop app). It sends a reply back once at most.
process.env.UV_THREADPOOL_SIZE = process.env.UV_THREADPOOL_SIZE || '16' // 8.1: file stats run side by side
import { readFileSync, writeFileSync, appendFileSync, openSync, readSync, fstatSync, closeSync, readdirSync, statSync, mkdirSync, rmSync } from 'node:fs'
import { isJobChat } from './guards/is-job-chat.mjs'
import { logTarget } from './guards/test-log.mjs'
import { join, isAbsolute, relative, dirname } from 'node:path'
import { modelFamily, unapprovedAI } from 'file:///C:/Users/User/.claude/hooks/guards/approved-tools.mjs'
import { pathToFileURL } from 'node:url'
import { readdir as readdirP, stat as statP } from 'node:fs/promises'

// Section 10: a test run (GUARDS_TEST=1) never writes the live log; logTarget refuses it and records a leak.
const LIVE_LOG = join(process.env.USERPROFILE || '', '.claude', 'hooks', 'ceo-check.log')
const log = (s) => { try { const f = logTarget(process.env.CEO_CHECK_LOG || LIVE_LOG, LIVE_LOG); if (f) appendFileSync(f, `${new Date().toISOString()} ${s}\n`) } catch {} }
const pass = () => process.exit(0)
// Section 3 of the not-harm brief (17 Dec 2026): this hook never holds a reply. walkBlock is the walk finding text; it
// only marks the job board (DONE-CLAIM.md, FOREMAN-LOG) and goes out as a note.
let walkBlock = ''

// 8.1 code-change scan, used by the hook in process.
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
// Section 3 (17 Dec 2026): a "Files:" path outside the job folder is read in this process with an async stat raced
// against the time limit (no child process in a Stop hook). A late, missing or faulty read HOLDS the Done.

try {
if (process.env.CLAUDE_CODE_REMOTE !== 'true') pass()
let input = {}
try { input = JSON.parse(readFileSync(0, 'utf8') || '{}') } catch { pass() }
// Section 9 (17 Dec 2026): a paused chat (his stop, stop-switch.mjs isPaused) passes at once. The order lock, clock
// lock and walk gate below all run inside this file, so this one line covers them too.
try { const SS = await import('./guards/stop-switch.mjs'); if (SS.isPaused(typeof input.session_id === 'string' ? input.session_id : '')) pass() } catch {}
// Section 2 (17 Dec 2026): the 7.18 "a repeat is checked again" rule is gone; stopBudget replaces it (walkDecide).
// Every other gate lets a repeated reply (stop_hook_active) through.
const again = !!input.stop_hook_active
// Section 5 (17 Dec 2026): the order lock call moved below, after his message is read, so it shares stopBudget's key.

const textOf = (c) => typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n') : ''
let reply = '', previousReplies = [], lastRequest = '', turnHandbacks = []
// Category 10 (Z9): his last own message (not a Stop hook feedback, task notice or summary), its time, and the
// reply just before it (a delay line he may be answering).
let hisMsg = '', hisMsgAt = 0, priorReply = '', hisReadFail = '', hisReadFailCount = 0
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
  // R3f (10.2): a failed read of his words is never silent: it is alarmed here. Section 6 (17 Dec 2026): it never
  // holds a Stop; the clock block below logs it again and passes.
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
// Section 8 (17 Dec 2026): the order lock no longer runs on Stop. Section 5 removed 9.2 (citations) and moved 9.3 (read
// list) to a start-of-turn note; its last Stop hold, 9.1, held a transfer reply for its format (the Continuing line, the
// handoff name, files opened). That is a wording check (SETTINGS.md line 273). The transfer skill and new-handoff.mjs
// make the handoff; guards\guard-install-check.mjs (sample "transfer-format") fails any hook that brings the hold back.
if (!reply.trim()) pass()
// ---- Category 10 (Addendum 11, coder Z9). The clock and the crew are locks. ----
// Root cause: the 50/80 alarms and re-plans only logged, a late plan was saved, and each new plan name started a new
// clock, so nothing ever held a late job. Now the job's one clock lock (guards\clock-lock.mjs) is read here, before
// every pass (the not-done line, the transfer line and a repeated reply included):
//  10.3 while a piece is past its box, the job is 50 or 80 percent behind, past due, or its plan was refused, every
//       reply from the chat that owns the clock is held until real coder starts after that moment show the added lanes;
//  10.4 "on pace", "on track", "on time" and the like need every piece inside its box;
//  10.2 his logged yes to a delay line, or his own new time, moves the due; a no, a question or "yes but" moves nothing.
// Section 6 (17 Dec 2026, GUARD-LOOP-PROBLEMS Section 6): the clock lock left the Stop hook. Root cause: "late
// means lanes" (10.3) lived in the reply check with no limit and failed CLOSED, so a late chat was held on every
// Stop until it launched more coders (1,038 blocks on 15 to 17 Dec), and kept spending tokens after his stop.
// Lateness is now the runner's job: guards\clock-lock.mjs lateSweep() on the Deadline Guard tick raises one alarm
// per late event. Here the clock only logs his words (10.2, his yes moves a due) and checks an "on track" claim
// (10.4). This check does not stop real harm (SETTINGS-CORE line 29), so a crash or an unread message PASSES,
// with an ALARM line in ceo-check.log.
if (secondYesOnly) {
  const sid = typeof input.session_id === 'string' ? input.session_id : ''
  let clockBlock = ''
  try {
    if (process.env.CEO_CHECK_CLOCK_CRASH === '1') throw new Error('test crash (CEO_CHECK_CLOCK_CRASH)')
    const CL = await import(process.env.CLOCK_LOCK_MODULE ? pathToFileURL(process.env.CLOCK_LOCK_MODULE).href : './guards/clock-lock.mjs')
    if (hisReadFail) log(`ALARM 10.2: his last message could not be read (${hisReadFail}, ${hisReadFailCount} in a row); Stop passes`)
    clockBlock = CL.stopCheck({ sid, cwd: typeof input.cwd === 'string' ? input.cwd : '', reply, hisMsg, hisMsgAt, priorReply, transcriptPath: typeof input.transcript_path === 'string' ? input.transcript_path : '', now: Number(process.env.CEO_CHECK_NOW) || Date.now() })
  } catch (e) {
    log(`ALARM clock check crashed, Stop passes: ${String((e && e.stack) || e).replace(/\s+/g, ' ').slice(0, 300)}`)
  }
  // Section 8 (17 Dec 2026): stopCheck still runs for its record keeping (his times onto the job clock), but its text
  // never holds a reply. Its last hold, 10.4, held a reply for the words "on track" (a wording check, SETTINGS.md line
  // 273); lateness is the runner's job (Section 6, lateSweep). guard-install-check sample "on-track-claim" keeps it out.
  if (clockBlock) log(`clock lock note, not held (Section 8): ${clockBlock.slice(0, 300)}`)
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
// A job chat: the runner bound this chat to a job, that is a job clock (<jobs>\deadlines\*.json, open or closed)
// whose session is this chat. Nothing comes from tool tracking, so a chat that never touched the folder is still held.
// 17 Dec 2026 root fix: the folder alone never makes a job chat. Many old jobs share one folder with a FOREMAN-LOG.md,
// so a FOREMAN-LOG.md test held every question chat opened there as a job. Only a clock that names this session counts.
const DONE_LINE = /^\s*Christopher,\s*all the tasks in the above prompt are completed/i
// 8.1 R3 (PROOF-8.1-R2.md): the R1/R2 word-list claim reader is gone. Which replies need a walk is decided by
// guards\walk-gate.mjs from the allowed reply SHAPES (REPLY-RULES rule 9), not from claim words.
const isFileAt = (p) => { try { return statSync(p).isFile() } catch { return false } }
// isJobChat(session) lives in guards\is-job-chat.mjs, the one job-chat test every hook shares (Section 1, 17 Dec 2026).
const jobFolders = () => isJobChat(typeof input.session_id === 'string' ? input.session_id : '')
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
    const ms = Math.round(Math.max(250, Math.min(900, walkDeadline - performance.now())))
    const ost = { n: 0, t: 0, file: '', over: false, deadline: performance.now() + ms }, missing = []
    const hold = Number(process.env.CEO_CHECK_STAT_DELAY) // test only: a stat that hangs
    const work = Promise.all(outside.map((p) => (hold > 0 ? new Promise((res) => setTimeout(res, hold)) : Promise.resolve()).then(() => statP(p)).then(async (s) => { if (s.isDirectory()) await newestCodeAsync(p, 0, ost); else if (s.mtimeMs > ost.t) { ost.t = s.mtimeMs; ost.file = p } }, () => { missing.push(p) })))
    let timer
    const late = new Promise((res) => { timer = setTimeout(() => res('late'), ms) })
    const r = await Promise.race([work.then(() => 'ok', () => 'fault'), late])
    clearTimeout(timer)
    if (r !== 'ok') miss.push(`the "Files:" paths in CAN-DO.md (${outside.join('; ')}) could not be checked within ${Math.round(ms)} ms; the Done is held until they can be read fast (name local paths)`)
    else {
      for (const p of missing) miss.push(`the "Files:" path ${p} in CAN-DO.md is not found`)
      if (ost.over) st.over = true
      if (ost.t > st.t) { st.t = ost.t; st.file = ost.file }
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
// Section 3 of the not-harm brief: a walk finding is a board mark and a note, never a hold.
const WALK_MISSING = 'Done claimed, walk missing'
const WALK_WAY_OUT = `No hold: the reply passes. The job board shows "${WALK_MISSING}" until a fresh PASS walk.`
function walkDecide() {
  const sid = typeof input.session_id === 'string' ? input.session_id : ''
  // A real Done claim: the Done line (Section 3: the only claim), or the crash fallback.
  const realClaim = !walkR || !walkR.offShape
  // Checker S2 finding 1: the board mark comes first, so a held Done and a passed Done are both marked.
  if (realClaim) {
    for (const f of jobFolders()) {
      try { writeFileSync(join(f, 'DONE-CLAIM.md'), `FAIL: ${WALK_MISSING}\n\nWritten by ceo-check.mjs (guard loop Section 2) at ${new Date().toISOString()}.\nSession: ${sid || '?'}\nClaim: ${String(claim).slice(0, 200)}\nceo-check deletes this file when a Done passes its fresh PASS walk.\n`) } catch {}
      try { if (statSync(join(f, 'FOREMAN-LOG.md')).isFile()) appendFileSync(join(f, 'FOREMAN-LOG.md'), `\n${new Date().toISOString()} ${WALK_MISSING} (ceo-check, session ${sid || '?'}). See DONE-CLAIM.md.\n`) } catch {}
    }
  }
  // Section 3 of the not-harm brief (17 Dec 2026): no hold. The board mark above stays, the board cannot go green
  // without a PASS walk, and the finding goes out as a note with one log line.
  log(`walk mark (no hold): ${realClaim ? WALK_MISSING : 'walk finding'}. Session ${sid || '?'}. Jobs: ${jobFolders().join('; ')}. ${walkBlock.replace(/\s+/g, ' ').slice(0, 240)}`)
  // walkFinding is a field Claude Code ignores (like styleNotes): it carries the full finding for tests and logs.
  process.stdout.write(JSON.stringify(realClaim ? { systemMessage: `${WALK_MISSING}. The job board shows it until a fresh PASS walk.`, walkFinding: walkBlock } : { walkFinding: walkBlock }))
  process.exit(0)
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
    // Section 2: a Done that passes its fresh walk clears the board's "Done claimed, walk missing" mark.
    if (!found.length) for (const f of folders) { try { rmSync(join(f, 'DONE-CLAIM.md'), { force: true }) } catch {} }
    // Section 2: the hold text is built here and never names the not-done line as the way out.
    if (found.length && WG && walkR) walkBlock = WG.blockText(walkR, folders, found)
    else if (found.length) walkBlock = `8.1, Done needs a live walk. This reply claims the work is done ("${claim}"), but the job${folders.length === 1 ? ` (${folders[0]})` : 's'} ${found.length === 1 ? 'has this missing' : 'have these missing'}: ${found.join('; ')}. Fix: a fresh walker of another model family, who wrote none of the code, walks every can-do task on live after the last code change and writes WALK.md in the job folder, proofs\\ or review\\: line 1 PASS or FAIL, a "Walker: <name and model>" line, and one "- [PASS] <task> | checker: <name> | shot: <file>" or "| <n> | PASS |" row per can-do task. ${WALK_WAY_OUT} This note is not his yes.`
  } catch (e) {
    // Rule 5a decision: this check fails CLOSED for a done claim only. A crash holds the Done and is logged; every
    // other reply is untouched, because the walk check runs only when the reply claims done.
    log(`8.1 walk check crashed: ${String((e && e.stack) || e).replace(/\s+/g, ' ').slice(0, 300)}`)
    walkBlock = `8.1: the walk check crashed (${String((e && e.message) || e).slice(0, 120)}), so this done claim is marked on the board. It is logged in ceo-check.log; get the check fixed. ${WALK_WAY_OUT} This note is not his yes.`
  }
}
// Section 2, changed by Section 3 of the not-harm brief (17 Dec 2026): there is no walk hold. A real Done claim with no
// fresh PASS walk is marked on the job board as "Done claimed, walk missing" (DONE-CLAIM.md, first line FAIL; board.ps1
// shows it first in Notes), a FOREMAN-LOG line is added, and ceo-check.log gets one "walk mark (no hold)" line.
if (walkBlock) walkDecide()
// Section 3 of the not-harm brief (17 Dec 2026): the Section 4 not-done hold (notDoneDecide) is removed. SETTINGS.md
// line 273: "No hook checks words, format or citations." Rule 9b stays in the reply rules and the start-of-turn note.
if (again) pass()
// Christopher's exact live-job reply, approved 5 November 2026, is never held (the Section 4 hold is gone).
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
// Section 8 (GUARD-LOOP-PROBLEMS-17-DEC-2026.txt, 17 Dec 2026). Root cause: nothing checked a new hook against the
// rule book before it went live, so reply rules became Stop blocks. SETTINGS.md line 273: "No hook checks words,
// format or citations." SETTINGS-CORE.md line 29: "Hooks only stop real harm". So the live gate word checks are gone
// (Rule 4d loose question, Rule 12b time not from plan-time, Rule 5a root cause lines, 7.15 handback send-back) and so
// is the "Reply check ... Rewrite it as one of his five replies" block. Those rules live in the reply style and the
// start-of-turn notes (wiki-first.mjs prints SETTINGS.md rules 9 to 12c and SETTINGS-CORE 4a to 4d every turn).
// Why it cannot come back: guards\guard-install-check.mjs runs every Stop and PreToolUse hook against wording samples
// and fails any hold outside the harm list; --install puts the old file back when it fails.
// Run by hand (no --second-yes-only) it is a style linter: it prints the `broke` notes with no "decision" field, so
// Claude Code can never read them as a hold. ceo-check.test.mjs uses this to keep its style cases.
if (broke.length && !(process.argv || []).includes('--second-yes-only')) process.stdout.write(JSON.stringify({ styleNotes: true, reason: `Reply check: ${broke.join('; ')}. Rewrite it as one of his five replies: CEO decision, Problem, Click, Report or Done, or keep working.` }))
pass()
} catch (e) {
  // Every other gate fails open on a crash (3.3: non-harm checks never block). A 7.18 finding (or a 7.18 crash on a
  // done claim) already made stays: a crash later in this file never lets that Done through.
  // Section 2: the walk hold is decided (walkDecide) before any later gate, so a walkBlock here means walkDecide
  // itself crashed. A crash never loops a chat: it passes with one alarm.
  if (walkBlock) log(`STOP ALARM (Section 2): the walk hold crashed, so the reply passed: ${String((e && e.message) || e).slice(0, 200)}`)
  pass()
}
