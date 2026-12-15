-- 给 students 表新增 school 字段（学校名）
-- 需以主账号（拥有 wbapp_j9xIitf0fu2Te1TKVMpTEU 应用）执行 migrate 权限。
-- 执行方式：workbuddy_cloudservice_db_exec_sql，mode=migrate

ALTER TABLE students ADD COLUMN IF NOT EXISTS school text NOT NULL DEFAULT '赤马中学';

-- （可选）为便于按学校+班级筛选，建议建索引：
-- CREATE INDEX IF NOT EXISTS idx_students_school_cls ON students (school, cls);
