-- Feature-store upsert: one atomic round trip per user per consumer batch.
--
-- KEYS[1] = user feature hash            (fs:user:<userId>)
-- KEYS[2] = data-quality counters hash   (fs:dq:counters)
--
-- ARGV[1] impressions delta
-- ARGV[2] clicks delta
-- ARGV[3] hides delta
-- ARGV[4] last_event_at  (epoch ms, 0 = keep current)
-- ARGV[5] last_click_at  (epoch ms, 0 = keep current)
-- ARGV[6] last_category  ("" = keep current)
-- ARGV[7] ttl seconds
-- ARGV[8] updated_at     (epoch ms)
-- ARGV[9..] category/count pairs ("fashion", 3, "books", 1, ...)

local key = KEYS[1]
local qualityKey = KEYS[2]
local existed = redis.call('EXISTS', key)

local impressions = tonumber(ARGV[1])
local clicks = tonumber(ARGV[2])
local hides = tonumber(ARGV[3])

if impressions > 0 then redis.call('HINCRBY', key, 'impressions', impressions) end
if clicks > 0 then redis.call('HINCRBY', key, 'clicks', clicks) end
if hides > 0 then redis.call('HINCRBY', key, 'hides', hides) end

local lastEventAt = tonumber(ARGV[4])
if lastEventAt > 0 then
  local current = tonumber(redis.call('HGET', key, 'last_event_at') or '0')
  if lastEventAt > current then
    redis.call('HSET', key, 'last_event_at', ARGV[4])
  end
end

local lastClickAt = tonumber(ARGV[5])
if lastClickAt > 0 then
  local current = tonumber(redis.call('HGET', key, 'last_click_at') or '0')
  if lastClickAt > current then
    redis.call('HSET', key, 'last_click_at', ARGV[5])
  end
end

if ARGV[6] ~= '' then redis.call('HSET', key, 'last_category', ARGV[6]) end

local i = 9
while i <= #ARGV do
  local category = ARGV[i]
  local count = tonumber(ARGV[i + 1])
  if category ~= '' and count ~= nil and count > 0 then
    redis.call('HINCRBY', key, 'cat:' .. category, count)
  end
  i = i + 2
end

-- CTR is derived here rather than at read time so the read path stays a single HGETALL.
local totalImpressions = tonumber(redis.call('HGET', key, 'impressions') or '0')
local totalClicks = tonumber(redis.call('HGET', key, 'clicks') or '0')
local denominator = totalImpressions
if denominator == 0 then denominator = totalClicks end
if denominator > 0 then
  redis.call('HSET', key, 'ctr', string.format('%.4f', totalClicks / denominator))
else
  redis.call('HSET', key, 'ctr', '0.0000')
end

redis.call('HSET', key, 'updated_at', ARGV[8])
redis.call('EXPIRE', key, ARGV[7])

-- Distinct users ever seen; only incremented on first write for a key.
if existed == 0 then redis.call('HINCRBY', qualityKey, 'users', 1) end

return 1
