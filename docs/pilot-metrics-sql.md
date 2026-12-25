# Pilot metrics: equivalent SQL (M4-T02)

Run in the Supabase SQL editor (read only) to compare with `/admin/metrics`.
Window = last 7 days: `now() - interval '7 days'`. Days are UTC.

```sql
-- active tenants (a customer message arrived)
select count(distinct c.tenant_id) from messages m join conversations c on c.id = m.conversation_id
where m.sender_type = 'customer' and m.created_at >= now() - interval '7 days';

-- messages per day (inbound customer messages)
select (m.created_at at time zone 'UTC')::date as day, count(*) from messages m
where m.sender_type = 'customer' and m.created_at >= now() - interval '7 days' group by 1 order by 1;

-- reply success rate = sent / (sent + dead), by last status change
select count(*) filter (where status = 'sent') as sent, count(*) filter (where status = 'dead') as dead
from outbox where status in ('sent','dead') and updated_at >= now() - interval '7 days';

-- credits consumed (debits only)
select coalesce(sum(-amount), 0) from credit_ledger where amount < 0 and created_at >= now() - interval '7 days';

-- orders
select count(*) from orders where created_at >= now() - interval '7 days';

-- incidents by kind
select kind, count(*) from app_errors where created_at >= now() - interval '7 days' group by 1 order by 2 desc, 1;
```
