// KEYS[1] is the paid-summary version. All other keys are the sales shown
// as unpaid in the admin's report. Validate first, then write atomically so a
// concurrent click can't reset paid dates or recreate a deleted sale.
export const settleAsboSales = `
local pending = {}
local pence = 0
for i = 2, #KEYS do
  local sale = redis.call('HMGET', KEYS[i], 'saleId', 'paid', 'owedToAsboRc')
  if sale[1] and sale[2] ~= 'true' then
    local amount = tonumber(sale[3])
    if not amount or amount < 0 or KEYS[i] ~= 'asbo-rc:sale:' .. sale[1] then
      return redis.error_reply('Invalid ASBO-RC sale')
    end
    pending[#pending + 1] = KEYS[i]
    pence = pence + math.floor(amount * 100 + 0.5)
  end
end
if #pending > 0 then
  redis.call('INCR', KEYS[1])
  for _, key in ipairs(pending) do
    redis.call('HSET', key, 'paid', 'true', 'paidAt', ARGV[1])
  end
end
return {#pending, pence}
`;
