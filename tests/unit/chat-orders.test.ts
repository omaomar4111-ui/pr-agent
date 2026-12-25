import { describe, expect, it } from 'vitest';
import { buildOrder, parseOrderReply } from '@/lib/orders/chatOrder';

const products = [{ id: 'p1', name: 'بيتزا مارجريتا', price: 120 }];
const reply = (o: unknown) => `[ORDER]${JSON.stringify(o)}[/ORDER]`;

describe('reading the order the assistant writes', () => {
  it('reads it, with or without a code fence or extra words', () => {
    const o = { name: 'سارة', phone: '01012345678', items: [{ name: 'بيتزا مارجريتا', quantity: 2 }], details: 'المعادي، شارع 9' };
    expect(parseOrderReply(reply(o))).toEqual(o);
    expect(parseOrderReply('تمام\n```json\n' + reply(o) + '\n```')).toEqual(o);
  });
  it('returns null for anything it cannot trust', () => {
    for (const bad of ['أهلا', '[ORDER]مش جيسون[/ORDER]', reply({ name: 'x', items: [] }), reply({ items: 'x' }), reply(null), '[ORDER]{"items":[{"name":"x"}]}'])
      expect(parseOrderReply(bad)).toBeNull();
  });
  it('cuts long text and drops a phone that is not one', () => {
    const o = parseOrderReply(reply({ name: 'x'.repeat(500), phone: 'اتصل بيا', items: Array(50).fill({ name: 'y'.repeat(500), quantity: 'abc' }), details: 'z'.repeat(5000) }))!;
    expect(o.name).toHaveLength(100);
    expect(o.phone).toBe('');
    expect(o.items).toHaveLength(20);
    expect(o.items[0]).toEqual({ name: 'y'.repeat(200), quantity: 1 });
    expect(o.details).toHaveLength(500);
  });
});

describe('the saved order', () => {
  const draft = { name: 'سارة', phone: '', details: 'المعادي', items: [{ name: 'بيتزا مارجريتا', quantity: 2 }] };
  it('takes the price from the catalogue, never from the chat', () => {
    expect(buildOrder({ ...draft, items: [{ name: 'بيتزا مارجريتا', quantity: 2, price: 1 } as never] }, products)).toMatchObject({
      status: 'new', total_amount: 240, address: 'المعادي', customer_name: 'سارة', items: [{ name: 'بيتزا مارجريتا', quantity: 2, price: 120 }],
    });
  });
  it('asks the merchant to review something that is not in the catalogue', () => {
    expect(buildOrder({ ...draft, items: [{ name: 'كشري', quantity: 1 }] }, products)).toMatchObject({ status: 'needs_review', total_amount: 0 });
  });
});
