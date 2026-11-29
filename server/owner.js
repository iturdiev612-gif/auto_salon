export const INQUIRY_KINDS = ['rent', 'find', 'showroom', 'sell', 'consultation'];
export const BOOKING_STATUSES = ['new', 'contacted', 'approved', 'rejected', 'closed'];
export function audit(store, actor, action, reference, detail = '') {
  store.ownerActivity ||= [];
  store.ownerActivity.unshift({ at: new Date().toISOString(), actor, action, reference, detail });
  store.ownerActivity = store.ownerActivity.slice(0, 200);
}
export function ownerProfile(user) {
  return {
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    company: user.company || 'The Family Auto',
    position: user.position || 'Владелец',
    role: 'owner',
  };
}
export function publicBooking(item) {
  return {
    reference: item.reference,
    car: item.car,
    kind: item.kind || 'consultation',
    status: item.status,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    decisionMessage: item.decisionMessage || '',
    reviewedAt: item.reviewedAt || null,
  };
}
