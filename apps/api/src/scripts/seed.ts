import { count } from 'drizzle-orm';
import { randomToken } from '../common/crypto.js';
import { openDatabase } from '../db/database.js';
import { cafeTables, categories, discounts, products, setItems, settings } from '../db/schema.js';

/**
 * Sample data from the Figma design, for development. It refuses to touch a menu that has products.
 * The Khmer names were written by Claude and need a check by a native speaker.
 */
const { db, pool } = openDatabase(process.env.DATABASE_URL!);
const [existing] = await db.select({ n: count() }).from(products);
if (existing!.n > 0) throw new Error('The menu already has products, so nothing was added.');

const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
/** Categories whose products get a sugar choice in the sample menu. */
const DRINKS = ['Coffee', 'Tea', 'Smoothies'];

await db.transaction(async (tx) => {
  await tx
    .insert(settings)
    .values({ id: 1, latitude: 11.5564, longitude: 104.9282 })
    .onConflictDoUpdate({ target: settings.id, set: { latitude: 11.5564, longitude: 104.9282 } });

  const cats = await tx
    .insert(categories)
    .values([
      { nameEn: 'Coffee', nameKm: 'កាហ្វេ', position: 1 },
      { nameEn: 'Tea', nameKm: 'តែ', position: 2 },
      { nameEn: 'Smoothies', nameKm: 'ទឹកក្រឡុក', position: 3 },
      { nameEn: 'Rice', nameKm: 'បាយ', position: 4 },
      { nameEn: 'Noodles', nameKm: 'មី', position: 5 },
      { nameEn: 'Bakery', nameKm: 'នំ', position: 6 },
      { nameEn: 'Soft drinks', nameKm: 'ភេសជ្ជៈ', position: 7 },
      { nameEn: 'Solo set', nameKm: 'ឈុតម្នាក់', position: 8, isSet: true },
      { nameEn: 'Couple set', nameKm: 'ឈុតពីរនាក់', position: 9, isSet: true },
      { nameEn: 'Family set', nameKm: 'ឈុតគ្រួសារ', position: 10, isSet: true },
    ])
    .returning();
  const cat = (name: string) => cats.find((c) => c.nameEn === name)!.id;

  const list: [string, string, string, number, string, string, boolean?][] = [
    ['Coffee', 'Iced latte', 'ឡាតេទឹកកក', 250, 'iced-latte', 'Two shots of espresso over cold milk and ice.'],
    ['Coffee', 'Khmer iced coffee', 'កាហ្វេទឹកដោះគោទឹកកក', 175, 'khmer-iced-coffee', 'Dark roast with sweet condensed milk.'],
    ['Coffee', 'Cappuccino', 'កាពូឈីណូ', 225, 'cappuccino', 'Espresso with steamed milk and foam.', false],
    ['Coffee', 'Americano', 'អាមេរិកាណូ', 150, 'americano', 'Espresso and hot water.'],
    ['Coffee', 'Matcha latte', 'ម៉ាឆាឡាតេ', 275, 'matcha-latte', 'Green tea powder with cold milk.'],
    ['Tea', 'Lemon iced tea', 'តែក្រូចឆ្មាទឹកកក', 150, 'lemon-tea', 'Black tea with fresh lemon.'],
    ['Smoothies', 'Mango smoothie', 'ទឹកក្រឡុកស្វាយ', 250, 'mango-smoothie', 'Ripe mango blended with ice.'],
    ['Rice', 'Fried rice with egg', 'បាយឆាពងទា', 350, 'fried-rice', 'Fried rice, a fried egg and cucumber.'],
    ['Noodles', 'Beef noodle soup', 'គុយទាវសាច់គោ', 300, 'beef-noodles', 'Rice noodles in beef broth.'],
    ['Bakery', 'Strawberry cheesecake', 'នំឈីសខេកស្ត្របឺរី', 300, 'cheesecake', 'One slice.'],
    ['Bakery', 'Croissant', 'នំក្រ័រសង់', 150, 'croissant', 'Baked every morning.'],
    ['Soft drinks', 'Coca-Cola', 'កូកាកូឡា', 100, '', 'A cold can.'],
    ['Solo set', 'Noodle set', 'ឈុតគុយទាវ', 375, 'beef-noodles', 'Beef noodle soup with a Coca-Cola.'],
    ['Couple set', 'Noodle and rice for two', 'ឈុតគុយទាវ និងបាយ សម្រាប់ពីរនាក់', 800, 'fried-rice', 'One noodle soup, one fried rice and two drinks.'],
    ['Family set', 'Family feast', 'ឈុតគ្រួសារ', 1500, 'fried-rice', 'Noodles, rice, drinks and cake for four.'],
  ];
  const start = Date.now();
  const rows = await tx
    .insert(products)
    .values(
      list.map(([category, nameEn, nameKm, priceCents, image, descriptionEn, available = true], i) => ({
        categoryId: cat(category), nameEn, nameKm, priceCents, descriptionEn, available,
        sugarLevels: DRINKS.includes(category) && nameEn !== 'Americano' ? [0, 30, 50, 75, 100] : [],
        imageKey: image ? `/food/${image}.webp` : null,
        createdAt: new Date(start + i), // Keeps the order above.
      })),
    )
    .returning();
  const product = (name: string) => rows.find((p) => p.nameEn === name)!.id;

  const sets: Record<string, [string, number][]> = {
    'Noodle set': [['Beef noodle soup', 1], ['Coca-Cola', 1]],
    'Noodle and rice for two': [['Beef noodle soup', 1], ['Fried rice with egg', 1], ['Coca-Cola', 2]],
    'Family feast': [['Beef noodle soup', 2], ['Fried rice with egg', 2], ['Coca-Cola', 4], ['Strawberry cheesecake', 1]],
  };
  await tx.insert(setItems).values(
    Object.entries(sets).flatMap(([set, items]) =>
      items.map(([name, quantity], position) => ({ setId: product(set), productId: product(name), quantity, position })),
    ),
  );

  await tx.insert(discounts).values([
    { name: 'Iced latte week', type: 'PERCENT', value: 20, productId: product('Iced latte'), startsOn: day(-1), endsOn: day(5) },
    { name: 'Smoothie days', type: 'PERCENT', value: 20, productId: product('Mango smoothie'), startsOn: day(-1), endsOn: day(3) },
    { name: 'Cheesecake treat', type: 'FIXED', value: 60, productId: product('Strawberry cheesecake'), startsOn: day(-2), endsOn: day(2) },
    { name: 'Morning coffee', type: 'PERCENT', value: 10, categoryId: cat('Coffee'), startsOn: day(-28), endsOn: day(-5), active: false },
  ]);

  await tx.insert(cafeTables).values(
    Array.from({ length: 8 }, (_, i) => ({ label: String(i + 1), code: randomToken(9), createdAt: new Date(start + i) })),
  );
});
const [table] = await db.select().from(cafeTables).limit(1);
await pool.end();
console.log(`Sample menu added. Open ${process.env.PUBLIC_WEB_URL || 'http://localhost:3000'}/t/${table!.code}`);
