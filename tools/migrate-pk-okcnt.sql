/* 云端数据库迁移脚本（待 genie-baas 云服务连接恢复后执行）
   应用 ID：wbapp_j9xIitf0fu2Te1TKVMpTEU
   执行方式：逐条用 workbuddy_cloudservice_db_exec_sql（mode=migrate）执行 */

-- 1. practice 表新增 ok_cnt 字段（累计答对次数，答对2次移出错题集）
ALTER TABLE public.practice ADD COLUMN IF NOT EXISTS ok_cnt integer NOT NULL DEFAULT 0;

-- 2. 回填：把已有 ok=1 的记录 ok_cnt 设为 1（答对过一次）
UPDATE public.practice SET ok_cnt = 1 WHERE ok = 1 AND ok_cnt = 0;

-- 3. 修复 challenge_timeout：加固守卫，避免等待方被误判胜利
--    （核心：仅当 turn 对应一方确实长时间无动作才判负；且 last_action_at 为空时从 accepted_at/created_at 起算）
CREATE OR REPLACE FUNCTION public.challenge_timeout(p_cid text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE c public.challenges%ROWTYPE; res text; base_ts timestamp with time zone;
  timeout_sec integer := 480;
BEGIN
  SELECT * INTO c FROM public.challenges WHERE cid=p_cid;
  IF NOT FOUND OR c.settled OR c.status IS DISTINCT FROM 'playing' THEN
    SELECT * INTO c FROM public.challenges WHERE cid=p_cid;
    RETURN to_jsonb(c);
  END IF;
  base_ts := c.last_action_at;
  IF base_ts IS NULL THEN
    base_ts := COALESCE(c.accepted_at, c.created_at);
  END IF;
  IF base_ts IS NULL OR EXTRACT(EPOCH FROM (now() - base_ts)) < timeout_sec THEN
    RETURN to_jsonb(c);
  END IF;
  /* 轮到的一方久未行动 → 判其逃跑(负)；result 相对 challenger(a) */
  IF c.turn = 'a' THEN res := 'lose'; ELSE res := 'win'; END IF;
  UPDATE public.challenges SET result=res, status='finished', settled=true
    WHERE cid=p_cid AND settled=false;
  PERFORM public.pet_apply(p_cid||'_a_tmo', c.challenger_sid,
    CASE res WHEN 'win' THEN 10 WHEN 'lose' THEN 3 ELSE 5 END, 0, 'pk', c.correct_a, res, 0, 0);
  PERFORM public.pet_apply(p_cid||'_b_tmo', c.opponent_sid,
    CASE res WHEN 'win' THEN 3 WHEN 'lose' THEN 10 ELSE 5 END, 0, 'pk', c.correct_b,
    CASE res WHEN 'win' THEN 'lose' WHEN 'lose' THEN 'win' ELSE 'draw' END, 0, 0);
  SELECT * INTO c FROM public.challenges WHERE cid=p_cid;
  RETURN to_jsonb(c);
END;
$$;
