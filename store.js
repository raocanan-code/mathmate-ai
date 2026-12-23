"use strict";
/* MathMate 学习记录存储层（未来 PostgreSQL 迁移设计，免费版默认不启用）
   【重要】当前完全免费方案下 server.js 不引用本文件，后端不写任何记录文件、不连数据库；
   学习记录只存浏览器 localStorage，靠导出/导入 JSON 备份与换设备。
   本文件保留数据结构与接口设计，未来启用云端同步时再接回 server.js 并安装 pg。
   接口（均为 async）：
     getStudent(studentId)            -> { studentId, records, updatedAt } | null
     saveRecords(studentId, records)  -> 合并去重后的 student（按 record.id 去重）
     createBindCode(studentId, ttlMs) -> { code, expiresAt }   6 位绑定码，默认 10 分钟
     claimBindCode(code, newStudentId)-> 合并后的 student | null（码无效/过期/已用）
     info()                           -> { type, warning }
   实现：
     - 默认 FileStore：记录存 DATA_DIR 环境变量目录（默认 ./data）下的 records.json，
       原子写（临时文件 + rename）。Render 普通实例文件系统是临时的，重启/重新部署会丢，
       正式使用请挂 Persistent Disk 并把 DATA_DIR 指向挂载目录（见 README_V0_5.md）。
     - 设置 DATABASE_URL 时尝试使用 PostgreSQL（需要安装 pg 依赖，本包默认零依赖未包含）。
       若 pg 未安装：明确报错到日志并降级为 FileStore，info().warning 会说明，
       不会假装已接通数据库。安装 pg 后 PgStore 会自动建表 mathmate_students / mathmate_bind_codes。
   身份说明：studentId 是前端生成的匿名 UUID，不是账号系统；绑定码只是跨设备合并记录的一次性凭证，
   谁拿到绑定码谁就能合并记录，不要把绑定码发给他人。 */
const fs = require("fs"), path = require("path"), crypto = require("crypto");

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isStudentId = s => typeof s === "string" && UUID_RE.test(s);
const hashCode = code => crypto.createHash("sha256").update(String(code)).digest("hex");
const MAX_RECORDS_PER_STUDENT = 5000;

function mergeRecords(existing, incoming) {
  const byId = new Map();
  for (const r of existing || []) if (r && r.id) byId.set(r.id, r);
  let added = 0;
  for (const r of incoming || []) {
    if (!r || !r.id || byId.has(r.id)) continue;
    byId.set(r.id, r); added++;
  }
  const records = [...byId.values()]
    .sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")))
    .slice(-MAX_RECORDS_PER_STUDENT);
  return { records, added };
}

class FileStore {
  constructor(dataDir) {
    this.type = "file";
    this.warning = null;
    this.dataDir = dataDir;
    this.file = path.join(dataDir, "records.json");
    this.data = null; // 懒加载，首次写入才建目录，避免只读启动时污染目录
  }
  load() {
    if (this.data) return this.data;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8"));
      this.data = { students: raw.students || {}, bindCodes: raw.bindCodes || {} };
    } catch { this.data = { students: {}, bindCodes: {} }; }
    return this.data;
  }
  persist() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.file);
  }
  async getStudent(studentId) {
    const s = this.load().students[studentId];
    return s ? { studentId, records: s.records || [], updatedAt: s.updatedAt || null } : null;
  }
  async saveRecords(studentId, records) {
    const data = this.load();
    const cur = data.students[studentId] || { records: [] };
    const { records: merged, added } = mergeRecords(cur.records, records);
    data.students[studentId] = { records: merged, updatedAt: new Date().toISOString() };
    this.persist();
    return { studentId, records: merged, updatedAt: data.students[studentId].updatedAt, added };
  }
  async createBindCode(studentId, ttlMs = 10 * 60 * 1000) {
    const data = this.load();
    const now = Date.now();
    for (const [h, v] of Object.entries(data.bindCodes)) if (v.expiresAt <= now) delete data.bindCodes[h];
    let code;
    do { code = String(crypto.randomInt(0, 1000000)).padStart(6, "0"); } while (data.bindCodes[hashCode(code)]);
    const expiresAt = now + ttlMs;
    data.bindCodes[hashCode(code)] = { studentId, expiresAt };
    this.persist();
    return { code, expiresAt: new Date(expiresAt).toISOString() };
  }
  async claimBindCode(code, newStudentId) {
    const data = this.load();
    const entry = data.bindCodes[hashCode(code)];
    if (!entry || entry.expiresAt <= Date.now()) {
      if (entry) { delete data.bindCodes[hashCode(code)]; this.persist(); }
      return null;
    }
    delete data.bindCodes[hashCode(code)]; // 一次性，领取即失效
    const source = data.students[entry.studentId] || { records: [] };
    const target = data.students[newStudentId] || { records: [] };
    const { records: merged, added } = mergeRecords(target.records, source.records);
    data.students[newStudentId] = { records: merged, updatedAt: new Date().toISOString() };
    this.persist();
    return { studentId: newStudentId, records: merged, updatedAt: data.students[newStudentId].updatedAt, added, mergedFrom: entry.studentId };
  }
  info() { return { type: this.type, warning: this.warning }; }
}

/* PostgreSQL 实现：仅在 DATABASE_URL 存在且已安装 pg 时启用。
   本包默认零依赖、不含 pg，未安装时 createStore 会降级并给出 warning（见下）。 */
class PgStore {
  constructor(connectionString) {
    const { Pool } = require("pg"); // 未安装时在此抛错，由 createStore 捕获降级
    this.type = "postgres";
    this.warning = null;
    this.pool = new Pool({ connectionString });
    this.ready = this.pool.query(`
      CREATE TABLE IF NOT EXISTS mathmate_students (
        student_id TEXT PRIMARY KEY, records JSONB NOT NULL DEFAULT '[]', updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
      CREATE TABLE IF NOT EXISTS mathmate_bind_codes (
        code_hash TEXT PRIMARY KEY, student_id TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL);`);
  }
  async getStudent(studentId) {
    await this.ready;
    const r = await this.pool.query("SELECT records, updated_at FROM mathmate_students WHERE student_id=$1", [studentId]);
    return r.rows.length ? { studentId, records: r.rows[0].records || [], updatedAt: r.rows[0].updated_at } : null;
  }
  async saveRecords(studentId, records) {
    const cur = (await this.getStudent(studentId)) || { records: [] };
    const { records: merged, added } = mergeRecords(cur.records, records);
    await this.pool.query(
      `INSERT INTO mathmate_students(student_id, records, updated_at) VALUES($1,$2,now())
       ON CONFLICT(student_id) DO UPDATE SET records=$2, updated_at=now()`,
      [studentId, JSON.stringify(merged)]);
    return { studentId, records: merged, updatedAt: new Date().toISOString(), added };
  }
  async createBindCode(studentId, ttlMs = 10 * 60 * 1000) {
    await this.ready;
    await this.pool.query("DELETE FROM mathmate_bind_codes WHERE expires_at <= now()");
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    const expiresAt = new Date(Date.now() + ttlMs);
    await this.pool.query("INSERT INTO mathmate_bind_codes(code_hash, student_id, expires_at) VALUES($1,$2,$3)",
      [hashCode(code), studentId, expiresAt]);
    return { code, expiresAt: expiresAt.toISOString() };
  }
  async claimBindCode(code, newStudentId) {
    await this.ready;
    const r = await this.pool.query(
      "DELETE FROM mathmate_bind_codes WHERE code_hash=$1 AND expires_at > now() RETURNING student_id", [hashCode(code)]);
    if (!r.rows.length) return null;
    const source = (await this.getStudent(r.rows[0].student_id)) || { records: [] };
    const saved = await this.saveRecords(newStudentId, source.records);
    return { ...saved, mergedFrom: r.rows[0].student_id };
  }
  info() { return { type: this.type, warning: this.warning }; }
}

function createStore(env = process.env) {
  const dataDir = env.DATA_DIR ? path.resolve(env.DATA_DIR) : path.join(__dirname, "data");
  if (env.DATABASE_URL) {
    try {
      return new PgStore(env.DATABASE_URL);
    } catch (e) {
      const store = new FileStore(dataDir);
      store.warning = "已设置 DATABASE_URL，但未安装 pg 依赖，PostgreSQL 未接通；当前降级为文件存储（DATA_DIR）。请先 npm install pg 再重启。";
      console.error("[store] " + store.warning + "（" + e.message + "）");
      return store;
    }
  }
  return new FileStore(dataDir);
}

module.exports = { createStore, FileStore, PgStore, isStudentId, mergeRecords };
