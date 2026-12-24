// Invented data with deliberate quality problems, for the demo buttons.
window.Samples = (function () {
  const cities = ['Hyderabad', 'Bengaluru', 'Pune', 'Chennai'];
  const products = ['Laptop', 'Monitor', 'Keyboard', 'Headset', 'Webcam'];
  const prices = [52000, 11000, 1500, 2800, 3200];
  const two = n => String(n).padStart(2, '0');

  const orders = ['order_id,order_date,city,product,quantity,amount'];
  for (let i = 1; i <= 120; i++) {
    const p = (i * 7) % products.length;
    const qty = 1 + ((i * 3) % 4);
    const month = two(1 + Math.floor((i - 1) / 20));
    const day = two(1 + ((i * 11) % 28));
    let city = cities[(i * 5 + Math.floor(i / 7)) % cities.length];
    let amount = String(prices[p] * qty);
    if (i % 17 === 0) city = city.toUpperCase();
    if (i % 23 === 0) city = '  ' + city + ' ';
    if (i % 19 === 0) amount = '';
    if (i === 64) amount = '990000';
    if (i === 88) amount = 'pending';
    orders.push(['ORD-' + (1000 + i), '2026-' + month + '-' + day, city, products[p], qty, amount].join(','));
  }
  orders.push(orders[5], orders[31], orders[77]);

  const names = ['Asha', 'Ravi', 'Meena', 'Kiran', 'Farah', 'John', 'Latha', 'Imran'];
  const before = ['customer_id,name,city,signup_date,balance'];
  const after = ['Customer ID,Name,City,Signup Date,Balance'];
  for (let i = 1; i <= 40; i++) {
    const id = 'C' + String(i).padStart(3, '0');
    const name = names[i % names.length] + ' ' + String.fromCharCode(65 + (i % 26));
    const city = cities[i % cities.length];
    const d = two(1 + (i % 28));
    const balance = 100 * ((i * 13) % 47);
    before.push([id, name, city, d + '/03/2025', balance].join(','));
    if (i === 9 || i === 27) continue;
    const newBalance = i % 11 === 0 ? balance + 50 : balance;
    const newCity = i === 15 ? '' : city;
    after.push([id, name, newCity, '2025-03-' + d, newBalance].join(','));
  }
  after.push('C099,Test User,Pune,2025-03-01,0', after[3]);

  return { orders: orders.join('\n'), before: before.join('\n'), after: after.join('\n') };
})();
