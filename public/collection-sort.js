// Synced records can arrive in a different order on each device.
export function compareCopies(a, b, field, direction, collator, initialFn) {
  let order = 0;
  switch (field) {
    case 'added': {
      if ((a.addedAt == null) !== (b.addedAt == null)) return direction * (a.addedAt == null ? -1 : 1);
      order = Math.round(a.addedAt ?? 0) - Math.round(b.addedAt ?? 0);
      break;
    }
    case 'price': {
      if (Boolean(a.paid) !== Boolean(b.paid)) return a.paid ? -1 : 1;
      if (a.paid && b.paid) {
        const [leftCurrency, leftPrice] = a.paid.split(' ');
        const [rightCurrency, rightPrice] = b.paid.split(' ');
        if (leftCurrency !== rightCurrency) return direction * (leftCurrency < rightCurrency ? -1 : 1);
        order = Number(leftPrice) - Number(rightPrice);
      }
      break;
    }
    case 'purchased':
      if (Boolean(a.acquired) !== Boolean(b.acquired)) return a.acquired ? -1 : 1;
      if (a.acquired !== b.acquired && a.acquired && b.acquired) order = a.acquired < b.acquired ? -1 : 1;
      break;
    case 'name': {
      if (initialFn) {
        const rank = (x) => x === '#' ? 26 : Math.max(0, Math.min(25, String(x || '#').toUpperCase().charCodeAt(0) - 65));
        const ra = rank(initialFn(a.title));
        const rb = rank(initialFn(b.title));
        if (ra !== rb) return direction * (ra - rb);
      }
      order = collator.compare(a.title, b.title);
      break;
    }
  }
  if (order) return direction * order;
  const left = a.id.toUpperCase(), right = b.id.toUpperCase();
  return left < right ? -1 : left > right ? 1 : 0;
}
