export const ORDER_STAGES = [
  {
    id: 'confirmed',
    label: 'Заявка принята',
    note: 'Менеджер свяжется с вами для подтверждения деталей',
    progress: 0,
  },
  {
    id: 'preparing',
    label: 'Подготовка к выдаче',
    note: 'Проверяем автомобиль и готовим документы',
    progress: 35,
  },
  {
    id: 'ready',
    label: 'Готов к выдаче в салоне',
    note: 'Согласуйте с менеджером время визита',
    progress: 75,
  },
  {
    id: 'completed',
    label: 'Выдан в салоне',
    note: 'Автомобиль передан покупателю в автосалоне',
    progress: 100,
  },
];
// Old saved orders stay readable; new requests accept showroom stages only.
export function orderStageId(status) {
  return { on_the_way: 'ready', nearby: 'ready', delivered: 'completed' }[status] || status;
}
export const ORDER_STAGE_PROGRESS = Object.freeze(
  Object.fromEntries(ORDER_STAGES.map(({ id, progress }) => [id, progress])),
);
export const ORDER_STAGE_LABELS = Object.freeze(
  Object.fromEntries(ORDER_STAGES.map(({ id, label }) => [id, label])),
);
