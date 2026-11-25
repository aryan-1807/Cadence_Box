import { redisClient } from "../../config/redis";

const RESERVE_SPACING_SLOT_LUA = `
local key = KEYS[1]
local nowMs = tonumber(ARGV[1])
local minGapMs = tonumber(ARGV[2])

local nextAllowed = tonumber(redis.call("GET", key) or "0")
local reservedMs = nowMs
if nextAllowed > nowMs then
  reservedMs = nextAllowed
end

redis.call("SET", key, tostring(reservedMs + minGapMs), "PX", 3600000)
return tostring(reservedMs)
`;

class SpacingCoordinator {
  public async reserveSlot(
    senderMailboxId: string,
    minGapMs: number
  ): Promise<{ reservedAtMs: number; waitMs: number }> {
    const nowMs = Date.now();
    const key = `cadence:spacing:${senderMailboxId}`;
    const raw = (await redisClient.eval(
      RESERVE_SPACING_SLOT_LUA,
      1,
      key,
      String(nowMs),
      String(Math.max(500, minGapMs))
    )) as string;

    const reservedAtMs = Number(raw);
    return {
      reservedAtMs,
      waitMs: Math.max(0, reservedAtMs - nowMs),
    };
  }
}

export const spacingCoordinator = new SpacingCoordinator();
