const streetsByCity = [
  ['msk', 'Москва', ['Тверская улица, 18', 'Профсоюзная улица, 47', 'Ленинградский проспект, 62', 'Щёлковское шоссе, 31', 'Люблинская улица, 128']],
  ['spb', 'Санкт-Петербург', ['Лиговский проспект, 72', 'проспект Просвещения, 38', 'Московский проспект, 141', 'улица Савушкина, 93', 'Дальневосточный проспект, 24']],
  ['nsk', 'Новосибирск', ['Красный проспект, 52', 'улица Кошурникова, 19', 'улица Ватутина, 37', 'улица Петухова, 24', 'улица Героев Революции, 18']],
  ['ekb', 'Екатеринбург', ['улица Малышева, 63', 'улица Баумана, 11', 'улица Щорса, 31', 'улица Викулова, 26', 'улица Родонитовая, 14']],
  ['kzn', 'Казань', ['улица Татарстан, 23', 'проспект Ямашева, 39', 'улица Адоратского, 18', 'улица Рихарда Зорге, 54', 'улица Декабристов, 122']],
  ['krs', 'Красноярск', ['улица Сурикова, 25', 'улица 9 Мая, 46', 'улица 60 лет Октября, 73', 'проспект имени Газеты Красноярский Рабочий, 114', 'улица Высотная, 9']],
  ['nn', 'Нижний Новгород', ['улица Белинского, 38', 'проспект Ленина, 29', 'улица Коминтерна, 115', 'улица Родионова, 165', 'проспект Гагарина, 105']],
];

export function expandLocalPickupPoints(catalog) {
  const original = catalog?.delivery.find(method => method.id === 'pickup' && method.type === 'pickup' && method.cities?.length === 1);
  if (!original) return catalog;
  const points = streetsByCity.flatMap(([code, city, streets]) => streets.map((street, index) => ({
    ...original,
    id: index === 0 && city === original.cities[0] ? original.id : `pickup-${code}-${index + 1}`,
    address: `${city}, ${street}`,
    cities: [city],
  })));
  const methods = catalog.delivery.filter(method => method !== original);
  const courier = methods.find(method => method.id === 'courier' && method.type === 'courier');
  if (courier && !methods.some(method => method.anyCity)) {
    methods.push({ type: courier.type, label: courier.label, priceMinor: courier.priceMinor,
      daysMin: courier.daysMin, daysMax: courier.daysMax, id: 'samara-courier', anyCity: true });
  }
  return { ...catalog, delivery: [...points, ...methods] };
}
