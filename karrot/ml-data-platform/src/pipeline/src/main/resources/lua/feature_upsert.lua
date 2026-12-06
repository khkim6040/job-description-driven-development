-- Atomic per-user feature upsert.
--
-- Owned by the Kotlin ingestion pipeline; the Go serving service reads the hash this script
-- writes (see src/serving/internal/store/store.go and the contract test in that package).
--
-- KEYS[1] = fs:user:<userId>
-- ARGV[1] = impressions delta in this batch
-- ARGV[2] = clicks delta
-- ARGV[3] = hides delta
-- ARGV[4] = newest event timestamp in this batch (epoch ms)
-- ARGV[5] = newest click timestamp in this batch (epoch ms, 0 when the batch had no click)
-- ARGV[6] = last category in this batch ("" when none)
-- ARGV[7] = write timestamp (epoch ms)
-- ARGV[8] = TTL in seconds
-- ARGV[9..] = alternating category name, count pairs
--
-- Returns 1 when this call created the user hash, 0 otherwise, so the caller can count distinct
-- users without a second read.

local key = KEYS[1]
local impressions = tonumber(ARGV[1])
local clicks = tonumber(ARGV[2])
local hides = tonumber(ARGV[3])

local existed = redis.call('EXISTS', key)

if impressions > 0 then
  redis.call('HINCRBY', key, 'impressions', impressions)
end
if clicks > 0 then
  redis.call('HINCRBY', key, 'clicks', clicks)
end
if hides > 0 then
  redis.call('HINCRBY', key, 'hides', hides)
end

-- Timestamps are max-guarded: two consumer threads can own different users but a replay can
-- still deliver an older batch after a newer one, and last_event_at must never go backwards.
local batchEventAt = tonumber(ARGV[4])
local storedEventAt = tonumber(redis.call('HGET', key, 'last_event_at') or '0')
if batchEventAt > storedEventAt then
  redis.call('HSET', key, 'last_event_at', batchEventAt)
end

local batchClickAt = tonumber(ARGV[5])
local storedClickAt = tonumber(redis.call('HGET', key, 'last_click_at') or '0')
if batchClickAt > storedClickAt then
  redis.call('HSET', key, 'last_click_at', batchClickAt)
end

if ARGV[6] ~= '' then
  redis.call('HSET', key, 'last_category', ARGV[6])
end

for i = 9, #ARGV, 2 do
  local category = ARGV[i]
  local count = tonumber(ARGV[i + 1])
  if category ~= '' and count and count > 0 then
    redis.call('HINCRBY', key, 'cat:' .. category, count)
  end
end

-- CTR is derived here so the serving path never computes it: a read is one HGETALL and a cast.
local totalImpressions = tonumber(redis.call('HGET', key, 'impressions') or '0')
local totalClicks = tonumber(redis.call('HGET', key, 'clicks') or '0')
local ctr = 0
if totalImpressions > 0 then
  ctr = totalClicks / totalImpressions
end
redis.call('HSET', key, 'ctr', string.format('%.6f', ctr))
redis.call('HSET', key, 'updated_at', ARGV[7])
redis.call('EXPIRE', key, tonumber(ARGV[8]))

if existed == 0 then
  return 1
end
return 0
